// k5936: время карточки на доске - прогноз, прошедшее и остаток.
//
// Единственный источник чисел для доски: сервер считает на карточку forecastMin /
// elapsedMin / remainingMin / overrunMin / started / source и на колонку сумму
// прогноза или остатка (Triage/Todo - прогноз, идущие колонки - остаток, Done/Archive -
// без суммы). Клиент только рисует эти поля, своей арифметики не ведёт.
//
// Прогноз - P50 единого расчёта k5929 (predictFor по store-калибровке, окно
// experiments.calibrationWindow); нет доверенного P50 (мало истории, нет complexity) -
// фолбэк на поле карточки estimateMinutes; нет и его - null («—», карточка не ломает сумму).
// Прошедшее время - работа по замерам карточки: сумма сегментов (закрытые + открытый
// сегмент до now), паузы не входят; схлопнутые дубли (collapsedInto) не считаются дважды.
import { calibrationRecordsFromStore } from './estimate.mjs';
import { segmentsOf, workMs } from './measurement-segments.mjs';
import { DEFAULT_WINDOW, calibrateCoefficients, calibrationWindowOf, predictFor } from './guard/lib/estimate-calibration.mjs';

const MS_MIN = 60000;
const CLOSED_COLUMNS = new Set(['done', 'archive']);
const FORECAST_COLUMNS = new Set(['triage', 'todo']);
const MEASUREMENTS_LIMIT = 1000000;

/** Положительное конечное число минут или null. */
const positive = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

/** Вид суммы колонки: 'forecast' (Triage/Todo), 'remaining' (идут/начаты), null (Done/Archive). */
export function columnSumKind(column) {
  const title = String(column?.title ?? '').trim().toLowerCase();
  const id = String(column?.id ?? '').trim().toLowerCase();
  if (CLOSED_COLUMNS.has(title) || CLOSED_COLUMNS.has(id)) return null;
  if (FORECAST_COLUMNS.has(title) || FORECAST_COLUMNS.has(id)) return 'forecast';
  return 'remaining';
}

/** Калибровка доски: тот же расчёт и то же окно, что у guard/брифа/тика/панели. */
export function boardCalibration(store) {
  const window = calibrationWindowOf(store, DEFAULT_WINDOW);
  const records = calibrationRecordsFromStore(store);
  return calibrateCoefficients(records, { window });
}

/** Замеры store по карточкам; схлопнутые дубли пропускаются (их работа уже в оставшемся замере). */
export function measurementsByCard(store) {
  const map = new Map();
  const rows = store.measurements.list({ limit: MEASUREMENTS_LIMIT });
  for (const row of rows) {
    if (!row?.cardId) continue;
    if (row.collapsedInto !== null && row.collapsedInto !== undefined) continue;
    if (!map.has(row.cardId)) map.set(row.cardId, []);
    map.get(row.cardId).push(row);
  }
  return map;
}

/** Работа карточки в минутах (целые) и признак «работа начата» (есть хотя бы один сегмент). */
export function elapsedOf(measurements, now = new Date()) {
  let ms = 0;
  let started = false;
  for (const measurement of Array.isArray(measurements) ? measurements : []) {
    if (!measurement) continue;
    if (measurement.collapsedInto !== null && measurement.collapsedInto !== undefined) continue;
    if (segmentsOf(measurement).length > 0) started = true;
    ms += workMs(measurement, now);
  }
  return { elapsedMin: Math.round(ms / MS_MIN), started };
}

/**
 * Время карточки: { forecastMin, elapsedMin, remainingMin, overrunMin, started, source }.
 * source: 'p50' - единый прогноз k5929, 'estimate' - фолбэк на estimateMinutes карточки, null - нет оценки.
 */
export function cardTime(card, measurements = [], calibration = null, now = new Date()) {
  const list = Array.isArray(measurements) ? measurements : [];
  const latest = list[0] ?? null;
  const agent = card?.agent ?? latest?.agent ?? null;
  const model = card?.model ?? latest?.model ?? null;
  const prediction = predictFor(card?.complexity, {
    model: model || undefined,
    kind: card?.type || undefined,
    role: /^review/i.test(String(agent ?? '')) ? 'reviewer' : 'coder',
  }, calibration);
  const predicted = positive(Number(prediction?.minutes));
  const fallback = positive(card?.estimateMinutes) ?? positive(card?.estimateMin);
  const forecastMin = predicted !== null ? Math.round(predicted) : (fallback !== null ? Math.round(fallback) : null);
  const source = predicted !== null ? 'p50' : (fallback !== null ? 'estimate' : null);
  const { elapsedMin, started } = elapsedOf(list, now);
  const diff = forecastMin === null ? null : forecastMin - elapsedMin;
  return {
    forecastMin,
    elapsedMin,
    remainingMin: diff === null ? null : Math.max(0, diff),
    overrunMin: diff === null ? null : Math.max(0, -diff),
    started,
    source,
  };
}

/**
 * Сумма колонки по уже посчитанным карточкам: sumKind/sumMin, Σ прогноза, Σ остатка,
 * Σ перерасхода, число карточек и число без оценки. Done/Archive - суммы нет (null).
 */
export function columnTime(column, cards = []) {
  const list = Array.isArray(cards) ? cards : [];
  const sumKind = columnSumKind(column);
  const noEstimate = list.filter((card) => card?.forecastMin === null || card?.forecastMin === undefined).length;
  const base = { cards: list.length, noEstimate };
  if (sumKind === null) {
    return { sumKind: null, sumMin: null, forecastMin: null, remainingMin: null, overrunMin: null, ...base };
  }
  let forecastMin = 0;
  let remainingMin = 0;
  let overrunMin = 0;
  let estimated = 0;
  for (const card of list) {
    if (card?.forecastMin === null || card?.forecastMin === undefined) continue;
    estimated += 1;
    forecastMin += Number(card.forecastMin) || 0;
    remainingMin += Number(card.remainingMin) || 0;
    overrunMin += Number(card.overrunMin) || 0;
  }
  return {
    sumKind,
    sumMin: estimated > 0 ? (sumKind === 'forecast' ? forecastMin : remainingMin) : null,
    forecastMin,
    remainingMin,
    overrunMin,
    ...base,
  };
}
