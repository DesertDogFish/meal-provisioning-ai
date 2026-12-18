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
import { JOURNAL_FILE, appendResult, readJournal } from './journal.mjs';

export const DECISIONS = Object.freeze(['adopt', 'revert', 'extend', 'set_aside']);
export const DEFAULT_N_STOP_CARDS = 15;
export const DEFAULT_N_STOP_EVENTS = 50;
export const DEFAULT_KILL_CRITERION = 0.4;
export const DEFAULT_EFFECT_REPS = 1000;
export const DEFAULT_CONFIDENCE = 0.95;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Процент от базы: та же шкала, что relativePct (ориентированный эффект B-A). */
const percentOf = (value, base) => (value === null || base === null || base === 0 ? null : (value / Math.abs(base)) * 100);

/** Пара [low, high] из конечных чисел или null: журнал не принимает дырки в паре. */
const finitePair = (pair) => (Array.isArray(pair) && pair.length === 2 && pair.every((value) => Number.isFinite(value))
  ? [pair[0], pair[1]]
  : null);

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
    // Поля для журнала решений (journal.appendResult): решение несёт всё, что нужно строке.
    id: experiment.id ?? null,
    ruleId: experiment.ruleId ?? experiment.leverId ?? experiment.flagKey ?? null,
    experimentId: experiment.id ?? null,
    metric: experiment.metric ?? null,
    direction,
    thresholdPct,
    nStopCards,
    nStopEvents,
    killCriterion,
    eventsA,
    eventsB,
    effectPct: stats.relativePct,
    ciPct: stats.ci.map((value) => percentOf(value, stats.meanA)),
    nCards: stats.nA + stats.nB,
    nEvents: eventsA + eventsB,
    startedAt: experiment.startedAt ?? null,
    stoppedAt: experiment.stoppedAt ?? null,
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
 * Строка журнала по решению или null, если писать нечего: extend без stoppedAt значит
 * «эксперимент продолжается», а журнал хранит одно решение на id - такая строка заняла бы
 * id будущему терминальному решению (appendResult откажет на дубликате навсегда).
 */
function toJournalRecord(experiment = {}, evaluation = {}, at) {
  const ev = typeof evaluation === 'object' && evaluation !== null ? evaluation : {};
  const decision = typeof evaluation === 'string' ? evaluation : ev.decision;
  const stoppedAt = ev.stoppedAt ?? experiment.stoppedAt ?? (decision === 'extend' ? null : at);
  if (decision === 'extend' && stoppedAt === null) return null;
  const effectPct = Number.isFinite(ev.effectPct) ? ev.effectPct : (Number.isFinite(ev.relativePct) ? ev.relativePct : null);
  return {
    id: ev.id ?? experiment.id,
    ruleId: ev.ruleId ?? experiment.ruleId ?? experiment.leverId ?? experiment.flagKey,
    decision,
    effectPct,
    ci: finitePair(ev.ciPct ?? ev.ci),
    nCards: Number.isInteger(ev.nCards) ? ev.nCards : (ev.nA ?? 0) + (ev.nB ?? 0),
    nEvents: Number.isInteger(ev.nEvents) ? ev.nEvents : (ev.eventsA ?? 0) + (ev.eventsB ?? 0),
    startedAt: ev.startedAt ?? experiment.startedAt,
    stoppedAt,
    reason: ev.reason ?? experiment.decisionReason ?? '',
  };
}

/** Уже записано под этим id: повтор решения идемпотентен, а не ошибка. */
function alreadyJournaled(id, file) {
  try {
    return readJournal({ file }).records.some((record) => record.id === id);
  } catch {
    return false;
  }
}

/** Запись в журнал: повтор id - idempotent, прочий отказ - warning; решение возвращается всегда. */
function journalDecision(experiment, evaluation, { file, at }) {
  const record = toJournalRecord(experiment, evaluation, at);
  if (!record) {
    return { status: 'skipped', id: experiment?.id ?? null, reason: 'extend без stoppedAt: эксперимент продолжается' };
  }
  try {
    appendResult(record, { file });
    return { status: 'written', id: record.id };
  } catch (error) {
    if (alreadyJournaled(record.id, file)) return { status: 'already', id: record.id };
    return {
      status: 'failed',
      id: record.id,
      warning: 'журнал не записан: ' + error.message + ' - решение ' + record.decision + ' сохранено',
    };
  }
}

/**
 * Перенос решения в запись эксперимента: статус, результат и строка журнала.
 * adopt -> принятый флаг (глобальная настройка становится B), revert -> флаг остаётся A.
 * Ошибка журнала не отменяет решение: возвращается warning, статус и result на месте.
 */
export function applyDecision(experiment, evaluation, { file = JOURNAL_FILE, at = new Date().toISOString() } = {}) {
  const decision = typeof evaluation === 'string' ? evaluation : evaluation?.decision;
  const status = STATUS_BY_DECISION[decision];
  if (!status) throw new RangeError('evaluate.applyDecision: решение одно из ' + DECISIONS.join('|'));
  const evidence = typeof evaluation === 'object' && evaluation !== null
    ? { effect: evaluation.effect ?? null, ci: evaluation.ci ?? null, pPositive: evaluation.pPositive ?? null }
    : {};
  const journal = journalDecision(experiment, evaluation, { file, at });
  return {
    ...experiment,
    status,
    result: { ...(experiment.result ?? {}), decision, ...evidence },
    journal,
    ...(journal.warning ? { warning: journal.warning } : {}),
  };
}
