// k5891: жизненный цикл замера - start на spawn_assigned, finish по subagent/end,
// total = реальное время, этапы из session-событий DSH (§10.4, §14.1).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { chooseForStage } from './spawn.mjs';
import {
  createMeasurementLifecycle, openMeasurementForAssignment, projectSessionTrace, stageForTool,
} from './measurement-lifecycle.mjs';

const CARD = 'k7001';
const MODEL = 'sub/model';
const T0 = '2026-12-19T10:00:00.000Z';
const T1 = '2026-12-19T10:05:00.000Z';

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'measure-lifecycle-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Замер k5891', complexity: 2, estimateMin: 20 });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const iso = (offsetSec) => new Date(Date.parse(T0) + offsetSec * 1000).toISOString();
const childSession = (id) => ({ id, header: { origin: 'subagent', parentSession: 's-lead' } });
const sumSeconds = (stages, name) => stages.filter((s) => s.name === name).reduce((sum, s) => sum + s.sec, 0);

describe('stageForTool', () => {
  it('маппит инструменты и команды shell в этапы замеров', () => {
    assert.equal(stageForTool('read'), 'study');
    assert.equal(stageForTool('edit'), 'implement');
    assert.equal(stageForTool('pwsh', { command: 'node --test dsh-orchestrator/lib/x.test.mjs' }), 'tests');
    assert.equal(stageForTool('pwsh', { command: 'node scripts/guard.mjs --strict' }), 'gates');
    assert.equal(stageForTool('pwsh', { command: 'git status --short' }), 'study');
    assert.equal(stageForTool('pwsh', { command: 'Write-Output hi' }), 'other');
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
});

describe('measurement lifecycle', () => {
  it('start на spawn_assigned → события сессии → subagent/end: total = реальное время, этапы из событий', () => {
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
    const closed = lifecycle.onSubagentEnd({ id: 's-child', stopReason: 'completed' }, T1);
    assert.ok(closed);
    assert.equal(closed.finishTs, T1);
    assert.equal(closed.startTs, T0);
    assert.equal((Date.parse(closed.finishTs) - Date.parse(closed.startTs)) / 60000, 5);
    assert.equal(closed.stagesSource, 'hooks');
    assert.equal(sumSeconds(closed.stages, 'study'), 60);
    assert.equal(sumSeconds(closed.stages, 'implement'), 60);
    assert.equal(closed.toolCalls, 2);
    assert.equal(closed.rounds, 1);
    assert.equal(closed.tokensIn, 50);
    assert.equal(closed.tokensOut, 10);
    assert.equal(closed.retries, 0);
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
    const closed = lifecycle.onSubagentEnd({ id: 's-child-x' }, T1);
    assert.equal(closed.stagesSource, 'agent');
    assert.deepEqual(closed.stages, [{ name: 'implement', sec: 120 }]);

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
    const closed2 = lifecycle2.onSubagentEnd({ id: 's-child-y' }, T1);
    assert.equal(closed2.stagesSource, 'mixed');
    assert.equal(sumSeconds(closed2.stages, 'implement'), 10);
  });

  it('disposal сессии тоже закрывает замер (агент перестал работать)', () => {
    openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-1d', model: MODEL, startTs: T0 });
    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-child-d', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'd', name: 'coder-1d' },
    });
    const closed = lifecycle.onSessionDisposed({ id: 's-child-d' }, T1);
    assert.ok(closed);
    assert.equal(closed.finishTs, T1);
  });
});
