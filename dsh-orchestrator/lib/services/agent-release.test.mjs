// k6008: releaseStoppedAgent - остановленный агент освобождает слот, но не воскрешает
// закрытые карточки и не пишет второй status_change на повторе.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { openWorkOfAgent, releaseStoppedAgent } from './agent-release.mjs';

const CARD = 'k6008';
const AGENT = 'coder-1s';
const MODEL = 'sub/subq-savant-1.4';
const T0 = '2026-12-20T10:00:00.000Z';
const T1 = '2026-12-20T10:05:00.000Z';
const COLUMNS = ['todo', 'in_progress', 'done'].map((id, position) => ({ id, title: id, position }));

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Остановка агента' });
  store.cards.update(CARD, { currentAgent: AGENT, currentModel: MODEL, status: 'running' });
  store.agents.register({ name: AGENT, baseName: AGENT, model: MODEL, createdAt: T0 });
  store.measurements.add({ cardId: CARD, agent: AGENT, model: MODEL, startTs: T0 });
});

afterEach(() => {
  store?.close();
  store = null;
});

const release = (at = T1) => releaseStoppedAgent({ store, agent: AGENT, at, actor: 'lead', rulesVersion: '1' });

describe('openWorkOfAgent', () => {
  it('отдаёт открытый замер и карточку агента', () => {
    const measurement = store.measurements.activeFor(AGENT);

    assert.deepEqual(openWorkOfAgent(store, AGENT), { measurementIds: [measurement.id], cardIds: [CARD] });
  });

  it('закрытые замер и карточка работой не считаются', () => {
    release();

    assert.deepEqual(openWorkOfAgent(store, AGENT), { measurementIds: [], cardIds: [] });
  });

  it('неизвестный агент - пусто, пустые аргументы - TypeError', () => {
    assert.deepEqual(openWorkOfAgent(store, 'coder-none'), { measurementIds: [], cardIds: [] });
    assert.throws(() => openWorkOfAgent(store, ' '), { name: 'TypeError', message: /agent/ });
    assert.throws(() => openWorkOfAgent({}, AGENT), { name: 'TypeError', message: /store/ });
  });
});

describe('releaseStoppedAgent', () => {
  it('закрывает замер, снимает карточку с running и выводит агента из пула', () => {
    const measurement = store.measurements.activeFor(AGENT);

    const result = release();

    assert.deepEqual(result, { cardIds: [CARD], measurementIds: [measurement.id], retired: true });
    assert.equal(store.measurements.activeFor(AGENT), null);
    assert.equal(store.measurements.get(measurement.id).finishTs, T1);
    const card = store.cards.get(CARD);
    assert.equal(card.status, 'waiting');
    assert.equal(card.currentAgent, null);
    assert.equal(card.currentModel, null);
    const [event] = store.events.list({ cardId: CARD, kind: 'status_change' });
    assert.deepEqual([event.payload.from, event.payload.to], ['running', 'waiting']);
    assert.equal(store.agents.get(AGENT).status, 'retired');
  });

  it('закрытая карточка (Done) не воскрешается: замер закрыт, карточка и агент-поле на месте', () => {
    store.cards.move(CARD, 'done');
    store.cards.complete(CARD, T1);

    const result = release();

    assert.deepEqual(result.cardIds, []);
    assert.equal(result.measurementIds.length, 1);
    assert.equal(store.measurements.activeFor(AGENT), null);
    const card = store.cards.get(CARD);
    assert.equal(card.columnId, 'done');
    assert.equal(card.status, 'done');
    assert.equal(card.currentAgent, AGENT);
    assert.equal(store.events.list({ cardId: CARD, kind: 'status_change' }).length, 0);
  });

  it('повтор идемпотентен: второго status_change и второго закрытия нет', () => {
    const first = release();
    const second = release(T1);

    assert.deepEqual(second, { cardIds: [], measurementIds: [], retired: true });
    assert.equal(first.measurementIds.length, 1);
    assert.equal(store.events.list({ cardId: CARD, kind: 'status_change' }).length, 1);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
  });
});
