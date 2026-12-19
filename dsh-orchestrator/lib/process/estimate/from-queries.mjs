// k4883: прогноз из БД оркестратора (metrics/queries.mjs) вместо только журнала
// tasks/metrics-raw.jsonl. Старый путь (k4595) остаётся: agent-timer берёт этот,
// только когда БД доступна и замеров в группе хватает (n >= MIN_TRUST).
//
// Данные - store.measurements (закрытые замеры: C, модель, этапы) и store.cards (тип
// карточки). Факт замера - stage-работа без blocked, как в k4595: этапы - работа,
// blocked - ожидание. Замер, у которого больше половины этапов - разгон
// (bootstrap/other), в выборку не входит: это подъём окружения, а не работа среза.
//
// Единица калибровки - минуты на единицу C (unit = работа / C): так уровни
// «C×модель» (свой k), «C» и «глобальный» сравнимы между собой, а прогноз - C * k.
// Доверие деградирует от узкого уровня к широкому; уровень с n < MIN_TRUST не берётся.
// median/percentile - из metrics/queries.mjs: одна точка правды для статистики метрик,
// вторая реализация медианы в проекте не заводится.
import { median, percentile } from '../metrics/queries.mjs';
import { isEmptyMeasure } from '../../guard/lib/measure-empty.mjs';

/** Минимум замеров, чтобы уровню доверять: тот же порог проверяет agent-timer. */
export const MIN_TRUST = 5;
/** Предел чтения замеров: журнал в БД ротируется, больше не живёт. */
const SAMPLE_LIMIT = 10000;
/** Доля разгона, после которой замер не считается работой. */
export const WARMUP_SHARE = 0.5;
/** Этапы разгона: подъём окружения и «прочее» - не работа среза. */
const WARMUP_STAGES = Object.freeze(['bootstrap', 'other']);
/** Уровни доверия от узкого к широкому. */
export const TRUST = Object.freeze({ group: 'C×модель', level: 'C', global: 'глобальный' });
/** Пустой прогноз: данных нет - это честный null, а не выдуманный ноль. */
export const EMPTY = Object.freeze({ medianMin: null, p90Min: null, n: 0, level: null });

const round1 = (n) => Math.round(n * 10) / 10;

/** C: целое 1..5 или null - мусор не превращается в сложность. */
function complexityOf(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/**
 * stage-работа замера в минутах или null, если замер не про работу:
 * нет этапов, только blocked, либо разгон больше половины этапов.
 */
export function sampleOf(measurement) {
  const stages = Array.isArray(measurement?.stages) ? measurement.stages : [];
  let totalSec = 0;
  let workSec = 0;
  let warmupSec = 0;
  for (const stage of stages) {
    const sec = Number(stage?.sec);
    if (!Number.isFinite(sec) || sec <= 0) continue;
    totalSec += sec;
    if (stage.name === 'blocked') continue;
    workSec += sec;
    if (WARMUP_STAGES.includes(stage.name)) warmupSec += sec;
  }
  if (!totalSec || !workSec) return null;
  if (warmupSec / totalSec > WARMUP_SHARE) return null;
  return round1(workSec / 60);
}

/** Прогноз по пулу unit'ов: медиана и p90 в минутах для запрошенной C. */
function statsOf(units, complexity) {
  const sorted = [...units].sort((a, b) => a - b);
  const k = median(sorted);
  const p90 = percentile(sorted, 0.9);
  return {
    medianMin: k === null ? null : round1(complexity * k),
    p90Min: p90 === null ? null : round1(complexity * p90),
    n: units.length,
  };
}

/**
 * Прогноз минут для C по замерам из хранилища:
 * C×модель → C → глобальный, первый уровень с n >= MIN_TRUST побеждает.
 * type (необязательный) сужает выборку типом карточки.
 * k4982: пустые замеры (<1 мин без содержательной работы) в выборку не входят,
 * их число возвращается полем excludedEmpty (только когда оно не ноль).
 */
export function estimateFor({ store, complexity, model = '', type = '' } = {}) {
  const level = complexityOf(complexity);
  if (level === null) return { ...EMPTY };
  if (!store || typeof store.measurements?.list !== 'function') {
    throw new TypeError('estimate.store: хранилище с measurements.list обязательно');
  }
  const cardTypes = type ? new Map((store.cards?.list?.() ?? []).map((card) => [card.id, card.type])) : null;
  const samples = [];
  let excludedEmpty = 0;
  for (const measurement of store.measurements.list({ open: false, limit: SAMPLE_LIMIT })) {
    if (isEmptyMeasure(measurement)) {
      excludedEmpty += 1;
      continue;
    }
    const c = complexityOf(measurement.complexity);
    const workMin = sampleOf(measurement);
    if (c === null || workMin === null) continue;
    if (cardTypes && cardTypes.get(measurement.cardId) !== type) continue;
    samples.push({ complexity: c, model: measurement.model || '', unit: workMin / c });
  }
  const modelName = String(model || '').trim();
  const pools = [
    { level: TRUST.group, units: samples.filter((s) => s.complexity === level && modelName && s.model === modelName).map((s) => s.unit) },
    { level: TRUST.level, units: samples.filter((s) => s.complexity === level).map((s) => s.unit) },
    { level: TRUST.global, units: samples.map((s) => s.unit) },
  ];
  const withExcluded = (result) => (excludedEmpty ? { ...result, excludedEmpty } : result);
  let untrusted = null;
  for (const pool of pools) {
    if (!pool.units.length) continue;
    const result = { ...statsOf(pool.units, level), level: pool.level };
    if (result.n >= MIN_TRUST) return withExcluded(result);
    untrusted = result;
  }
  return withExcluded(untrusted ?? { ...EMPTY });
}
