// Инструменты метрик и журнала: агрегаты окна и хвост событий на временном store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { MetricToolError, createMetricTools } from './metrics.mjs';

const FROM = '2026-01-01T00:00:00.000Z';
const TO = '2026-01-02T00:00:00.000Z';

let dir;
let store;
let tools;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
  store.columns.save({ id: 'done', title: 'Done', position: 3 });
  tools = createMetricTools({ store });
});

afterEach(() => {
  store?.close();
  store = null;
  tools = null;
  dir = null;
});

/** 2 карточки, 3 события, 2 замера (закрытый на 40 минут и открытый) - всё внутри FROM..TO. */
function seed() {
  store.cards.create({
    id: 'k1', columnId: 'todo', title: 'Первая', status: 'waiting', createdAt: '2026-01-01T09:00:00.000Z',
  });
  store.cards.create({
    id: 'k2', columnId: 'done', title: 'Вторая', status: 'done', createdAt: '2026-01-01T10:00:00.000Z',
  });
  store.events.append({ kind: 'tick', ts: '2026-01-01T09:30:00.000Z', actor: 'system' });
  store.events.append({ kind: 'done', ts: '2026-01-01T11:00:00.000Z', cardId: 'k2', actor: 'lead', payload: {} });
  store.events.append({
    kind: 'stage', ts: '2026-01-01T12:00:00.000Z', cardId: 'k1', agent: 'coder-1', actor: 'agent', payload: { stage: 'code' },
  });
  store.measurements.add({
    cardId: 'k1', agent: 'coder-1', model: 'pool/model',
    startTs: '2026-01-01T09:05:00.000Z', finishTs: '2026-01-01T09:45:00.000Z',
  });
  store.measurements.add({ cardId: 'k2', agent: 'coder-2', model: 'pool/model', startTs: '2026-01-01T10:00:00.000Z' });
}

const isCode = (code) => (error) => error instanceof MetricToolError && error.code === code;

describe('metric_show', () => {
  it('считает карточки по колонкам/статусам, события по kind и замеры за окно', () => {
    seed();

    const result = tools.metricShow({ from: FROM, to: TO });

    assert.equal(result.ok, true);
    assert.deepEqual(result.window, { from: FROM, to: TO });
    const { signals, ...rest } = result.metrics;
    assert.deepEqual(rest, {
      cards: { byColumn: { done: 1, todo: 1 }, byStatus: { done: 1, waiting: 1 } },
      events: { byKind: { done: 1, stage: 1, tick: 1 } },
      measurements: { count: 2, totalMin: 40 },
    });
    // k5893: сигналы - отдельный агрегат; в этом окне событий сигналов нет.
    assert.equal(signals.list.length, 10);
    assert.deepEqual(signals.suggested, []);
    assert.deepEqual(signals.candidates, []);
    assert.equal(store.events.list({ afterId: 0 }).length, 3, 'чтение не пишет события');
  });

  it('фильтр metrics оставляет только названные агрегаты', () => {
    seed();

    const result = tools.metricShow({ from: FROM, to: TO, metrics: ['cards.byStatus', 'measurements.count'] });

    assert.deepEqual(result.metrics, {
      cards: { byStatus: { done: 1, waiting: 1 } },
      measurements: { count: 2 },
    });
  });

  it('пустое окно - пустые агрегаты, а не ошибка', () => {
    seed();

    const result = tools.metricShow({ from: '2025-01-01T00:00:00.000Z', to: '2025-01-02T00:00:00.000Z' });

    const { signals, ...rest } = result.metrics;
    assert.deepEqual(rest, {
      cards: { byColumn: {}, byStatus: {} },
      events: { byKind: {} },
      measurements: { count: 0, totalMin: 0 },
    });
    assert.ok(signals.list.every((signal) => signal.value === null && signal.n === 0));
  });

  it('без окна берёт последние 30 дней до сейчас', () => {
    const result = tools.metricShow();

    const span = Date.parse(result.window.to) - Date.parse(result.window.from);
    assert.equal(span, 30 * 86400000);
    assert.ok(Math.abs(Date.parse(result.window.to) - Date.now()) < 5000);
  });

  it('неизвестный агрегат, перевёрнутое окно и плохая дата - INVALID_ARGUMENT', () => {
    for (const args of [
      { metrics: ['cards.unknown'] },
      { metrics: 'events.byKind' },
      { from: TO, to: FROM },
      { from: 'не дата' },
    ]) {
      assert.throws(() => tools.metricShow(args), isCode('INVALID_ARGUMENT'), JSON.stringify(args));
    }
  });
});

describe('metric_show: signals (k5893)', () => {
  /** Три ошибки провайдера - порог повторяемости count-сигнала (3) перешагнут. */
  function seedProviderErrors() {
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая' });
    for (let i = 0; i < 3; i += 1) {
      store.events.append({
        kind: 'provider_error', ts: '2026-01-01T10:0' + i + ':00.000Z', cardId: 'k1', agent: 'coder-1',
        payload: { cls: 'rate_limit', model: 'pool/model' },
      });
    }
  }

  it('считает сигналы окна с числами и открытыми кандидатами store', () => {
    seedProviderErrors();
    const saved = store.signals.addObservation({
      signal: 'provider_error', bucket: '2026-01-01T10', windowFrom: FROM, windowTo: TO,
      n: 3, value: 3, share: 1, trend: 'up', unit: 'events', evidence: [1, 2, 3], repeatable: true,
    });
    store.signals.openCandidate({
      signal: 'provider_error', observationId: saved.row.id, title: 'Ошибки провайдера',
      value: 3, n: 3, threshold: 3, evidence: [1, 2, 3],
    });

    const result = tools.metricShow({ from: FROM, to: TO, metrics: ['signals'] });

    assert.deepEqual(Object.keys(result.metrics), ['signals']);
    const { list, suggested, candidates } = result.metrics.signals;
    const provider = list.find((signal) => signal.id === 'provider_error');
    assert.equal(provider.value, 3);
    assert.equal(provider.n, 3);
    assert.equal(provider.repeatable, true);
    assert.deepEqual(provider.evidence, [1, 2, 3]);
    assert.deepEqual(suggested.map((item) => item.signal), ['provider_error']);
    assert.deepEqual(candidates.map((item) => item.signal), ['provider_error']);
  });

  it('окно задаёт числа: событие вне окна не считается, а чтение не пишет', () => {
    seedProviderErrors();
    const before = store.events.list({ afterId: 0 }).length;
    const inside = tools.metricShow({ from: FROM, to: TO, metrics: ['signals'] });
    assert.equal(inside.metrics.signals.list.find((signal) => signal.id === 'provider_error').value, 3);
    const outside = tools.metricShow({ from: '2025-01-01T00:00:00.000Z', to: '2025-01-02T00:00:00.000Z', metrics: ['signals'] });
    assert.equal(outside.metrics.signals.list.find((signal) => signal.id === 'provider_error').value, null);
    assert.equal(store.events.list({ afterId: 0 }).length, before);
  });
});

describe('log_tail', () => {
  it('отдаёт хвост журнала по возрастанию id и курсор страницы', () => {
    seed();

    const page = tools.logTail();

    assert.equal(page.ok, true);
    assert.deepEqual(page.events.map((event) => event.kind), ['tick', 'done', 'stage']);
    assert.equal(page.cursor, page.events.at(-1).id);
  });

  it('фильтрует по kind и card', () => {
    seed();

    assert.deepEqual(tools.logTail({ kind: 'done' }).events.map((event) => event.kind), ['done']);
    assert.deepEqual(tools.logTail({ card: 'k1' }).events.map((event) => event.kind), ['stage']);
  });

  it('limit режет страницу, since двигает курсор', () => {
    seed();

    const first = tools.logTail({ limit: 2 });
    assert.equal(first.events.length, 2);

    const second = tools.logTail({ since: first.cursor, limit: 2 });
    assert.deepEqual(second.events.map((event) => event.kind), ['stage']);

    const empty = tools.logTail({ since: second.cursor });
    assert.deepEqual(empty.events, []);
    assert.equal(empty.cursor, second.cursor, 'пустая страница не откатывает курсор');
  });

  it('latest отдаёт последнюю страницу, before листает вглубь без пропусков', () => {
    seed();

    const latest = tools.logTail({ latest: true, limit: 2 });
    assert.deepEqual(latest.events.map((event) => event.kind), ['done', 'stage']);
    assert.equal(latest.oldest, latest.events[0].id);
    assert.equal(latest.cursor, latest.events.at(-1).id);
    assert.equal(latest.hasMore, true);

    const older = tools.logTail({ before: latest.oldest, limit: 2 });
    assert.deepEqual(older.events.map((event) => event.kind), ['tick']);
    assert.equal(older.oldest, older.events[0].id);
    assert.equal(older.hasMore, false);

    const empty = tools.logTail({ before: older.oldest });
    assert.deepEqual(empty.events, []);
    assert.equal(empty.cursor, older.oldest, 'пустая страница не откатывает курсор');
  });

  it('actor фильтрует по точному совпадению', () => {
    seed();

    assert.deepEqual(tools.logTail({ actor: 'lead' }).events.map((event) => event.kind), ['done']);
    assert.deepEqual(tools.logTail({ actor: 'agent', kind: 'stage' }).events.map((event) => event.kind), ['stage']);
  });

  it('неверные аргументы - INVALID_ARGUMENT', () => {
    for (const args of [{ since: -1 }, { limit: 0 }, { kind: '' }, { card: 42 }, { before: 0 }, { latest: 'yes' }, { latest: true, before: 3 }]) {
      assert.throws(() => tools.logTail(args), isCode('INVALID_ARGUMENT'), JSON.stringify(args));
    }
  });
});

describe('конфигурация', () => {
  it('без store - CONFIG, неизвестный актор - INVALID_ARGUMENT', () => {
    assert.throws(() => createMetricTools({}), isCode('CONFIG'));
    assert.throws(() => createMetricTools({ store, actor: 'chef' }), isCode('INVALID_ARGUMENT'));
  });
});
