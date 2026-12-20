// k5891: метрики итерации из измерений store, iteration_closed и недостоверные ручные строки.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore, renderMetricRow } from '../store/index.mjs';
import { closeIteration } from './iteration.mjs';
import {
  GATES_NOT_RUN_NOTE, MEASURED_VALUE_FIELDS, gatesRetroLine, gatesValue, measuredFieldValues, metricsForCard, stageTotals,
} from './iteration-metrics.mjs';

let dir;
let store;

const T0 = '2026-12-19T10:00:00.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iter-metrics-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'done', title: 'Done', position: 1 });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Срез', complexity: 2, estimateMin: 10 });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

describe('metricsForCard', () => {
  it('t-code/t-review/rounds/gates считаются из закрытых замеров store', () => {
    store.measurements.add({
      cardId: 'k1', agent: 'coder-1d', model: 'sub/model', startTs: T0, finishTs: at(10),
      estimateMin: 10, complexity: 2, rounds: 1, toolCalls: 7, tokensIn: 100, tokensOut: 20,
      stages: [
        { name: 'study', sec: 120 }, { name: 'implement', sec: 420 },
        { name: 'gates', sec: 60 }, { name: 'gates', sec: 60 },
      ],
      stagesSource: 'hooks',
    });
    store.measurements.add({
      cardId: 'k1', agent: 'review-1', model: 'sub/model', startTs: at(20), finishTs: at(25),
      stages: [], stagesSource: 'agent',
    });
    store.measurements.add({
      cardId: 'k1', agent: 'coder-open', model: 'sub/model', startTs: at(30),
    });

    const m = metricsForCard(store, 'k1');
    assert.equal(m.tCode, 10);
    assert.equal(m.tReview, 5);
    assert.equal(m.rounds, 1);
    assert.equal(m.gates, 2);
    assert.equal(m.totalMin, 10);
    assert.equal(m.estimateMin, 10);
    assert.equal(m.errorPct, 0);
    assert.equal(m.model, 'sub/model');
    assert.equal(m.stages.parts.includes('implement 7'), true);
    assert.equal(m.stages.parts.includes('study 2'), true);
    assert.ok(m.stages.parts.includes('gates 2'));
    assert.equal(m.stageEntries.length, 4);
  });

  it('нет замеров - null и «нет данных», а не выдуманные числа', () => {
    const m = metricsForCard(store, 'k1');
    assert.equal(m.tCode, null);
    assert.equal(m.tReview, null);
    assert.equal(m.rounds, null);
    assert.equal(m.gates, null);
    assert.deepEqual(MEASURED_VALUE_FIELDS.map((key) => measuredFieldValues(m)[key].startsWith('нет данных:')), [true, true, true, true]);
  });

  it('k6021: карточка без замера - гейтов не было: 0 и пометка в ретро', () => {
    const m = metricsForCard(store, 'k1');
    assert.deepEqual(gatesValue(m), { value: '0', source: 'no-measurement' });
    assert.equal(gatesRetroLine(gatesValue(m).source), '- Гейты: ' + GATES_NOT_RUN_NOTE + ' (gates 0)');
    assert.equal(measuredFieldValues(m).gates.startsWith('нет данных:'), true, 'сам замер по-прежнему null');
  });

  it('k6021: stage-записи gates без замера - их число, а не 0', () => {
    const m = metricsForCard(store, 'k1');
    assert.deepEqual(gatesValue(m, { rawGateStages: 2 }), { value: '2', source: 'raw-stages' });
  });

  it('k6021: карточка с замером без gates по-прежнему требует stage', () => {
    store.measurements.add({
      cardId: 'k1', agent: 'coder-1d', model: 'sub/model', startTs: T0, finishTs: at(10), estimateMin: 10, complexity: 2,
    });
    const m = metricsForCard(store, 'k1');
    assert.equal(m.gates, null);
    assert.deepEqual(gatesValue(m, { rawGateStages: 2 }), { value: 'нет данных: гейты не сняты замером', source: 'measurement' });
    assert.equal(gatesRetroLine(gatesValue(m).source), '');
  });

  it('k6021: замер с этапами gates - число из замера', () => {
    store.measurements.add({
      cardId: 'k1', agent: 'coder-1d', model: 'sub/model', startTs: T0, finishTs: at(10), estimateMin: 10, complexity: 2,
      stages: [{ name: 'implement', sec: 540 }, { name: 'gates', sec: 60 }], stagesSource: 'hooks',
    });
    assert.deepEqual(gatesValue(metricsForCard(store, 'k1')), { value: '1', source: 'measurement' });
  });

  it('stageTotals суммирует этапы и блокеры', () => {
    const totals = stageTotals([
      { name: 'implement', sec: 300 }, { name: 'blocked', sec: 300, reason: 'docker' },
    ]);
    assert.deepEqual(totals.parts, ['implement 5', 'blocked 5']);
    assert.equal(totals.total, 10);
    assert.deepEqual(totals.blocked, { total: 5, share: 50, byReason: [{ reason: 'docker', min: 5 }] });
  });
});

describe('iteration_closed event', () => {
  it('closeIteration пишет iteration_closed из замера (totalMin/estimateMin/errorPct)', () => {
    store.measurements.add({
      cardId: 'k1', agent: 'coder-1d', model: 'sub/model', startTs: T0, finishTs: at(12),
      estimateMin: 10, complexity: 2, rounds: 1, stages: [{ name: 'implement', sec: 720 }], stagesSource: 'hooks',
    });
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '', 'utf8');
    const paths = {
      metrics: 'tasks/metrics-log.md', retro: 'tasks/retro-log.md',
      cycle: 'tasks/improvement-cycle.md', raw: 'tasks/metrics-raw.jsonl',
      reviews: 'tasks/reviews.jsonl', archive: 'tasks/archive',
    };
    const result = closeIteration({
      store, root: dir, paths, card: 'k1', iteration: 7,
      metric: { row: { date: '2026-12-19', card: 'k1', tCode: '12', tReview: 'нет данных: нет замера ревьюера в store', rounds: '1', gates: '0', flakes: '0 из 0', files: '1', tree: '—', outcome: 'PASS', note: '', source: 'measured' } },
      retro: { iteration: '7', card: 'k1', lesson: 'урок\\n', ts: T0 },
      guard: () => ({ ok: true, output: '' }),
    });
    assert.equal(result.status, 'clean');
    const [event] = store.events.list({ kind: 'iteration_closed', limit: 1 });
    assert.ok(event);
    assert.equal(event.cardId, 'k1');
    assert.equal(event.payload.totalMin, 12);
    assert.equal(event.payload.estimateMin, 10);
    assert.equal(event.payload.errorPct, 20);
    assert.equal(event.payload.iteration, 7);
    const row = store.journals.iterations.list()[0];
    assert.equal(row.source, 'measured');
  });
});

describe('недостоверные ручные строки k5880..k5888', () => {
  it('миграция заменяет выдуманные числа на «нет данных», помечает source=unreliable и рендер', () => {
    store.journals.iterations.add({
      iteration: '12', card: 'k5880', date: '2026-12-19',
      tCode: '5', tReview: '2', rounds: '1', gates: '1', flakes: '0 из 1', files: '5', tree: '—', outcome: 'PASS', note: 'заметка',
    });
    store.close();
    const raw = new DatabaseSync(path.join(dir, 'orchestrator.db'));
    raw.exec('PRAGMA user_version = 10');
    raw.close();
    store = openStore({ file: path.join(dir, 'orchestrator.db') });
    const [row] = store.journals.iterations.list();
    assert.equal(row.source, 'unreliable');
    assert.match(row.tCode, /^нет данных: ручной ввод/);
    assert.match(row.tReview, /^нет данных: ручной ввод/);
    assert.match(row.rounds, /^нет данных: ручной ввод/);
    assert.match(row.gates, /^нет данных: ручной ввод/);
    assert.match(row.note, /\[недостоверно: ручной ввод/);
    const rendered = renderMetricRow(row);
    assert.match(rendered, /\[недостоверно: ручной ввод/);
    assert.doesNotMatch(rendered, /\| 5 \| 2 \| 1 \| 1 \|/);
  });
});
