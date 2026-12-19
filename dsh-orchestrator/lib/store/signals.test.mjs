// k5893: репозиторий авто-наблюдений и кандидатов сигналов на временном store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from './index.mjs';

const FROM = '2026-12-19T09:00:00.000Z';
const TO = '2026-12-19T10:00:00.000Z';

let dir;
let store;
let signals;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signals-store-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  signals = store.signals;
});

afterEach(() => {
  store?.close();
  store = null;
  signals = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const observation = (overrides = {}) => ({
  signal: 'rework', bucket: '2026-12-19T09', windowFrom: FROM, windowTo: TO,
  n: 6, value: 0.5, share: 0.5, trend: 'up', unit: 'ratio',
  evidence: [1, 2, 2], detail: { byRule: { 'commit-msg': 1 } }, repeatable: true,
  createdAt: FROM, ...overrides,
});

describe('signal_observations', () => {
  it('пишет наблюдение с evidence и разбирает JSON обратно', () => {
    const { row, created } = signals.addObservation(observation());
    assert.equal(created, true);
    assert.equal(row.signal, 'rework');
    assert.equal(row.value, 0.5);
    assert.equal(row.n, 6);
    assert.equal(row.trend, 'up');
    assert.equal(row.repeatable, true);
    assert.deepEqual(row.evidence, [1, 2], 'id уникальны');
    assert.deepEqual(row.detail, { byRule: { 'commit-msg': 1 } });
    assert.equal(row.windowFrom, FROM);
  });

  it('повтор (signal, bucket) идемпотентен: второго наблюдения нет и числа не перезаписаны', () => {
    const first = signals.addObservation(observation());
    const second = signals.addObservation(observation({ value: 0.9, n: 99 }));
    assert.equal(second.created, false);
    assert.equal(second.row.id, first.row.id);
    assert.equal(second.row.value, 0.5, 'история не переписывается');
    assert.equal(signals.listObservations().length, 1);
  });

  it('другой bucket и другой сигнал - отдельные строки; latestObservations - по сигналу', () => {
    signals.addObservation(observation());
    signals.addObservation(observation({ bucket: '2026-12-19T10', value: 0.7 }));
    signals.addObservation(observation({ signal: 'provider_error', unit: 'events', value: 3, n: 3 }));
    assert.equal(signals.listObservations().length, 3);
    assert.equal(signals.listObservations({ signal: 'rework' }).length, 2);
    const latest = signals.latestObservations();
    assert.deepEqual(latest.map((row) => [row.signal, row.value]).sort(), [['provider_error', 3], ['rework', 0.7]]);
  });

  it('null-значение допустимо (n>0, но метрика не вышла), мусор - нет', () => {
    assert.equal(signals.addObservation(observation({ value: null, share: null, trend: null })).row.value, null);
    for (const bad of [
      { signal: '' }, { bucket: '' }, { windowFrom: 'не дата' }, { n: -1 }, { n: 1.5 },
      { value: 'много' }, { trend: 'sideways' }, { unit: '' }, { evidence: [1, 'x'] }, { detail: [1] },
    ]) {
      assert.throws(() => signals.addObservation(observation(bad)), TypeError, JSON.stringify(bad));
    }
  });
});

describe('signal_candidates', () => {
  it('открытый кандидат один на сигнал; после закрытия открывается новый', () => {
    const saved = signals.addObservation(observation()).row;
    const first = signals.openCandidate({ signal: 'rework', observationId: saved.id, title: 'Возвраты', value: 0.5, n: 6, threshold: 0.2, evidence: [1], createdAt: FROM });
    assert.equal(first.created, true);
    assert.equal(first.row.status, 'open');
    const again = signals.openCandidate({ signal: 'rework', observationId: saved.id, title: 'Возвраты', value: 0.5, n: 6, threshold: 0.2 });
    assert.equal(again.created, false);
    assert.equal(again.row.id, first.row.id);
    assert.equal(signals.listCandidates().length, 1);

    const closed = signals.setCandidateStatus(first.row.id, 'closed');
    assert.equal(closed.status, 'closed');
    assert.equal(signals.listCandidates().length, 0);
    assert.equal(signals.listCandidates({ status: 'closed' }).length, 1);
    assert.equal(signals.listCandidates({ status: null }).length, 1);
    const next = signals.openCandidate({ signal: 'rework', observationId: saved.id, title: 'Возвраты', value: 0.6, n: 7, threshold: 0.2 });
    assert.equal(next.created, true);
    assert.notEqual(next.row.id, first.row.id);
  });

  it('неверные аргументы кандидата и статуса - TypeError', () => {
    const saved = signals.addObservation(observation()).row;
    assert.throws(() => signals.openCandidate({ signal: 'rework' }), /observationId/);
    assert.throws(() => signals.openCandidate({ signal: '', observationId: saved.id, title: 'x', n: 1 }), /signal/);
    assert.throws(() => signals.openCandidate({ signal: 'rework', observationId: saved.id, title: '', n: 1 }), /title/);
    assert.throws(() => signals.openCandidate({ signal: 'rework', observationId: saved.id, title: 'x', n: -1 }), /n:/);
    assert.throws(() => signals.listCandidates({ status: 'done' }), /status/);
    assert.throws(() => signals.setCandidateStatus(1, 'done'), /status/);
  });
});

describe('signal_runs', () => {
  it('отметка прохода по bucket идемпотентна', () => {
    assert.equal(signals.hasRun('2026-12-19T09'), false);
    assert.equal(signals.markRun('2026-12-19T09', FROM), true);
    assert.equal(signals.markRun('2026-12-19T09', TO), false);
    assert.equal(signals.hasRun('2026-12-19T09'), true);
    assert.equal(signals.hasRun('2026-12-19T10'), false);
  });
});
