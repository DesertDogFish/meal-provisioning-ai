// k6010: backfill этапов старых замеров из сессий DSH - честность, идемпотентность, окно.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { tempDir } from '../../testlib/temp.mjs';
import { openStore } from '../store/index.mjs';
import { closedStageCoverage } from '../process/stage-health.mjs';
import { applyStagesBackfill, formatBackfillReport, planStagesBackfill } from './stages-backfill.mjs';

const CARD = 'k7001';
const T0 = '2026-12-20T01:02:00.000Z';
const T0MS = Date.parse(T0);
const at = (sec) => new Date(T0MS + sec * 1000).toISOString();

const line = (value) => JSON.stringify(value);
const header = (id, extra = {}) => line({ type: 'session', version: 4, id, createdAt: T0MS, ...extra });
const catalog = (childId, name) => line({ type: 'subagent/catalog', seq: 1, time: T0MS, data: { version: 3, childId, childCreatedAt: T0MS, mode: 'continuable', label: 'задача', name } });
const stepStart = (seq, sec) => line({ type: 'step/start', seq, time: T0MS + sec * 1000, data: { turn: 1, step: 1 } });
const stepEnd = (seq, sec) => line({ type: 'step/end', seq, time: T0MS + sec * 1000, data: { turn: 1, step: 1 } });
const toolStart = (seq, sec, name = 'read') => line({ type: 'tool/ptc-dispatch-start', seq, time: T0MS + sec * 1000, data: { subCallId: 'c1', name, arguments: {} } });
const toolEnd = (seq, sec, name = 'read') => line({ type: 'tool/ptc-dispatch', seq, time: T0MS + sec * 1000, data: { subCallId: 'c1', name, arguments: {}, content: [] } });

let store = null;
afterEach(() => {
  store?.close();
  store = null;
});

function makeStore() {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Backfill', complexity: 2, estimateMin: 10 });
  return store;
}

function addMeasurement(fields = {}) {
  return store.measurements.add({ cardId: CARD, agent: 'coder-a', startTs: T0, finishTs: at(120), estimateMin: 10, complexity: 2, ...fields });
}

/** Корень хранилища: родительская сессия с каталогом + дочерняя сессия с событиями. */
function makeSessions({ childEvents = [stepStart(1, 0), toolStart(2, 10), toolEnd(3, 70), stepEnd(4, 70)], childName = 'coder-a', childId = 'child-a' } = {}) {
  const root = tempDir('backfill-sessions-');
  const parentDir = path.join(root, '--workspace--', 'parent');
  fs.mkdirSync(parentDir, { recursive: true });
  fs.writeFileSync(path.join(parentDir, 'session.v4.jsonl'), [header('parent'), catalog(childId, childName)].join('\n') + '\n', 'utf8');
  const childDir = path.join(root, '--workspace--', childId);
  fs.mkdirSync(childDir, { recursive: true });
  fs.writeFileSync(path.join(childDir, 'session.v4.jsonl'), [header(childId, { origin: 'subagent', parentSession: 'session-parent' }), ...childEvents].join('\n') + '\n', 'utf8');
  return root;
}

describe('stages backfill', () => {
  it('заполняет замер из сессии по каталогу: этапы в store, guard-покрытие полное', async () => {
    makeStore();
    const measurement = addMeasurement();
    const root = makeSessions();
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.equal(plan.entries[0].status, 'filled');
    assert.deepEqual(plan.entries[0].stages, [{ name: 'study', sec: 70 }]);
    assert.equal(plan.entries[0].sessions[0].sessionId, 'child-a');
    const applied = applyStagesBackfill({ store, plan });
    assert.deepEqual(applied, [measurement.id]);
    const saved = store.measurements.get(measurement.id);
    assert.deepEqual(saved.stages, [{ name: 'study', sec: 70 }]);
    assert.equal(saved.stagesSource, 'hooks');
    assert.equal(closedStageCoverage(store, CARD).missing, 0);
  });

  it('замер с этапами не перезаписывается', async () => {
    makeStore();
    const measurement = addMeasurement({ stages: [{ name: 'implement', sec: 42 }] });
    const root = makeSessions();
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.equal(plan.entries[0].status, 'has-stages');
    assert.deepEqual(applyStagesBackfill({ store, plan }), []);
    assert.deepEqual(store.measurements.get(measurement.id).stages, [{ name: 'implement', sec: 42 }]);
  });

  it('нет сессии - честная пометка, store не меняется', async () => {
    makeStore();
    const measurement = addMeasurement({ agent: 'coder-missing' });
    const root = makeSessions();
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.equal(plan.entries[0].status, 'no-session');
    assert.match(formatBackfillReport(plan), /не восстановлено: сессия не найдена/);
    assert.deepEqual(applyStagesBackfill({ store, plan }), []);
    assert.deepEqual(store.measurements.get(measurement.id).stages, []);
  });

  it('dry-run показывает план, но store не пишет', async () => {
    makeStore();
    const measurement = addMeasurement();
    const root = makeSessions();
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root], dryRun: true });
    assert.equal(plan.entries[0].status, 'filled');
    assert.match(formatBackfillReport(plan), /dry-run: store не изменён/);
    assert.match(formatBackfillReport(plan), /будет записано/);
    assert.deepEqual(store.measurements.get(measurement.id).stages, []);
  });

  it('повторный backfill идемпотентен: этапы не задваиваются', async () => {
    makeStore();
    const measurement = addMeasurement();
    const root = makeSessions();
    const first = await planStagesBackfill({ store, card: CARD, roots: [root] });
    applyStagesBackfill({ store, plan: first });
    const second = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.equal(second.entries[0].status, 'has-stages');
    assert.deepEqual(applyStagesBackfill({ store, plan: second }), []);
    assert.deepEqual(store.measurements.get(measurement.id).stages, [{ name: 'study', sec: 70 }]);
  });

  it('окно замера обрезает секунды за пределами замера', async () => {
    makeStore();
    addMeasurement();
    const root = makeSessions({ childEvents: [stepStart(1, 0), toolStart(2, 0), toolEnd(3, 300), stepEnd(4, 300)] });
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.deepEqual(plan.entries[0].stages, [{ name: 'study', sec: 120 }]);
  });

  it('явно названная сессия раскладывается по окну без каталога', async () => {
    makeStore();
    addMeasurement();
    const root = makeSessions();
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root], sessions: ['child-a'] });
    assert.equal(plan.entries[0].status, 'filled');
    assert.equal(plan.entries[0].sessions[0].source, 'явно');
    assert.deepEqual(plan.entries[0].stages, [{ name: 'study', sec: 70 }]);
  });

  it('точная привязка session_telemetry важнее каталога', async () => {
    makeStore();
    const measurement = addMeasurement();
    const root = makeSessions({ childName: 'coder-other' });
    store.sessionTelemetry.checkpoint({ sessionId: 'child-a', agent: 'coder-a', measurementId: measurement.id, cardId: CARD });
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.equal(plan.entries[0].status, 'filled');
    assert.equal(plan.entries[0].sessions[0].source, 'телеметрия');
    assert.deepEqual(plan.entries[0].stages, [{ name: 'study', sec: 70 }]);
  });

  it('имя в каталоге не совпало с агентом замера - сессия не приписывается', async () => {
    makeStore();
    addMeasurement();
    const root = makeSessions({ childName: 'coder-other' });
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.equal(plan.entries[0].status, 'no-session');
  });

  it('события без интервалов - no-stages, а не выдуманные минуты', async () => {
    makeStore();
    addMeasurement();
    const root = makeSessions({ childEvents: [line({ type: 'turn/start', seq: 1, time: T0MS, data: { turn: 1 } })] });
    const plan = await planStagesBackfill({ store, card: CARD, roots: [root] });
    assert.equal(plan.entries[0].status, 'no-stages');
    assert.match(formatBackfillReport(plan), /нет событий в окне/);
  });
});