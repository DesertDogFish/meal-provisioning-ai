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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metrics-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
  store.columns.save({ id: 'done', title: 'Done', position: 3 });
  tools = createMetricTools({ store });
});

afterEach(() => {
  store?.close();
  store = null;
  tools = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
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
    assert.deepEqual(result.metrics, {
      cards: { byColumn: { done: 1, todo: 1 }, byStatus: { done: 1, waiting: 1 } },
      events: { byKind: { done: 1, stage: 1, tick: 1 } },
      measurements: { count: 2, totalMin: 40 },
    });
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

    assert.deepEqual(result.metrics, {
      cards: { byColumn: {}, byStatus: {} },
      events: { byKind: {} },
      measurements: { count: 0, totalMin: 0 },
    });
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

  it('неверные аргументы - INVALID_ARGUMENT', () => {
    for (const args of [{ since: -1 }, { limit: 0 }, { kind: '' }, { card: 42 }]) {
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
