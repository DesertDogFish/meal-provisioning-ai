// k5970: факты сессии DSH попадают в замер по ходу работы (без subagent/end и ручных
// вызовов), переживают рестарт плагина и не дублируются при повторе событий.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createMeasurementLifecycle, openMeasurementForAssignment } from './measurement-lifecycle.mjs';

const CARD = 'k7100';
const MODEL = 'sub/model';
const T0 = '2026-12-19T11:00:00.000Z';
const at = (sec) => new Date(Date.parse(T0) + sec * 1000).toISOString();
const iso = (sec) => new Date(Date.parse(T0) + sec * 1000).toISOString();
const sumSeconds = (stages, name) => stages.filter((s) => s.name === name).reduce((sum, s) => sum + s.sec, 0);
const child = (id) => ({ id, header: { origin: 'subagent', parentSession: 's-lead' } });

let store;
beforeEach(() => {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
  store.columns.save({ id: 'done', title: 'Done', position: 2 });
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Автосбор', complexity: 2, estimateMin: 20 });
});
afterEach(() => { store?.close(); store = null; });

function feed(lifecycle, session, events) {
  for (const event of events) lifecycle.onSessionEvent(session, event);
}

describe('k5970: автоматическая запись фактов сессии в замер', () => {
  it('токены, tool_calls, раунды и этапы попадают в замер до subagent/end', () => {
    openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-t1', model: MODEL, startTs: T0, estimateMin: 20, complexity: 2 });
    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-t1', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: 'coder-t1' },
    });
    const session = child('s-t1');
    feed(lifecycle, session, [
      { type: 'turn/start', seq: 2, time: Date.parse(iso(0)), data: { turn: 1 } },
      { type: 'step/start', seq: 3, time: Date.parse(iso(0)), data: { turn: 1, step: 1 } },
      { type: 'tool/ptc-dispatch-start', seq: 4, time: Date.parse(iso(5)), data: { subCallId: 'c1', name: 'read', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 5, time: Date.parse(iso(35)), data: { subCallId: 'c1', name: 'read', arguments: {}, content: [] } },
      { type: 'assistant/message', seq: 6, time: Date.parse(iso(36)), data: { usage: { inputTokens: 50, outputTokens: 10 } } },
      { type: 'step/end', seq: 7, time: Date.parse(iso(40)), data: { turn: 1, step: 1 } },
    ]);
    // Сессия ещё жива, subagent/end не было - факты уже в замере.
    const mid = store.measurements.activeFor('coder-t1');
    assert.ok(mid);
    assert.equal(mid.tokensIn, 50);
    assert.equal(mid.tokensOut, 10);
    assert.equal(mid.toolCalls, 1);
    assert.equal(mid.rounds, 1);
    assert.equal(mid.retries, 0);
    assert.equal(mid.stagesSource, 'hooks');
    assert.equal(sumSeconds(mid.stages, 'study'), 40);

    const row = store.sessionTelemetry.get('s-t1');
    assert.equal(row.agent, 'coder-t1');
    assert.equal(row.cardId, CARD);
    assert.equal(row.measurementId, mid.id);
    assert.equal(row.tokensIn, 50);
    assert.equal(row.lastSeq, 7);
  });

  it('рестарт плагина: новая сессия-подписчик восстанавливает session->agent и продолжает тот же замер без дублей', () => {
    const opened = openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-r1', model: MODEL, startTs: T0, estimateMin: 20, complexity: 2 });
    const first = createMeasurementLifecycle({ store });
    first.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-r1', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: 'coder-r1' },
    });
    const session = child('s-r1');
    feed(first, session, [
      { type: 'turn/start', seq: 2, time: Date.parse(iso(0)), data: { turn: 1 } },
      { type: 'step/start', seq: 3, time: Date.parse(iso(0)), data: { turn: 1, step: 1 } },
      { type: 'tool/ptc-dispatch-start', seq: 4, time: Date.parse(iso(5)), data: { subCallId: 'c1', name: 'read', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 5, time: Date.parse(iso(35)), data: { subCallId: 'c1', name: 'read', arguments: {}, content: [] } },
      { type: 'assistant/message', seq: 6, time: Date.parse(iso(36)), data: { usage: { inputTokens: 50, outputTokens: 10 } } },
      { type: 'step/end', seq: 7, time: Date.parse(iso(40)), data: { turn: 1, step: 1 } },
    ]);
    // Рестарт: in-memory карты потеряны, каталог повторно не приходит.
    const second = createMeasurementLifecycle({ store });
    feed(second, session, [
      { type: 'turn/start', seq: 8, time: Date.parse(iso(60)), data: { turn: 2 } },
      { type: 'step/start', seq: 9, time: Date.parse(iso(60)), data: { turn: 2, step: 2 } },
      { type: 'tool/ptc-dispatch-start', seq: 10, time: Date.parse(iso(60)), data: { subCallId: 'c2', name: 'edit', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 11, time: Date.parse(iso(90)), data: { subCallId: 'c2', name: 'edit', arguments: {}, content: [] } },
      { type: 'assistant/message', seq: 12, time: Date.parse(iso(91)), data: { usage: { inputTokens: 25, outputTokens: 5 } } },
      { type: 'step/end', seq: 13, time: Date.parse(iso(100)), data: { turn: 2, step: 2 } },
    ]);
    const after = store.measurements.get(opened.id);
    assert.equal(after.tokensIn, 75, '50 до рестарта + 25 после, без удвоения');
    assert.equal(after.tokensOut, 15);
    assert.equal(after.toolCalls, 2);
    assert.equal(after.rounds, 2);
    assert.equal(sumSeconds(after.stages, 'study'), 40);
    assert.equal(sumSeconds(after.stages, 'implement'), 40);

    // Повторная доставка того же события (тот же seq) не считается второй раз.
    feed(second, session, [
      { type: 'assistant/message', seq: 12, time: Date.parse(iso(91)), data: { usage: { inputTokens: 999, outputTokens: 999 } } },
    ]);
    assert.equal(store.measurements.get(opened.id).tokensIn, 75);
    const row = store.sessionTelemetry.get('s-r1');
    assert.equal(row.tokensIn, 75);
    assert.equal(row.measurementId, opened.id);
  });

  it('без usage токены остаются null; ручной self-report этапов не ломает автосбор (mixed)', () => {
    const opened = openMeasurementForAssignment({ store, cardId: CARD, agent: 'coder-m1', model: MODEL, startTs: T0 });
    store.measurements.appendStage(opened.id, { name: 'study', sec: 30 });
    const lifecycle = createMeasurementLifecycle({ store });
    lifecycle.onSessionEvent({ id: 's-lead' }, {
      type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
      data: { version: 3, childId: 's-m1', childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name: 'coder-m1' },
    });
    feed(lifecycle, child('s-m1'), [
      { type: 'turn/start', seq: 2, time: Date.parse(iso(0)), data: { turn: 1 } },
      { type: 'step/start', seq: 3, time: Date.parse(iso(0)), data: { turn: 1, step: 1 } },
      { type: 'tool/ptc-dispatch-start', seq: 4, time: Date.parse(iso(0)), data: { subCallId: 'c1', name: 'edit', arguments: {} } },
      { type: 'tool/ptc-dispatch', seq: 5, time: Date.parse(iso(10)), data: { subCallId: 'c1', name: 'edit', arguments: {}, content: [] } },
      { type: 'step/end', seq: 6, time: Date.parse(iso(10)), data: { turn: 1, step: 1 } },
    ]);
    const mid = store.measurements.activeFor('coder-m1');
    assert.equal(mid.tokensIn, null);
    assert.equal(mid.tokensOut, null);
    assert.equal(mid.stagesSource, 'mixed');
    assert.equal(sumSeconds(mid.stages, 'study'), 30);
    assert.equal(sumSeconds(mid.stages, 'implement'), 10);
  });
});
