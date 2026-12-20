/**
 * k4982: пустой замер - перенос потока, а не работа.
 *
 * Замер короче минуты без единого содержательного этапа (implement/study/tests/report)
 * попадает в медианы и k как «мгновенная задача» и портит калибровку: это подъём
 * окружения или переезд агента на другой слот, а не срез. Модуль чистый: принимает
 * записи журнала tasks/metrics-raw.jsonl (finish) и замеры хранилища
 * (store.measurements: startTs/finishTs/stages) и сам ничего не читает.
 */

/** Порог пустого замера в секундах: строго меньше минуты. */
export const EMPTY_MAX_SEC = 60;

/**
 * Содержательные этапы - работа среза. other/bootstrap - разгон, blocked - ожидание,
 * поэтому короткий замер только с ними фактом работы не считается.
 */
export const MEANINGFUL_STAGES = Object.freeze(['implement', 'study', 'tests', 'report']);

/**
 * Длительность замера в секундах: total_min записи finish или разница start/finish
 * хранилища. null - длительность не записана («не замерено» ≠ 0).
 */
function durationSec(measure) {
  if (!measure || typeof measure !== 'object') return null;
  for (const key of ['total_min', 'duration_min']) {
    const value = measure[key];
    if (value === null || value === undefined || value === '') continue;
    const minutes = Number(value);
    if (Number.isFinite(minutes) && minutes >= 0) return minutes * 60;
  }
  const start = Date.parse(measure.start_ts ?? measure.startTs ?? '');
  const end = Date.parse(measure.finish_ts ?? measure.finishTs ?? measure.ts ?? '');
  if (Number.isFinite(start) && Number.isFinite(end) && end >= start) return (end - start) / 1000;
  return null;
}

/** Имена этапов: stage_min (finish), stages строками (finish) или объектами (хранилище). */
function stageNames(measure) {
  const names = new Set();
  if (measure.stage_min && typeof measure.stage_min === 'object') {
    for (const [name, sec] of Object.entries(measure.stage_min)) if (Number(sec) > 0) names.add(name);
  }
  if (Array.isArray(measure.stages)) {
    for (const stage of measure.stages) {
      if (typeof stage === 'string') names.add(stage);
      else if (stage && typeof stage === 'object' && stage.name) names.add(String(stage.name));
    }
  }
  return [...names];
}

/**
 * Пустой ли замер: длительность строго положительная и меньше минуты, при этом
 * нет содержательного этапа.
 *
 * Нулевая длительность пустой не считается: в журнале 0 - исторический валидный
 * факт «быстрее полминуты» (k3530), а не перенос потока. Реальные пустые записи -
 * 0.1-0.3 мин с этапом other (18 из 68 finish в журнале на 18.12.2026).
 */
export function isEmptyMeasure(measure, { maxSec = EMPTY_MAX_SEC } = {}) {
  const sec = durationSec(measure);
  if (sec === null || sec <= 0 || sec >= maxSec) return false;
  return !stageNames(measure).some((name) => MEANINGFUL_STAGES.includes(name));
}
