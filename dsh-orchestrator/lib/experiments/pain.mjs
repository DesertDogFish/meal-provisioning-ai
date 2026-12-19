// k4739: боль метрики для ранжирования рычагов (§15.1): pain = value × weight × (1 + uncertainty).
//
// Веса - experiments.painWeights из настроек (O.6), значения - из queries.mjs.
// Неопределённость - относительная полуширина доверительного интервала: метрика с широким CI
// при том же значении болит сильнее, потому что решение по ней менее надёжно.
// Метрика без данных (value = null) в ранжирование не попадает: это set-aside, а не ноль.

/** Дефолты весов - ровно реестр O.6; настройка может переопределить любой ключ. */
export const DEFAULT_PAIN_WEIGHTS = Object.freeze({
  integrate_refusal_rate: 1.0,
  rework_rate: 1.0,
  guard_hits: 1.0,
  ci_red: 0.8,
  agent_churn: 0.8,
  start_lag: 0.6,
  queue_time: 0.6,
  provider_errors: 0.5,
  board_rollback_rate: 0.5,
  test_run_failure_rate: 0.5,
});

/**
 * Веса из settings: принимает репозиторий настроек (get) или готовый объект.
 * Неизвестные ключи сохраняются - реестр метрик расширяется без правки этого модуля.
 */
export function painWeights(settings = null) {
  let stored = null;
  if (settings && typeof settings.get === 'function') stored = settings.get('experiments.painWeights', null);
  else if (settings && typeof settings === 'object') stored = settings['experiments.painWeights'] ?? settings;
  const overrides = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  return { ...DEFAULT_PAIN_WEIGHTS, ...overrides };
}

/** Вес метрики: точное имя (`guard_hits[rule]`), затем базовое до скобки, иначе 1. */
export function weightFor(metric, weights = DEFAULT_PAIN_WEIGHTS) {
  if (Object.hasOwn(weights, metric)) return Number(weights[metric]);
  const base = String(metric).split('[')[0];
  if (Object.hasOwn(weights, base)) return Number(weights[base]);
  return 1;
}

/** Относительная полуширина CI: 0 у точечной оценки, 1 когда CI вдвое шире значения. */
export function uncertaintyOf({ value, ci } = {}) {
  if (!Number.isFinite(value) || !Array.isArray(ci) || !Number.isFinite(ci[0]) || !Number.isFinite(ci[1])) return 1;
  const width = Math.max(0, ci[1] - ci[0]);
  return width / (2 * Math.max(Math.abs(value), Number.EPSILON));
}

/** Боль одной метрики; null - данных нет (в ранжирование не идёт). */
export function painOf(metricResult, weight = 1) {
  const value = metricResult?.value;
  if (!Number.isFinite(value)) return null;
  const w = Number(weight);
  if (!Number.isFinite(w) || w < 0) throw new RangeError('pain.weight: неотрицательное число обязательно');
  return value * w * (1 + uncertaintyOf(metricResult));
}

/**
 * Ранжирование метрик по боли: на вход объект { metricName: metricResult }.
 * Возвращает [{ metric, pain, value, n, ci, weight }] от большей боли к меньшей.
 */
export function rankPain(metrics = {}, { weights = DEFAULT_PAIN_WEIGHTS } = {}) {
  const ranked = [];
  for (const [metric, result] of Object.entries(metrics)) {
    const weight = weightFor(metric, weights);
    const pain = painOf(result, weight);
    if (pain === null) continue;
    ranked.push({ metric, pain, weight, value: result.value, n: result.n ?? 0, ci: result.ci ?? [null, null] });
  }
  return ranked.sort((a, b) => b.pain - a.pain || a.metric.localeCompare(b.metric));
}
