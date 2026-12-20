// k5893: сервис сигналов end-to-end на store - авто-наблюдения, кандидаты, идемпотентность,
// тик и чтение без записи.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { SCHEMA_VERSION } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';
import { tick } from './tick.mjs';
import {
  collectSignals, collectSignalsOnce, listSignals, signalBucket,
} from './signals.mjs';

const NOW = new Date('2026-12-19T12:00:00.000Z');
const T0 = '2026-12-19T10:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signals-service-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'review', title: 'Review', position: 1 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
  for (let i = 1; i <= 6; i += 1) store.cards.create({ id: 'k' + i, columnId: 'todo', title: 'Карточка ' + i });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

/** Фикстура с повторяющимся сигналом: 6 карточек прошли ревью, 3 вернулись. */
function seedRework() {
  for (let i = 1; i <= 6; i += 1) {
    store.events.append({ kind: 'column_enter', ts: at(i), cardId: 'k' + i, payload: { from: 'todo', to: 'review' } });
    store.events.append({ kind: 'review_verdict', ts: at(i + 10), cardId: 'k' + i, payload: { verdict: 'approve', commitRef: 'c' + i } });
    // Ревью короткое: очередь не превращается в зависание, иначе тест ловил бы два кандидата.
    store.events.append({ kind: 'column_leave', ts: at(i + 11), cardId: 'k' + i, payload: { from: 'review', to: 'in_progress' } });
  }
  for (let i = 1; i <= 3; i += 1) {
    store.events.append({ kind: 'review_return', ts: at(20 + i), cardId: 'k' + i, payload: { verdict: 'reject', remarksCount: 1 } });
  }
}

describe('collectSignals', () => {
  it('пишет наблюдения с числами и evidence, открывает кандидата по порогу', () => {
    seedRework();
    const result = collectSignals({ store, now: NOW });
    assert.equal(result.bucket, signalBucket(NOW));
    assert.equal(result.window.until, NOW.toISOString());
    const rework = result.observations.find((row) => row.signal === 'rework');
    assert.ok(rework, 'наблюдение rework записано');
    assert.equal(rework.value, 0.5);
    assert.equal(rework.n, 6);
    assert.equal(rework.repeatable, true);
    assert.equal(rework.evidence.length, 3);
    assert.deepEqual(result.candidates.map((row) => row.signal), ['rework']);
    assert.equal(result.candidates[0].status, 'open');
    // наблюдений ровно столько, сколько сигналов с данными (нули не пишутся)
    assert.equal(result.observations.length, store.signals.listObservations().length);
  });

  it('повтор в том же bucket не дублирует наблюдения и кандидатов', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    const before = [store.signals.listObservations().length, store.signals.listCandidates().length];
    const again = collectSignals({ store, now: NOW });
    assert.deepEqual([again.observations.length, again.candidates.length], [0, 0]);
    assert.deepEqual([store.signals.listObservations().length, store.signals.listCandidates().length], before);
  });

  it('следующий bucket - новое наблюдение того же сигнала', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    const later = new Date(NOW.getTime() + 3600000);
    collectSignals({ store, now: later });
    assert.equal(store.signals.listObservations({ signal: 'rework' }).length, 2);
  });

  it('сигналы без событий не пишутся: пустое окно - пустая история', () => {
    const result = collectSignals({ store, now: NOW });
    assert.deepEqual(result.observations, []);
    assert.deepEqual(result.candidates, []);
    assert.equal(store.signals.listObservations().length, 0);
  });
});

describe('collectSignalsOnce', () => {
  it('не чаще раза в час: второй вызов пропускается, следующий час - работает', () => {
    seedRework();
    const first = collectSignalsOnce({ store, now: NOW });
    assert.equal(first.skipped, false);
    assert.ok(first.observations.length > 0);
    assert.equal(store.signals.hasRun(signalBucket(NOW)), true);
    assert.equal(collectSignalsOnce({ store, now: NOW }).skipped, true);
    const next = collectSignalsOnce({ store, now: new Date(NOW.getTime() + 3600000) });
    assert.equal(next.skipped, false);
  });

  it('отметка ставится и на пустом окне: журнал не сканируется каждую минуту впустую', () => {
    const result = collectSignalsOnce({ store, now: NOW });
    assert.equal(result.skipped, false);
    assert.deepEqual(result.observations, []);
    assert.equal(store.signals.hasRun(signalBucket(NOW)), true);
    assert.equal(collectSignalsOnce({ store, now: NOW }).skipped, true);
  });
});

describe('listSignals: только чтение', () => {
  it('отдаёт числа окна, предложения и открытых кандидатов, ничего не записывая', () => {
    seedRework();
    collectSignals({ store, now: NOW });
    const counts = () => [
      store.events.list({ limit: 100000 }).length,
      store.signals.listObservations().length,
      store.signals.listCandidates().length,
    ];
    const before = counts();
    const listed = listSignals({ store, now: NOW });
    assert.deepEqual(counts(), before, 'чтение не пишет');
    const rework = listed.signals.find((signal) => signal.id === 'rework');
    assert.equal(rework.value, 0.5);
    assert.equal(rework.n, 6);
    assert.deepEqual(listed.suggested.map((item) => item.signal), ['rework']);
    assert.deepEqual(listed.candidates.map((item) => item.signal), ['rework']);
  });
});

describe('тик', () => {
  it('собирает наблюдения один раз за час и не добавляет событий', () => {
    seedRework();
    const eventsBefore = store.events.list({ limit: 100000 }).length;
    tick({ store, now: NOW });
    const afterFirst = store.signals.listObservations().length;
    assert.ok(afterFirst > 0, 'наблюдения записаны тиком');
    tick({ store, now: NOW });
    assert.equal(store.signals.listObservations().length, afterFirst, 'повтор тика в том же часу не пишет');
    assert.equal(store.events.list({ limit: 100000 }).length, eventsBefore, 'тик не засоряет журнал');
    assert.equal(store.events.list({ kind: 'tick_error', limit: 10 }).length, 0);
  });
});

describe('миграция схемы', () => {
  it('старая БД без таблиц сигналов получает их при открытии', () => {
    store.close();
    const raw = new DatabaseSync(path.join(dir, 'orchestrator.db'));
    raw.exec('DROP TABLE signal_candidates');
    raw.exec('DROP TABLE signal_observations');
    raw.exec('DROP TABLE signal_runs');
    raw.exec('PRAGMA user_version = 11');
    raw.close();
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    assert.equal(store.signals.hasRun('нет'), false);
    assert.deepEqual(store.signals.listObservations(), []);
    const version = new DatabaseSync(path.join(dir, 'orchestrator.db'), { readOnly: true });
    assert.equal(Number(version.prepare('PRAGMA user_version').get().user_version), SCHEMA_VERSION);

    version.close();
  });
});
