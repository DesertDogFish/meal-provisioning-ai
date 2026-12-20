// k5891/k5930: жизненный цикл замера - сегменты одной работы.
// spawn_assigned открывает/продолжает замер, subagent/end - пауза (сегмент закрыт),
// Done карточки - закрытие; total = сумма сегментов, паузы отдельно.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { chooseForStage } from './spawn.mjs';
import { createCardTools } from '../tools/cards.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { estimatePairs } from '../guard/lib/estimate-calibration.mjs';
import { workMinutes } from '../measurement-segments.mjs';
import {
  createMeasurementLifecycle, openMeasurementForAssignment, projectSessionTrace, resumeMeasurement, stageForTool,
} from './measurement-lifecycle.mjs';
import { parseTestCounts, testRunFromTool } from '../process/test-run.mjs';

const CARD = 'k7001';
const MODEL = 'sub/model';
const T0 = '2026-12-19T10:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();

let dir;
let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
  store.columns.save({ id: 'done', title: 'Done', position: 2 });
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Замер k5930', complexity: 2, estimateMin: 20 });
});

afterEach(() => {
  store?.close();
  store = null;
  dir = null;
});

const iso = (offsetSec) => new Date(Date.parse(T0) + offsetSec * 1000).toISOString();
const childSession = (id) => ({ id, header: { origin: 'subagent', parentSession: 's-lead' } });
const sumSeconds = (stages, name) => stages.filter((s) => s.name === name).reduce((sum, s) => sum + s.sec, 0);
const doneCard = (id = CARD) => createCardTools({ store, actor: 'lead', rulesVersion: '1' })
  .move(id, 'done', 'работа закончена', { confirm: true });

describe('stageForTool', () => {
  it('маппит инструменты и команды shell в этапы замеров', () => {
    assert.equal(stageForTool('read'), 'study');
    assert.equal(stageForTool('edit'), 'implement');
    assert.equal(stageForTool('pwsh', { command: 'node --test dsh-orchestrator/lib/x.test.mjs' }), 'tests');
    assert.equal(stageForTool('pwsh', { command: 'node scripts/guard.mjs --strict' }), 'gates');
    assert.equal(stageForTool('pwsh', { command: 'git status --short' }), 'study');
    assert.equal(stageForTool('pwsh', { command: 'Write-Output hi' }), 'other');
    // k5933: реальные мета-тулы и команды сессий дают именованные этапы, а не other.
    assert.equal(stageForTool('run_code'), 'other');
    assert.equal(stageForTool('card_show'), 'study');
    assert.equal(stageForTool('guard_check'), 'gates');
    assert.equal(stageForTool('stage_report'), 'report');
    assert.equal(stageForTool('preview_page'), 'interactive');
    assert.equal(stageForTool('pwsh', { command: 'git commit -m "fix(k1): x"' }), 'report');
  });

  it('k5933: остаток шага без инструмента относится к ближайшему именованному этапу, не other', () => {
    const events = [
      { type: 'step/start', seq: 1, time: Date.parse(iso(0)), data: { turn: 1, step: 1 } },
      { type: 'tool/ptc-dispatch-start', seq: 2, time: Date.parse(iso(0)), data: { subCallId: 'c1', name: 'read', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 3, time: Date.parse(iso(10)), data: { subCallId: 'c1', name: 'read', arguments: {}, content: [] } },
      { type: 'step/end', seq: 4, time: Date.parse(iso(10)), data: { turn: 1, step: 1 } },
      // шаг только с размышлением: инструментов нет, но это работа вокруг study.
      { type: 'step/start', seq: 5, time: Date.parse(iso(20)), data: { turn: 1, step: 2 } },
      { type: 'step/end', seq: 6, time: Date.parse(iso(30)), data: { turn: 1, step: 2 } },
      { type: 'step/start', seq: 7, time: Date.parse(iso(40)), data: { turn: 1, step: 3 } },
      { type: 'tool/ptc-dispatch-start', seq: 8, time: Date.parse(iso(40)), data: { subCallId: 'c2', name: 'edit', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 9, time: Date.parse(iso(50)), data: { subCallId: 'c2', name: 'edit', arguments: {}, content: [] } },
      { type: 'step/end', seq: 10, time: Date.parse(iso(50)), data: { turn: 1, step: 3 } },
    ];
    const trace = projectSessionTrace(events);
    assert.equal(sumSeconds(trace.stages, 'other'), 0, 'размышление не должно уходить в other');
    assert.equal(sumSeconds(trace.stages, 'study'), 10 + 10);
    assert.equal(sumSeconds(trace.stages, 'implement'), 10);
  });
});

describe('projectSessionTrace', () => {
  it('этапы из ptc-dispatch, счётчики и usage из session-событий', () => {
    const events = [
      { type: 'turn/start', seq: 1, time: Date.parse(iso(0)), data: { turn: 1 } },
      { type: 'step/start', seq: 2, time: Date.parse(iso(0)), data: { turn: 1, step: 1 } },
      { type: 'tool/ptc-dispatch-start', seq: 3, time: Date.parse(iso(5)), data: { subCallId: 'c1', name: 'read', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 4, time: Date.parse(iso(35)), data: { subCallId: 'c1', name: 'read', arguments: {}, content: [] } },
      { type: 'tool/ptc-dispatch-start', seq: 5, time: Date.parse(iso(40)), data: { subCallId: 'c2', name: 'edit', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 6, time: Date.parse(iso(100)), data: { subCallId: 'c2', name: 'edit', arguments: {}, content: [] } },
      { type: 'assistant/message', seq: 7, time: Date.parse(iso(110)), data: { turn: 1, step: 1, usage: { inputTokens: 100, outputTokens: 20 } } },
      { type: 'llm/retry', seq: 8, time: Date.parse(iso(115)), data: {} },
      { type: 'step/end', seq: 9, time: Date.parse(iso(120)), data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 10, time: Date.parse(iso(120)), data: { turn: 1 } },
    ];
    const trace = projectSessionTrace(events);
    assert.equal(sumSeconds(trace.stages, 'study'), 60);
    assert.equal(sumSeconds(trace.stages, 'implement'), 60);
    assert.equal(trace.toolCalls, 2);
    assert.equal(trace.rounds, 1);
    assert.equal(trace.retries, 1);
    assert.equal(trace.tokensIn, 100);
    assert.equal(trace.tokensOut, 20);
    assert.equal(trace.stagesSource, 'hooks');
  });

  it('без usage токены null, не ноль', () => {
    const trace = projectSessionTrace([
      { type: 'step/start', seq: 1, time: 1000, data: { turn: 1, step: 1 } },
      { type: 'step/end', seq: 2, time: 11000, data: { turn: 1, step: 1 } },
    ]);
    assert.equal(trace.tokensIn, null);
    assert.equal(trace.tokensOut, null);
    assert.equal(trace.rounds, null);
  });

  it('k6010: окно замера обрезает этапы, счётчики остаются по всем событиям', () => {
    const events = [
      { type: 'turn/start', seq: 1, time: Date.parse(iso(0)), data: { turn: 1 } },
      { type: 'step/start', seq: 2, time: Date.parse(iso(0)), data: { turn: 1, step: 1 } },
      { type: 'tool/ptc-dispatch-start', seq: 3, time: Date.parse(iso(30)), data: { subCallId: 'c1', name: 'read', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 4, time: Date.parse(iso(180)), data: { subCallId: 'c1', name: 'read', arguments: {}, content: [] } },
      { type: 'step/end', seq: 5, time: Date.parse(iso(180)), data: { turn: 1, step: 1 } },
    ];
    assert.equal(sumSeconds(projectSessionTrace(events).stages, 'study'), 180);
    const trace = projectSessionTrace(events, { from: Date.parse(iso(60)), to: Date.parse(iso(120)) });
    assert.equal(sumSeconds(trace.stages, 'study'), 60);
    assert.equal(trace.rounds, 1, 'счётчики считаются по всем событиям, окно - только этапы');
  });
});

describe('measurement lifecycle: один замер на работу', () => {
  it('spawn_assigned открывает замер с оценкой карточки; subagent/end - пауза, Done - закрытие', () => {
    const outcome = chooseForStage(store.cards.get(CARD), 'coder', {
      store, now: new Date(T0), settings: { 'pool.models': [{ model: MODEL, count: 1 }] },
    });
    assert.ok(outcome.assigned);
    const agent = outcome.assigned.agent;
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' }).length, 1);
    const opened = store.measurements.activeFor(agent);
    assert.ok(opened, 'замер открыт назначением');
    assert.equal(opened.startTs, T0);
    assert.equal(opened.cardId, CARD);
    assert.equal(opened.model, MODEL);
    assert.equal(opened.estimateMin, 20);
    assert.equal(opened.complexity, 2);
    assert.equal(opened.segments.length, 1);
    assert.equal(opened.segments[0].endTs, null);

    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-child', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: agent },
    });
    const session = childSession('s-child');
    const events = [
      { type: 'turn/start', seq: 0, time: Date.parse(iso(0)), data: { turn: 1 } },
      { type: 'step/start', seq: 1, time: Date.parse(iso(0)), data: { turn: 1, step: 1 } },
      { type: 'tool/ptc-dispatch-start', seq: 2, time: Date.parse(iso(5)), data: { subCallId: 'c1', name: 'read', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 3, time: Date.parse(iso(35)), data: { subCallId: 'c1', name: 'read', arguments: {}, content: [] } },
      { type: 'tool/ptc-dispatch-start', seq: 4, time: Date.parse(iso(40)), data: { subCallId: 'c2', name: 'edit', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 5, time: Date.parse(iso(100)), data: { subCallId: 'c2', name: 'edit', arguments: {}, content: [] } },
      { type: 'assistant/message', seq: 6, time: Date.parse(iso(110)), data: { turn: 1, step: 1, usage: { inputTokens: 50, outputTokens: 10 } } },
      { type: 'step/end', seq: 7, time: Date.parse(iso(120)), data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 8, time: Date.parse(iso(120)), data: { turn: 1 } },
    ];
    for (const event of events) lifecycle.onSessionEvent(session, event);
    const paused = lifecycle.onSubagentEnd({ id: 's-child', stopReason: 'completed' }, at(5));
    assert.ok(paused, 'пауза записана');
    assert.equal(paused.finishTs, null, 'замер НЕ закрыт завершением субагента');
    assert.equal(paused.startTs, T0);
    assert.equal(paused.segments.length, 1);
    assert.equal(paused.segments[0].endTs, at(5));
    assert.equal(paused.stagesSource, 'hooks');
    assert.equal(sumSeconds(paused.stages, 'study'), 60);
    assert.equal(sumSeconds(paused.stages, 'implement'), 60);
    assert.equal(paused.toolCalls, 2);
    assert.equal(paused.rounds, 1);
    assert.equal(paused.tokensIn, 50);
    assert.equal(paused.tokensOut, 10);
    assert.equal(paused.retries, 0);
    assert.equal(workMinutes(paused, at(5)), 5);

    doneCard();
    const closed = store.measurements.get(opened.id);
    assert.ok(closed.finishTs, 'Done закрывает замер');
    assert.equal(workMinutes(closed, closed.finishTs), 5);
  });

  it('self-report fallback: без session-событий этапы агента дают stages_source=agent; оба источника → mixed', () => {
    const opened = openMeasurementForAssignment({
      store, cardId: CARD, agent: 'coder-1x', model: MODEL, startTs: T0, estimateMin: 20, complexity: 2,
    });
    store.measurements.appendStage(opened.id, { name: 'implement', sec: 120 });
    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-child-x', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: 'coder-1x' },
    });
    const paused = lifecycle.onSubagentEnd({ id: 's-child-x' }, at(5));
    assert.equal(paused.stagesSource, 'agent');
    assert.deepEqual(paused.stages, [{ name: 'implement', sec: 120 }]);

    const opened2 = openMeasurementForAssignment({
      store, cardId: CARD, agent: 'coder-2x', model: MODEL, startTs: T0, estimateMin: 20, complexity: 2,
    });
    store.measurements.appendStage(opened2.id, { name: 'study', sec: 30 });
    const lifecycle2 = createMeasurementLifecycle({ store });
    lifecycle2.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-child-y', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'y', name: 'coder-2x' },
    });
    lifecycle2.onSessionEvent(childSession('s-child-y'), {
      type: 'tool/ptc-dispatch-start', seq: 2, time: Date.parse(iso(1)), data: { subCallId: 'c1', name: 'edit', arguments: {} },
    });
    lifecycle2.onSessionEvent(childSession('s-child-y'), {
      type: 'tool/ptc-dispatch', seq: 3, time: Date.parse(iso(11)), data: { subCallId: 'c1', name: 'edit', arguments: {}, content: [] },
    });
    const paused2 = lifecycle2.onSubagentEnd({ id: 's-child-y' }, at(5));
    assert.equal(paused2.stagesSource, 'mixed');
    assert.equal(sumSeconds(paused2.stages, 'study'), 30);
    assert.equal(sumSeconds(paused2.stages, 'implement'), 10);
  });

  it('disposal сессии - тоже пауза, а не закрытие', () => {
    const opened = openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-1d', model: MODEL, startTs: T0 });
    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-child-d', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'd', name: 'coder-1d' },
    });
    const paused = lifecycle.onSessionDisposed({ id: 's-child-d' }, at(4));
    assert.ok(paused);
    assert.equal(paused.finishTs, null);
    assert.equal(paused.segments[0].endTs, at(4));
    assert.equal(store.measurements.get(opened.id).finishTs, null);
  });

  it('2-3 цикла stop→start: один замер, работа = сумма сегментов, паузы отдельно', () => {
    const first = openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-3x', model: MODEL, startTs: at(0), estimateMin: 30, complexity: 2 });
    store.measurements.closeSegment(first.id, at(10));      // сегмент 1: 10 мин
    const second = resumeMeasurement({ store, cardId: CARD, agent: 'coder-3x', at: at(15) });
    assert.equal(second.id, first.id, 'старт после паузы - тот же замер');
    store.measurements.closeSegment(second.id, at(20));     // сегмент 2: 5 мин
    const third = resumeMeasurement({ store, cardId: CARD, agent: 'coder-3x', at: at(25) });
    assert.equal(third.id, first.id);
    assert.equal(third.segments.length, 3);
    store.measurements.closeSegment(third.id, at(32));      // сегмент 3: 7 мин
    assert.equal(workMinutes(third, at(32)), 22);           // 10 + 5 + 7
    const open = store.measurements.get(first.id);
    assert.equal(open.finishTs, null, 'замер открыт, пока карточка в работе');
    assert.equal(store.measurements.openFor(CARD, 'coder-3x').length, 1);
    // календарь от T0 до 32-й минуты = 32, работа 22, паузы 10 (5 + 5).
    const pauseMin = Math.round((32 - workMinutes(open, at(32))) * 10) / 10;
    assert.equal(pauseMin, 10);
    doneCard();
    const closed = store.measurements.get(first.id);
    assert.ok(closed.finishTs);
    assert.equal(workMinutes(closed, closed.finishTs), 22);
  });

  it('ручной start после авто не создаёт второй замер и не перезаписывает оценку', () => {
    const auto = openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-4x', model: MODEL, startTs: T0 });
    assert.equal(auto.estimateMin, 20);
    const manual = resumeMeasurement({ store, cardId: CARD, agent: 'coder-4x', at: at(3), estimateMin: 45, complexity: 3 });
    assert.equal(manual.id, auto.id, 'тот же id');
    assert.equal(manual.estimateMin, 20, 'уже записанная оценка не перезаписывается');
    assert.equal(manual.complexity, 2);
    assert.equal(manual.segments.length, 1, 'старт при идущем сегменте ничего не открывает');
    store.measurements.closeSegment(manual.id, at(4));
    const again = resumeMeasurement({ store, cardId: CARD, agent: 'coder-4x', at: at(6) });
    assert.equal(again.id, auto.id);
    assert.equal(again.segments.length, 2);
    assert.equal(store.measurements.openAll().filter((m) => m.agent === 'coder-4x').length, 1);
  });

  it('авто-замер не берёт оценку из note: только поля complexity/estimateMinutes (k5928)', () => {
    store.cards.update(CARD, { note: 'Оценка: C3 · 45 мин', complexity: null, estimateMin: null });
    const outcome = chooseForStage(store.cards.get(CARD), 'coder', {
      store, now: new Date(T0), settings: { 'pool.models': [{ model: MODEL, count: 1 }] },
    });
    assert.ok(outcome.assigned);
    const opened = store.measurements.activeFor(outcome.assigned.agent);
    assert.equal(opened.estimateMin, null);
    assert.equal(opened.complexity, null);
  });

  it('миграция v15→v16 заполняет сегменты старых замеров из start/finish', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meas-mig-'));
    try {
      const file = path.join(dir, 'orchestrator.db');
      store.close();
      store = openStore({ file });
      store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
      store.columns.save({ id: 'done', title: 'Done', position: 2 });
      store.cards.create({ id: CARD, columnId: 'todo', title: 'Замер k5930', complexity: 2, estimateMin: 20 });
      const old = store.measurements.add({ cardId: CARD, agent: 'coder-old', startTs: at(0), finishTs: at(30), estimateMin: 20, complexity: 2 });
      store.close();
      const raw = new DatabaseSync(file);
      raw.prepare('UPDATE measurements SET segments_json = ? WHERE id = ?').run('[]', old.id);
      raw.exec('PRAGMA user_version = 15');
      raw.close();
      store = openStore({ file });
      const row = store.measurements.get(old.id);
      assert.deepEqual(row.segments, [{ startTs: at(0), endTs: at(30) }]);
      assert.equal(workMinutes(row), 30);
    } finally {
      store?.close();
      store = null;
      fs.rmSync(dir, { recursive: true, force: true });
      dir = null;
    }
  });

  it('collapse: дубли открытых замеров сводятся в один, оценка и сегменты сохраняются', () => {
    const early = store.measurements.add({ cardId: CARD, agent: 'coder-6x', model: MODEL, startTs: at(0) });
    store.measurements.closeSegment(early.id, at(5));
    const late = store.measurements.add({ cardId: CARD, agent: 'coder-6x', model: MODEL, startTs: at(1), estimateMin: 40, complexity: 3, stages: [{ name: 'study', sec: 60 }] });
    const extra = store.measurements.add({ cardId: CARD, agent: 'coder-6x', model: MODEL, startTs: at(2) });
    assert.equal(store.measurements.openAll().filter((m) => m.agent === 'coder-6x').length, 3);

    const report = store.measurements.collapseOpenDuplicates({ now: at(10), dryRun: true });
    assert.equal(report.merged, 1);
    assert.equal(store.measurements.openAll().filter((m) => m.agent === 'coder-6x').length, 3, 'dry-run ничего не меняет');

    const applied = store.measurements.collapseOpenDuplicates({ now: at(10) });
    assert.equal(applied.merged, 1);
    assert.equal(applied.closed, 2);
    const open = store.measurements.openAll().filter((m) => m.agent === 'coder-6x');
    assert.equal(open.length, 1);
    assert.equal(open[0].id, early.id, 'остаётся самый ранний');
    assert.equal(open[0].estimateMin, 40, 'оценка слита из дубля');
    assert.equal(open[0].complexity, 3);
    assert.deepEqual(open[0].stages, [{ name: 'study', sec: 60 }]);
    assert.equal(open[0].segments.length, 1);
    assert.equal(open[0].segments[0].startTs, at(0));
    assert.equal(open[0].segments[0].endTs, null, 'идущий сегмент остаётся открытым');
    for (const closed of [late, extra]) {
      const row = store.measurements.get(closed.id);
      assert.ok(row.finishTs);
      assert.equal(row.collapsedInto, early.id);
    }
    // Калибровка схлопнутые строки не считает: иначе один факт учтён трижды.
    store.measurements.finish(early.id, { finishTs: at(20) });
    const records = calibrationRecordsFromStore(store);
    assert.equal(records.filter((r) => r.card === CARD).length, 1);
    assert.equal(records.find((r) => r.card === CARD).total_min, 20);
  });
});

describe('k5976: test_run и этапы после паузы сегмента и рестарта плагина', () => {
  const SESSION = 's-keep';
  const AGENT = 'coder-keep';
  const catalog = (lifecycle) => lifecycle.onSessionEvent({ id: 's-lead' }, {
    type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
    data: { version: 3, childId: SESSION, childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: AGENT },
  });
  /** Один шаг с прогоном тестов: tool/ptc-dispatch с выводом node --test. */
  const testRun = (lifecycle, { seq, offset, passed }) => {
    const session = childSession(SESSION);
    const time = Date.parse(iso(offset));
    lifecycle.onSessionEvent(session, { type: 'turn/start', seq, time, data: { turn: 1 } });
    lifecycle.onSessionEvent(session, {
      type: 'tool/ptc-dispatch-start', seq: seq + 1, time,
      data: { subCallId: 't' + seq, name: 'pwsh', arguments: { command: 'node --test x.test.mjs' } },
    });
    lifecycle.onSessionEvent(session, {
      type: 'tool/ptc-dispatch', seq: seq + 2, time: time + 2000,
      data: {
        subCallId: 't' + seq, name: 'pwsh', arguments: { command: 'node --test x.test.mjs' },
        content: [{ type: 'text', text: 'ℹ tests 4\nℹ pass ' + passed + '\nℹ fail 1\nℹ duration_ms 12\n' }],
        isError: false,
      },
    });
  };

  it('после закрытия сегмента и после рестарта прогоны остаются с карточкой и агентом', () => {
    const opened = openMeasurementForAssignment({ store, cardId: CARD, agent: AGENT, model: MODEL, startTs: T0, estimateMin: 20, complexity: 2 });
    const first = createMeasurementLifecycle({ store });
    catalog(first);
    testRun(first, { seq: 2, offset: 0, passed: 2 });
    const afterFirst = store.events.list({ kind: 'test_run', cardId: CARD });
    assert.equal(afterFirst.length, 1);
    assert.equal(afterFirst[0].agent, AGENT);

    // Сегмент закрыт (subagent/end), замер открыт: следующий ход - тот же замер.
    const paused = first.onSubagentEnd({ id: SESSION }, at(5));
    assert.equal(paused.finishTs, null);
    assert.equal(paused.segments[0].endTs, at(5));
    testRun(first, { seq: 10, offset: 10, passed: 3 });

    // Рестарт плагина: in-memory карты потеряны, subagent/catalog повторно не приходит.
    const second = createMeasurementLifecycle({ store });
    testRun(second, { seq: 20, offset: 20, passed: 4 });

    const runs = store.events.list({ kind: 'test_run', cardId: CARD });
    assert.equal(runs.length, 3, 'все прогоны привязаны к карточке');
    assert.ok(runs.every((run) => run.agent === AGENT), 'у каждого прогона есть агент');
    assert.equal(runs[0].payload.passed, 4, 'финальный прогон первым: finalize_slice видит его');
    const measurement = store.measurements.get(opened.id);
    assert.ok(measurement.stages.length > 0, 'этапы после рестарта тоже в замере');
    assert.equal(measurement.toolCalls, 3);
  });
});

describe('k5911: test_run, provider_error и счётчики из session-событий', () => {
  it('testRunFromTool разбирает node --test, vitest, maven и не трогает не-тесты', () => {
    const nodeRun = testRunFromTool({
      name: 'pwsh',
      args: { command: 'node --test dsh-orchestrator/lib/x.test.mjs' },
      content: [{ type: 'text', text: 'ℹ tests 3\nℹ pass 2\nℹ fail 1\nℹ duration_ms 120.5\n' }],
      durationMs: 2100,
    });
    assert.deepEqual(nodeRun.payload, {
      passed: 2, failed: 1, durationSec: 2, cmd: 'node --test dsh-orchestrator/lib/x.test.mjs',
    });
    assert.deepEqual(parseTestCounts(' Tests  1 failed | 4 passed (5)'), { passed: 4, failed: 1 });
    assert.deepEqual(parseTestCounts('Tests:       2 failed, 3 passed, 5 total'), { passed: 3, failed: 2 });
    assert.deepEqual(parseTestCounts('Tests run: 5, Failures: 1, Errors: 0, Skipped: 1'), { passed: 3, failed: 1 });
    assert.equal(testRunFromTool({ name: 'pwsh', args: { command: 'git status' }, content: [], durationMs: 5 }), null);
    assert.equal(testRunFromTool({ name: 'read', args: { path: 'x' }, content: [], durationMs: 5 }), null);
  });

  it('завершённый shell-прогон тестов в потоке пишет test_run с карточкой и агентом', () => {
    openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-tr', model: MODEL, startTs: T0 });
    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-tr', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: 'coder-tr' },
    });
    const session = childSession('s-tr');
    lifecycle.onSessionEvent(session, {
      type: 'turn/start', seq: 2, time: Date.parse(T0), data: { turn: 1 },
    });
    lifecycle.onSessionEvent(session, {
      type: 'tool/ptc-dispatch-start', seq: 3, time: Date.parse(T0),
      data: { subCallId: 't1', name: 'pwsh', arguments: { command: 'node --test x.test.mjs' } },
    });
    lifecycle.onSessionEvent(session, {
      type: 'tool/ptc-dispatch', seq: 4, time: Date.parse(T0) + 2000,
      data: {
        subCallId: 't1', name: 'pwsh', arguments: { command: 'node --test x.test.mjs' },
        content: [{ type: 'text', text: 'ℹ tests 3\nℹ pass 2\nℹ fail 1\n' }], isError: false,
      },
    });
    const runs = store.events.list({ kind: 'test_run', cardId: CARD });
    assert.equal(runs.length, 1);
    assert.equal(runs[0].agent, 'coder-tr');
    assert.deepEqual(runs[0].payload, { passed: 2, failed: 1, durationSec: 2, cmd: 'node --test x.test.mjs' });
    const paused = lifecycle.onSubagentEnd({ id: 's-tr' }, at(1));
    assert.equal(paused.toolCalls, 1);
    assert.equal(paused.rounds, 1);
  });

  it('k5933: замер с именованными этапами даёт work, с одним other - work_unknown; секунды этапов копятся до округления', () => {
    store.cards.create({ id: 'k-work', columnId: 'todo', title: 'Работа' });
    store.cards.create({ id: 'k-other', columnId: 'todo', title: 'Other' });
    store.measurements.add({
      cardId: 'k-work', agent: 'coder-w', model: MODEL, complexity: 2, estimateMin: 10,
      startTs: at(0), finishTs: at(10),
      stages: [{ name: 'study', sec: 4 }, { name: 'study', sec: 4 }, { name: 'implement', sec: 592 }],
      stagesSource: 'hooks',
    });
    store.measurements.add({
      cardId: 'k-other', agent: 'coder-o', model: MODEL, complexity: 2, estimateMin: 10,
      startTs: at(20), finishTs: at(30),
      stages: [{ name: 'other', sec: 600 }],
    });
    const records = calibrationRecordsFromStore(store);
    const workRec = records.find((r) => r.card === 'k-work');
    assert.equal(workRec.stage_min.study, 0.1, '8 секунд study = 0.1 мин, а не 0.2 от двух кусков по 0.1');
    assert.equal(workRec.stage_min.implement, 9.9);
    const pairs = estimatePairs(records);
    const workPair = pairs.find((p) => p.card === 'k-work');
    const otherPair = pairs.find((p) => p.card === 'k-other');
    assert.equal(workPair.basis, 'work');
    assert.equal(workPair.fact, 10);
    assert.equal(otherPair.basis, 'unknown');
    assert.equal(otherPair.workUnknown, true);
  });

  it('llm/retry пишет provider_error, успешный ответ - provider_recovered; счётчики замера заполняются', () => {
    openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-pe', model: MODEL, startTs: T0 });
    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-pe', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: 'coder-pe' },
    });
    const session = childSession('s-pe');
    lifecycle.onSessionEvent(session, { type: 'turn/start', seq: 2, time: Date.parse(T0), data: { turn: 1 } });
    lifecycle.onSessionEvent(session, {
      type: 'request/header', seq: 3, time: Date.parse(T0),
      data: { header: { config: { provider: 'sub', model: MODEL } }, reason: 'initial' },
    });
    lifecycle.onSessionEvent(session, {
      type: 'llm/retry', seq: 4, time: Date.parse(T0) + 1000,
      data: { retry: 1, maxRetries: 3, provider: 'sub', failure: { status: 429, code: 'RATE_LIMIT', message: '429' }, delayMs: 10000 },
    });
    const errors = store.events.list({ kind: 'provider_error', cardId: CARD });
    assert.equal(errors.length, 1);
    assert.deepEqual(errors[0].payload, { cls: 'rate_limit', model: MODEL, retries: 1 });
    assert.equal(errors[0].agent, 'coder-pe');
    lifecycle.onSessionEvent(session, {
      type: 'assistant/message', seq: 5, time: Date.parse(T0) + 4000,
      data: { usage: { inputTokens: 10, outputTokens: 5 } },
    });
    const recovered = store.events.list({ kind: 'provider_recovered', cardId: CARD });
    assert.equal(recovered.length, 1);
    assert.deepEqual(recovered[0].payload, { cls: 'rate_limit', model: MODEL, retries: 1, durationSec: 3 });
    const paused = lifecycle.onSubagentEnd({ id: 's-pe' }, at(1));
    assert.equal(paused.retries, 1);
    assert.equal(paused.rounds, 1);
    assert.equal(paused.tokensIn, 10);
    assert.equal(paused.tokensOut, 5);
  });
});
