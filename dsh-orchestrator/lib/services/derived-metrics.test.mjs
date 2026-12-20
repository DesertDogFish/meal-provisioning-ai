// k5912: тесты производных метрик §14.2 на синтетике store с известными числами.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { derivedMetrics } from './derived-metrics.mjs';

const FROM = '2026-01-01T00:00:00.000Z';
const TO = '2026-01-11T00:00:00.000Z';

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const [id, title, position] of [
    ['todo', 'Todo', 1], ['in_progress', 'In Progress', 2], ['review', 'Review', 3],
    ['testing', 'Testing', 4], ['pre_release', 'Pre-release', 5], ['done', 'Done', 6], ['archive', 'Archive', 7],
  ]) store.columns.save({ id, title, position });
});

afterEach(() => {
  store?.close();
  store = null;
});

const append = (kind, ts, cardId, payload, extra = {}) => store.events.append({
  kind, ts, cardId, actor: 'system', payload, ...extra,
});

const moveTo = (cardId, ts, from, to) => {
  append('column_leave', ts, cardId, { from, to, reason: null });
  append('column_enter', ts, cardId, { from, to, reason: null });
};

const measurement = (cardId, agent, startTs, finishTs, { stages = [], tokensIn = null, tokensOut = null } = {}) => {
  const row = store.measurements.add({ cardId, agent, model: 'pool/model', startTs, finishTs, stages, tokensIn, tokensOut });
  return row;
};

/** Синтетический store с известными числами для всех 16 метрик §14.2 (+ autoCollectedShare k5970). */
function seedKnown() {
  store.cards.create({ id: 'k1', columnId: 'done', title: 'Первая', status: 'done', createdAt: '2026-01-01T08:00:00.000Z', doneAt: '2026-01-01T11:00:00.000Z' });
  store.cards.create({ id: 'k2', columnId: 'done', title: 'Вторая', status: 'done', createdAt: '2026-01-01T10:00:00.000Z', doneAt: '2026-01-01T12:00:00.000Z' });
  store.cards.create({ id: 'k3', columnId: 'done', title: 'Третья', status: 'done', createdAt: '2026-01-02T00:00:00.000Z', doneAt: '2026-01-02T05:00:00.000Z' });
  store.cards.create({ id: 'k4', columnId: 'in_progress', title: 'В работе', status: 'running', createdAt: '2026-01-09T20:00:00.000Z' });
  store.cards.create({ id: 'k5', columnId: 'todo', title: 'В очереди', status: 'waiting', createdAt: '2026-01-10T12:00:00.000Z' });

  // in_progress→done: k1 09:00→11:00 (120 мин), k2 11:00→12:00 (60), k3 01:00→05:00 (240).
  append('column_enter', '2026-01-01T09:00:00.000Z', 'k1', { from: 'todo', to: 'in_progress', reason: null });
  append('column_enter', '2026-01-01T11:00:00.000Z', 'k2', { from: 'todo', to: 'in_progress', reason: null });
  append('column_enter', '2026-01-02T01:00:00.000Z', 'k3', { from: 'todo', to: 'in_progress', reason: null });
  append('column_enter', '2026-01-10T00:00:00.000Z', 'k4', { from: 'todo', to: 'in_progress', reason: null });

  // Замеры: k1 implement 10м + tests 5м + blocked 20м (активно 15), k2 implement 30м.
  measurement('k1', 'coder-1', '2026-01-01T09:00:00.000Z', '2026-01-01T11:00:00.000Z', {
    stages: [{ name: 'implement', sec: 600 }, { name: 'tests', sec: 300 }, { name: 'blocked', sec: 1200 }],
    tokensIn: 100, tokensOut: 50,
  });
  measurement('k1', 'review-1', '2026-01-01T10:00:00.000Z', '2026-01-01T10:30:00.000Z', { tokensIn: 200, tokensOut: 100 });
  measurement('k2', 'coder-1', '2026-01-01T11:00:00.000Z', '2026-01-01T12:00:00.000Z', {
    stages: [{ name: 'implement', sec: 1800 }], tokensIn: 100, tokensOut: 0,
  });
  measurement('k3', 'coder-1', '2026-01-02T01:00:00.000Z', '2026-01-02T05:00:00.000Z');

  // Очереди: k1 review 10 + testing 10 + pre_release 10; k2 review 10 + testing 20.
  moveTo('k1', '2026-01-01T09:10:00.000Z', 'in_progress', 'review');
  moveTo('k1', '2026-01-01T09:20:00.000Z', 'review', 'testing');
  moveTo('k1', '2026-01-01T09:30:00.000Z', 'testing', 'pre_release');
  moveTo('k1', '2026-01-01T09:40:00.000Z', 'pre_release', 'done');
  moveTo('k2', '2026-01-01T11:10:00.000Z', 'in_progress', 'review');
  moveTo('k2', '2026-01-01T11:20:00.000Z', 'review', 'testing');
  moveTo('k2', '2026-01-01T11:40:00.000Z', 'testing', 'done');

  // Сдача/возврат: ready_for_accept у k1 и k2, test_verdict fail у k1 → rework 1/2.
  append('ready_for_accept', '2026-01-01T09:10:00.000Z', 'k1', { commitRef: 'c1', numbers: {}, artifacts: [] });
  append('ready_for_accept', '2026-01-01T11:10:00.000Z', 'k2', { commitRef: 'c2', numbers: {}, artifacts: [] });
  append('test_verdict', '2026-01-01T09:35:00.000Z', 'k1', { verdict: 'fail', commitRef: 'c1' });

  // Ревью: k1 reject 4 замечания (09:10→09:30 = 20 мин), k2 approve 2 замечания (11:10→11:20 = 10 мин).
  append('review_verdict', '2026-01-01T09:30:00.000Z', 'k1', { verdict: 'reject', commitRef: 'c1', remarksCount: 4 });
  append('review_verdict', '2026-01-01T11:20:00.000Z', 'k2', { verdict: 'approve', commitRef: 'c2', remarksCount: 2 });
  store.journals.iterations.add({ card: 'k1', date: '2026-01-01', tCode: '20', tReview: '5', rounds: '1', gates: '2', flakes: '0', files: '3', tree: '—', outcome: 'PASS', note: '[объём: 400 строк]', source: 'measured' });
  store.journals.iterations.add({ card: 'k2', date: '2026-01-01', tCode: '15', tReview: '5', rounds: '1', gates: '2', flakes: '0', files: '2', tree: '—', outcome: 'PASS', note: '[объём: 200 строк]', source: 'measured' });

  // Передачи агента: k1 coder-1 → coder-2 → coder-3 (2 смены), k2 spawn coder-1 (0), k3 spawn coder-1 (0).
  append('spawn_assigned', '2026-01-01T09:00:00.000Z', 'k1', { agent: 'coder-1', model: 'pool/model', role: 'coder', worktree: 'wt-1', slot: 'a' });
  append('agent_handover', '2026-01-01T09:05:00.000Z', 'k1', { fromAgent: 'coder-1', toAgent: 'coder-2', worktree: 'wt-1' }, { agent: 'coder-2' });
  append('card_updated', '2026-01-01T09:06:00.000Z', 'k1', { changes: { currentAgent: 'coder-3' } });
  append('spawn_assigned', '2026-01-01T11:00:00.000Z', 'k2', { agent: 'coder-1', model: 'pool/model', role: 'coder', worktree: 'wt-2', slot: 'b' });
  append('spawn_assigned', '2026-01-02T01:00:00.000Z', 'k3', { agent: 'coder-1', model: 'pool/model', role: 'coder', worktree: 'wt-1', slot: 'a' });

  // Escaped defects: board_rollback после Done у k1 (1 из 3 Done-карточек).
  append('board_rollback', '2026-01-01T12:00:00.000Z', 'k1', { source: 'tick', detail: 'откат' });

  // CI/пуши: push a1 → ci_red → ci_green (120 мин), push a2 без красного. CFR 1/2, MTTR 120.
  append('push', '2026-01-03T10:00:00.000Z', null, { branch: 'dev', sha: 'a1' });
  append('ci_red', '2026-01-03T10:30:00.000Z', null, { branch: 'dev', sha: 'a1' });
  append('ci_green', '2026-01-03T12:30:00.000Z', null, { branch: 'dev', sha: 'a1', mttrSec: 7200 });
  append('push', '2026-01-04T10:00:00.000Z', null, { branch: 'dev', sha: 'a2' });

  // test_run: k1 red→green (1 цикл), k2 green, k3 red без зелёного → 2 красных, 1 цикл = 0.5.
  append('test_run', '2026-01-01T09:05:00.000Z', 'k1', { passed: 10, failed: 2, durationSec: 30 });
  append('test_run', '2026-01-01T09:15:00.000Z', 'k1', { passed: 12, failed: 0, durationSec: 30 });
  append('test_run', '2026-01-01T11:05:00.000Z', 'k2', { passed: 5, failed: 0, durationSec: 20 });
  append('test_run', '2026-01-02T02:00:00.000Z', 'k3', { passed: 3, failed: 1, durationSec: 10 });

  // Churn: k1 2 события (fail+respawn), k2 1 (ttl), k3/k4 и system (события без карточки) без churn → 30/5 = 6.
  append('agent_fail', '2026-01-01T10:00:00.000Z', 'k1', { reason: 'crash', agent: 'coder-1' });
  append('agent_respawn', '2026-01-01T10:05:00.000Z', 'k1', { oldAgent: 'coder-1', newAgent: 'coder-2', worktree: 'wt-1' });
  append('agent_ttl', '2026-01-01T11:30:00.000Z', 'k2', { agent: 'coder-2', ageMin: 60, reason: 'ttl' });

  // Нижняя граница окна: событие вне окна не считается.
  append('tick', '2025-12-31T23:59:00.000Z', null, {});
}

describe('derivedMetrics §14.2', () => {
  it('считает все 16 метрик на синтетике с известными числами (окно 10 дней)', () => {
    seedKnown();
    const result = derivedMetrics(store, { from: FROM, to: TO });
    assert.deepEqual(result.window, { from: FROM, to: TO });
    const m = result.metrics;
    assert.equal(Object.keys(m).length, 16);

    // 1. Flow efficiency: (15 + 30) / (120 + 60) = 25%.
    assert.equal(m.flowEfficiency.status, 'ok');
    assert.equal(m.flowEfficiency.value, 25);
    assert.equal(m.flowEfficiency.unit, '%');
    assert.equal(m.flowEfficiency.n, 2);

    // 16. k5970: автосбор - 3 из 4 замеров имеют usage из session-событий (k1 coder/review, k2 coder).
    assert.equal(m.autoCollectedShare.status, 'ok');
    assert.equal(m.autoCollectedShare.value, 0.75);
    assert.equal(m.autoCollectedShare.n, 4);
    assert.equal(m.autoCollectedShare.detail.withTokens, 3);
    assert.equal(m.autoCollectedShare.detail.stagesAgent, 4);

    // 2. Lead time: created→done [180, 120, 300]; p50 180, p85 264, p95 288.
    assert.equal(m.leadTime.status, 'ok');
    assert.deepEqual(m.leadTime.detail, { p50: 180, p85: 264, p95: 288 });
    assert.equal(m.leadTime.value, 180);
    assert.equal(m.leadTime.n, 3);

    // 3. Cycle stability: [120, 60, 240]; p25 90, p75 180, IQR 90, CV 0.53.
    assert.equal(m.cycleTimeStability.status, 'ok');
    assert.equal(m.cycleTimeStability.value, 0.53);
    assert.equal(m.cycleTimeStability.detail.iqrMin, 90);
    assert.equal(m.cycleTimeStability.detail.p50, 120);
    assert.equal(m.cycleTimeStability.n, 3);

    // 4. WIP-aging: k4 in_progress 1440 мин, k5 todo 720 мин.
    assert.equal(m.wipAging.status, 'ok');
    assert.equal(m.wipAging.value, 1440);
    assert.equal(m.wipAging.n, 2);
    assert.deepEqual(
      m.wipAging.detail.byColumn
        .map((row) => [row.column, row.count, row.top3[0].card, row.top3[0].ageMin])
        .sort((a, b) => a[0].localeCompare(b[0])),
      [['in_progress', 1, 'k4', 1440], ['todo', 1, 'k5', 720]],
    );

    // 5. Handoff count: 2 смены у k1, 0 у k2/k3; n = 3 карточки с назначением.
    assert.equal(m.handoffCount.status, 'ok');
    assert.equal(m.handoffCount.value, 2);
    assert.equal(m.handoffCount.n, 3);
    assert.equal(m.handoffCount.detail.mean, 0.67);

    // 6. Rework rate: k1 возврат / k1+k2 ready_for_accept = 0.5.
    assert.equal(m.reworkRate.status, 'ok');
    assert.equal(m.reworkRate.value, 0.5);
    assert.equal(m.reworkRate.n, 2);

    // 7. Escaped defects: 1 из 3 Done-карточек.
    assert.equal(m.escapedDefects.status, 'ok');
    assert.equal(m.escapedDefects.value, 1);
    assert.equal(m.escapedDefects.n, 3);
    assert.equal(m.escapedDefects.detail.rate, 0.333);

    // 8. Change failure rate: 1 из 2 пушей.
    assert.equal(m.changeFailureRate.status, 'ok');
    assert.equal(m.changeFailureRate.value, 0.5);
    assert.equal(m.changeFailureRate.n, 2);

    // 9. MTTR: 120 мин, n=1.
    assert.equal(m.mttr.status, 'ok');
    assert.equal(m.mttr.value, 120);
    assert.equal(m.mttr.n, 1);

    // 10. Throughput: 3 Done за 10 дней = 0.3/день, 2.1/неделю.
    assert.equal(m.throughput.status, 'ok');
    assert.equal(m.throughput.value, 0.3);
    assert.equal(m.throughput.detail.perWeek, 2.1);
    assert.equal(m.throughput.n, 3);

    // 11. Queue time per stage: review 20, testing 30, pre_release 10, всего 60, n=2.
    assert.equal(m.queueTimePerStage.status, 'ok');
    assert.equal(m.queueTimePerStage.value, 60);
    assert.equal(m.queueTimePerStage.n, 2);
    assert.deepEqual(
      Object.fromEntries(Object.entries(m.queueTimePerStage.detail.byColumn).map(([key, value]) => [key, value.totalMin])),
      { review: 20, testing: 30, pre_release: 10 },
    );

    // 12. Review depth: (4+2)/(400+200)×100 = 1.0; медиана до первого вердикта (20, 10) = 15.
    assert.equal(m.reviewDepth.status, 'ok');
    assert.equal(m.reviewDepth.value, 1);
    assert.equal(m.reviewDepth.n, 2);
    assert.equal(m.reviewDepth.detail.timeToFirstVerdictMin, 15);
    assert.equal(m.reviewDepth.detail.timeToFirstVerdictN, 2);

    // 13. Test signal quality: 1 fail→pass цикл на 2 красных = 0.5.
    assert.equal(m.testSignalQuality.status, 'ok');
    assert.equal(m.testSignalQuality.value, 0.5);
    assert.equal(m.testSignalQuality.n, 2);
    assert.deepEqual(m.testSignalQuality.detail, { testRuns: 4, redRuns: 2, greenRuns: 2, cycles: 1 });

    // 14. Agent churn: (20+10+0+0+0)/5 = 6 на 10 карточек; n=5 кластеров (k1..k4 + system).
    assert.equal(m.agentChurn.status, 'ok');
    assert.equal(m.agentChurn.value, 6);
    assert.equal(m.agentChurn.n, 5);

    // 15. Context growth: k1 450 (150→300), k2 100; медиана 275, рост 75.
    assert.equal(m.contextGrowth.status, 'ok');
    assert.equal(m.contextGrowth.value, 275);
    assert.equal(m.contextGrowth.n, 2);
    assert.equal(m.contextGrowth.detail.totalTokens, 550);
    assert.equal(m.contextGrowth.detail.medianGrowth, 75);
  });

  it('пустой store: каждая метрика честно no-data/not-applicable с причиной, кроме throughput=0', () => {
    const result = derivedMetrics(store, { from: FROM, to: TO });
    for (const [id, metric] of Object.entries(result.metrics)) {
      assert.ok(['ok', 'no-data', 'not-applicable'].includes(metric.status), id);
      if (metric.status !== 'ok') {
        assert.equal(metric.value, null, id);
        assert.ok(typeof metric.reason === 'string' && metric.reason.length > 0, id + ': причина обязательна');
      }
    }
    assert.equal(result.metrics.throughput.status, 'ok');
    assert.equal(result.metrics.throughput.value, 0);
    assert.equal(result.metrics.throughput.n, 0);
    assert.equal(result.metrics.contextGrowth.status, 'not-applicable');
    assert.match(result.metrics.contextGrowth.reason, /usage/);
    assert.equal(result.metrics.changeFailureRate.status, 'no-data');
    assert.match(result.metrics.changeFailureRate.reason, /push/);
    assert.equal(result.metrics.testSignalQuality.status, 'no-data');
  });

  it('окно по умолчанию - 30 дней; from/to и days валидируются', () => {
    const result = derivedMetrics(store, { now: '2026-02-01T00:00:00.000Z' });
    const span = Date.parse(result.window.to) - Date.parse(result.window.from);
    assert.equal(span, 30 * 86400000);
    assert.throws(() => derivedMetrics(store, { from: TO, to: FROM }), /позже/);
    assert.throws(() => derivedMetrics(store, { to: 'не дата' }), /ISO-8601/);
    assert.throws(() => derivedMetrics(store, { days: 0 }), /положительное/);
    assert.throws(() => derivedMetrics({}), /нужен открытый store/);
  });

  it('события вне окна не попадают в счёт', () => {
    seedKnown();
    const result = derivedMetrics(store, { from: '2025-12-01T00:00:00.000Z', to: '2025-12-02T00:00:00.000Z' });
    assert.equal(result.metrics.flowEfficiency.status, 'no-data');
    assert.equal(result.metrics.leadTime.status, 'no-data');
    assert.equal(result.metrics.reworkRate.status, 'no-data');
    assert.equal(result.metrics.throughput.value, 0);
  });
});
