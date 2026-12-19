// k4883 → k5929: прогноз из store переведён на общий расчёт estimate-calibration
// (методика k5926). Здесь больше нет своей медианы/порогов/уровней - один модуль,
// одно окно (store → experiments.calibrationWindow, по умолчанию 180), MIN_TRUST=5.
// Экспорт оставлен совместимым для старых вызовов/отчётов: estimateFor возвращает
// поля нового predictFor (P50/P80/[P10;P90], доверие, n, k) плюс старые имена
// medianMin/p90Min/level. Новая точка входа для потребителей - predictFor.
import {
  DEFAULT_WINDOW, MIN_TRUST, TRUST, calibrateCoefficients, calibrationWindowOf, predictFor,
} from '../../guard/lib/estimate-calibration.mjs';
import { calibrationRecordsFromStore } from '../../estimate.mjs';

export { DEFAULT_WINDOW, MIN_TRUST, TRUST };
export const WARMUP_SHARE = 0.5;
export const TRUST_LEVELS = Object.freeze({ group: TRUST.group, level: TRUST.level, global: TRUST.global });
export const EMPTY = Object.freeze({
  medianMin: null, p50Min: null, p80Min: null, p10Min: null, p90Min: null,
  n: 0, level: null, trust: TRUST.none, k: null, lowData: true, source: 'нет истории',
});

/**
 * Устаревший совместимый помощник (не участвует в расчёте estimateFor/predictFor):
 * stage-работа замера и отсев разгона > 50% для старых вызовов.
 */
const WARMUP_STAGES = Object.freeze(['bootstrap', 'other']);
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
  return Math.round((workSec / 60) * 10) / 10;
}


/**
 * Прогноз минут для C по замерам из store — тот же predictFor, что у guard/брифа/тика/
 * панели/таймера. type (необязательный) сужает выборку типом карточки.
 */
export function estimateFor({ store, complexity, model = '', type = '' } = {}) {
  if (!store || typeof store.measurements?.list !== 'function') {
    throw new TypeError('estimate.store: хранилище с measurements.list обязательно');
  }
  const records = calibrationRecordsFromStore(store);
  const filtered = type ? records.filter((record) => record.task_kind === type) : records;
  const calibration = calibrateCoefficients(filtered, { window: calibrationWindowOf(store, DEFAULT_WINDOW) });
  const pred = predictFor(complexity, { model, kind: type || undefined, role: 'coder' }, calibration);
  if (pred.minutes === null) {
    return { ...EMPTY, n: pred.n, trust: pred.trust, source: pred.source, lowData: true };
  }
  return {
    medianMin: pred.minutes,
    p50Min: pred.minutes,
    p80Min: pred.p80,
    p10Min: pred.p10,
    p90Min: pred.p90,
    n: pred.n,
    level: pred.trust,
    trust: pred.trust,
    k: pred.k,
    group: pred.group,
    lowData: false,
    source: pred.source,
  };
}
