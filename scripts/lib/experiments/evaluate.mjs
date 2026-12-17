// k4739: решение по A/B-эксперименту (§15.4) - кластерный bootstrap по карточкам,
// 95% CI эффекта и ровно четыре исхода: adopt | revert | extend | set-aside.
//
// Правило пре-регистрируется в experiments.decision_rule_json ДО старта и не меняется:
//   { metric, direction: 'up'|'down', thresholdPct, nStopCards, nStopEvents, armValues, owner }
// effect ориентирован на пользу: direction='down' (меньше - лучше) инвертирует разницу,
// поэтому положительный effect всегда значит «рука B лучше».
//
// Порядок решения (важен и зафиксирован тестами):
//   1) нет данных одной из рук -> set-aside;
//   2) n_stop не достигнут (15 карточек ИЛИ 50 событий на руку) -> extend (без подглядывания);
//   3) P(эффект>0) < killCriterion -> revert (ранняя остановка бесполезного прогона);
//   4) CI не пересекает 0 в нужную сторону и порог достигнут -> adopt;
//   5) CI не пересекает 0 в обратную сторону -> revert;
//   6) иначе (CI пересекает 0 или порог не достигнут) -> extend.
import { clusterValues, mulberry32, percentile } from '../metrics/queries.mjs';

export const DECISIONS = Object.freeze(['adopt', 'revert', 'extend', 'set_aside']);
export const DEFAULT_N_STOP_CARDS = 15;
export const DEFAULT_N_STOP_EVENTS = 50;
export const DEFAULT_KILL_CRITERION = 0.4;
export const DEFAULT_EFFECT_REPS = 1000;
export const DEFAULT_CONFIDENCE = 0.95;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

function resampleMean(values, rng) {
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[Math.floor(rng() * values.length)];
  return sum / values.length;
}

/**
 * CI эффекта B-A (ориентированного по direction) кластерным bootstrap по карточкам.
 * armA/armB - выборки [{cardId, value}] или числа; кластер - карточка.
 */
export function effectBootstrap(armA = [], armB = [], {
  direction = 'up', reps = DEFAULT_EFFECT_REPS, seed = 1, confidence = DEFAULT_CONFIDENCE,
} = {}) {
  if (direction !== 'up' && direction !== 'down') throw new RangeError('evaluate.direction: up или down');
  if (!Number.isInteger(reps) || reps <= 0) throw new RangeError('evaluate.reps: положительное целое обязательно');
  if (!(confidence > 0 && confidence < 1)) throw new RangeError('evaluate.confidence: между 0 и 1');
  const a = clusterValues(armA);
  const b = clusterValues(armB);
  if (!a.length || !b.length) {
    return {
      effect: null, ci: [null, null], pPositive: null, relativePct: null,
      meanA: a.length ? mean(a) : null, meanB: b.length ? mean(b) : null, nA: a.length, nB: b.length,
    };
  }
  const meanA = mean(a);
  const meanB = mean(b);
  const orient = (difference) => (direction === 'down' ? -difference : difference);
  const effect = orient(meanB - meanA);
  const rng = mulberry32(seed);
  const distribution = [];
  for (let rep = 0; rep < reps; rep += 1) {
    distribution.push(orient(resampleMean(b, rng) - resampleMean(a, rng)));
  }
  distribution.sort((x, y) => x - y);
  const alpha = (1 - confidence) / 2;
  return {
    effect,
    ci: [percentile(distribution, alpha), percentile(distribution, 1 - alpha)],
    pPositive: distribution.filter((value) => value > 0).length / reps,
    relativePct: meanA === 0 ? null : (effect / Math.abs(meanA)) * 100,
    meanA,
    meanB,
    nA: a.length,
    nB: b.length,
  };
}

/**
 * Полное решение по эксперименту. armA/armB - выборки по рукам; nEventsA/nEventsB -
 * число событий (по умолчанию длина выборки), для n_stop по событиям.
 */
export function evaluateExperiment({
  experiment = {}, armA = [], armB = [], nEventsA, nEventsB,
  killCriterion = DEFAULT_KILL_CRITERION, ...bootstrap
} = {}) {
  if (!(killCriterion >= 0 && killCriterion <= 1)) throw new RangeError('evaluate.killCriterion: 0..1');
  const direction = experiment.direction ?? 'up';
  const thresholdPct = Number(experiment.thresholdPct ?? experiment.threshold_pct ?? 0);
  if (!Number.isFinite(thresholdPct) || thresholdPct < 0) throw new RangeError('evaluate.thresholdPct: неотрицательное число');
  const nStopCards = experiment.nStopCards ?? experiment.n_stop_cards ?? DEFAULT_N_STOP_CARDS;
  const nStopEvents = experiment.nStopEvents ?? experiment.n_stop_events ?? DEFAULT_N_STOP_EVENTS;
  const eventsA = nEventsA ?? armA.length;
  const eventsB = nEventsB ?? armB.length;
  const stats = effectBootstrap(armA, armB, { direction, ...bootstrap });
  const base = {
    experimentId: experiment.id ?? null,
    metric: experiment.metric ?? null,
    direction,
    thresholdPct,
    nStopCards,
    nStopEvents,
    killCriterion,
    eventsA,
    eventsB,
    ...stats,
  };
  if (stats.effect === null) return { ...base, decision: 'set_aside', reason: 'нет данных одной из рук' };
  if (Math.min(stats.nA, stats.nB) < nStopCards && Math.min(eventsA, eventsB) < nStopEvents) {
    return { ...base, decision: 'extend', reason: 'n_stop не достигнут' };
  }
  if (stats.pPositive < killCriterion) {
    return { ...base, decision: 'revert', reason: 'kill-критерий: P(эффект>0) ' + stats.pPositive.toFixed(3) + ' < ' + killCriterion };
  }
  if (stats.ci[0] > 0) {
    const meetsThreshold = stats.relativePct === null || stats.relativePct >= thresholdPct;
    if (meetsThreshold) return { ...base, decision: 'adopt', reason: 'CI не пересекает 0 в нужную сторону, порог достигнут' };
    return { ...base, decision: 'extend', reason: 'CI положительный, но эффект ниже порога' };
  }
  if (stats.ci[1] < 0) return { ...base, decision: 'revert', reason: 'CI не пересекает 0 в обратную сторону' };
  return { ...base, decision: 'extend', reason: 'CI пересекает 0' };
}

const STATUS_BY_DECISION = Object.freeze({
  adopt: 'adopted',
  revert: 'reverted',
  extend: 'extended',
  set_aside: 'set_aside',
});

/**
 * Перенос решения в запись эксперимента: статус и результат.
 * adopt -> принятый флаг (глобальная настройка становится B), revert -> флаг остаётся A.
 */
export function applyDecision(experiment, evaluation) {
  const decision = typeof evaluation === 'string' ? evaluation : evaluation?.decision;
  const status = STATUS_BY_DECISION[decision];
  if (!status) throw new RangeError('evaluate.applyDecision: решение одно из ' + DECISIONS.join('|'));
  const evidence = typeof evaluation === 'object' && evaluation !== null
    ? { effect: evaluation.effect ?? null, ci: evaluation.ci ?? null, pPositive: evaluation.pPositive ?? null }
    : {};
  return {
    ...experiment,
    status,
    result: { ...(experiment.result ?? {}), decision, ...evidence },
  };
}
