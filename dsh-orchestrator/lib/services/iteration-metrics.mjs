// k5891: метрики итерации считаются из store.measurements (§14.1):
// t-code/t-review - реальное время закрытых замеров, rounds - из замера,
// gates - число прогонов этапа gates в etapах замера. Неизвестное - null,
// а не выдуманный ноль; ручные значения этих полей не принимаются.
// k6021: карточке без единого замера строка метрики пишет gates 0 (гейтов не было)
// с пометкой в ретро - это решение процесса, а не выдуманное число: gatesValue.
import { STAGE_NAMES } from '../process/stages.mjs';
import { naValue } from '../process/metrics-fields.mjs';
import { workMinutes } from '../measurement-segments.mjs';

export const MEASURED_VALUE_FIELDS = Object.freeze(['t-code', 't-review', 'rounds', 'gates']);
export const MEASURED_ARG_FIELDS = Object.freeze(['tCode', 'tReview', 'rounds', 'gates']);

export const STAGE_LABEL = Object.freeze({
  bootstrap: 'подготовка',
  study: 'изучение',
  data: 'данные',
  implement: 'правки',
  tests: 'тесты',
  gates: 'гейты',
  interactive: 'проверка руками',
  report: 'отчёт',
  blocked: 'блокировка',
  other: 'прочее',
});

const round1 = (value) => Math.round(value * 10) / 10;
export const formatMin = (value) => String(round1(value));

/** Число прогонов этапа gates в stage-записях (замер или legacy metrics-raw). */
export function gateStageCount(stages = []) {
  return (Array.isArray(stages) ? stages : []).filter((stage) => stage?.name === 'gates').length;
}

/** Роль замера по префиксу имени агента: coder-/review-/test-. */
export function measurementRole(agent) {
  const name = String(agent ?? '').toLowerCase();
  if (/^review/.test(name)) return 'reviewer';
  if (/^test/.test(name)) return 'tester';
  return 'coder';
}

const durationMin = (measurement) => {
  const start = Date.parse(measurement?.startTs ?? '');
  const finish = Date.parse(measurement?.finishTs ?? '');
  if (!Number.isFinite(start) || !Number.isFinite(finish) || finish < start) return null;
  // k5930: факт - сумма сегментов работы; паузы между запусками не входят.
  return workMinutes(measurement, measurement.finishTs);
};

/** Закрытые замеры карточки, годные к подсчёту (валидные start/finish), без схлопнутых дублей. */
export function closedMeasurementsForCard(store, card) {
  if (!store?.measurements?.list) throw new TypeError('closedMeasurementsForCard: нужен store.measurements');
  const rows = store.measurements.list({ cardId: card, limit: 1_000_000 });
  return rows.filter((row) => row.collapsedInto === null && row.finishTs !== null && row.finishTs !== undefined && durationMin(row) !== null);
}

/** Агрегат этапов из массива записей {name, sec} - та же форма, что у metric.mjs. */
export function stageTotals(records = []) {
  const secByName = {};
  const secByReason = {};
  const secByMode = {};
  let totalSec = 0;
  let blockedSec = 0;
  for (const raw of records) {
    if (!raw || typeof raw.name !== 'string' || !STAGE_NAMES.includes(raw.name)) continue;
    const sec = Number(raw.sec) || 0;
    if (!(sec > 0)) continue;
    secByName[raw.name] = (secByName[raw.name] || 0) + sec;
    totalSec += sec;
    const modes = (Array.isArray(raw.mode) ? raw.mode : String(raw.mode ?? '').split(/[,\s]+/))
      .map((mode) => String(mode).trim()).filter(Boolean);
    if (modes.length) for (const mode of modes) secByMode[mode] = (secByMode[mode] || 0) + sec / modes.length;
    else secByMode.unknown = (secByMode.unknown || 0) + sec;
    if (raw.name === 'blocked') {
      const reason = String(raw.reason || '').trim() || 'не указана';
      secByReason[reason] = (secByReason[reason] || 0) + sec;
      blockedSec += sec;
    }
  }
  if (!totalSec) return null;
  const min = (sec) => Math.round((sec / 60) * 10) / 10;
  const reasons = Object.entries(secByReason).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    parts: STAGE_NAMES.filter((name) => secByName[name]).map((name) => name + ' ' + min(secByName[name])),
    human: STAGE_NAMES.filter((name) => secByName[name]).map((name) => (STAGE_LABEL[name] || name) + ' ' + min(secByName[name])),
    total: min(totalSec),
    blocked: blockedSec
      ? {
          total: min(blockedSec),
          share: Math.round((blockedSec / totalSec) * 100),
          byReason: reasons.map(([reason, sec]) => ({ reason, min: min(sec) })),
        }
      : null,
    modes: {
      total: min(totalSec),
      byMode: Object.entries(secByMode)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([mode, sec]) => ({ mode, min: min(sec), share: Math.round((sec / totalSec) * 100) })),
    },
  };
}

/**
 * Числа итерации карточки из замеров store.
 * @returns {{tCode: number|null, tReview: number|null, rounds: number|null, gates: number|null,
 *   totalMin: number|null, estimateMin: number|null, errorPct: number|null, model: string|null,
 *   stages: object[], stageEntries: object[], coderCount: number, reviewCount: number}}
 */
export function metricsForCard(store, card) {
  const rows = closedMeasurementsForCard(store, card);
  const coder = rows.filter((row) => measurementRole(row.agent) === 'coder');
  const reviews = rows.filter((row) => measurementRole(row.agent) === 'reviewer');
  const sumMinutes = (list) => (list.length
    ? round1(list.reduce((sum, row) => sum + durationMin(row), 0))
    : null);
  const tCode = sumMinutes(coder);
  const tReview = sumMinutes(reviews);
  const roundsList = coder.filter((row) => Number.isInteger(row.rounds));
  const rounds = coder.length && roundsList.length === coder.length
    ? roundsList.reduce((sum, row) => sum + row.rounds, 0)
    : null;
  const stageEntries = coder.flatMap((row) => (Array.isArray(row.stages) ? row.stages : []));
  const gates = coder.length && stageEntries.length > 0 ? gateStageCount(stageEntries) : null;
  const estimates = coder.map((row) => Number(row.estimateMin)).filter((value) => Number.isFinite(value) && value > 0);
  const estimateMin = estimates.length ? round1(estimates.reduce((sum, value) => sum + value, 0)) : null;
  const totalMin = tCode;
  const errorPct = estimateMin !== null && totalMin !== null
    ? round1(((totalMin - estimateMin) / estimateMin) * 100)
    : null;
  const model = coder.find((row) => typeof row.model === 'string' && row.model)?.model ?? null;
  const stages = stageTotals(stageEntries);
  return {
    tCode, tReview, rounds, gates, totalMin, estimateMin, errorPct, model,
    stages, stageEntries, coderCount: coder.length, reviewCount: reviews.length,
    measurements: rows,
  };
}

/** Причина отсутствия значения для обязательного поля метрики. */
export function missingReason(field) {
  switch (field) {
    case 't-code': return 'нет закрытого замера кодера в store';
    case 't-review': return 'нет замера ревьюера в store';
    case 'rounds': return 'раунды не измерены замером';
    case 'gates': return 'гейты не сняты замером';
    default: return 'нет данных замера';
  }
}

/** Пометка в ретро: гейты не снимались, потому что замера у карточки не было (k6021). */
export const GATES_NOT_RUN_NOTE = 'гейтов не было: нет замера';

/**
 * k6021: значение гейтов для строки метрики.
 *
 * Замер у карточки есть - только его этапы: null значит «stage gates не снят», и гейты
 * причиной не заменяются (правило k5891 не ослабляется).
 * Замера нет (родительская, тестовая, процессная карточка) - гейтов не было: 0;
 * legacy stage-записи gates из metrics-raw честнее нуля, поэтому берётся их число.
 *
 * @param {object} metrics - агрегат metricsForCard
 * @param {{rawGateStages?: number}} [options] - число stage-записей gates в metrics-raw
 * @returns {{value: string, source: 'measurement'|'raw-stages'|'no-measurement'}}
 */
export function gatesValue(metrics, { rawGateStages = 0 } = {}) {
  const hasMeasurement = Array.isArray(metrics?.measurements) && metrics.measurements.length > 0;
  if (hasMeasurement) {
    const value = metrics.gates;
    return {
      value: value === null || value === undefined ? naValue(missingReason('gates')) : String(value),
      source: 'measurement',
    };
  }
  const legacy = Math.max(0, Math.floor(Number(rawGateStages) || 0));
  if (legacy > 0) return { value: String(legacy), source: 'raw-stages' };
  return { value: '0', source: 'no-measurement' };
}

/** Строка ретро для закрытия карточки без замера; пусто, когда гейты взяты из замера. */
export function gatesRetroLine(source) {
  return source === 'no-measurement' ? '- Гейты: ' + GATES_NOT_RUN_NOTE + ' (gates 0)' : '';
}

/**
 * Значения измеренных полей строки метрики (строки для журнала):
 * число из замера или «нет данных: <причина>» (причина из na, если дана).
 */
export function measuredFieldValues(metrics, na = new Map(), naValueFn = (reason) => 'нет данных: ' + reason) {
  const raw = {
    't-code': metrics.tCode,
    't-review': metrics.tReview,
    rounds: metrics.rounds,
    gates: metrics.gates,
  };
  const values = {};
  for (const field of MEASURED_VALUE_FIELDS) {
    const value = raw[field];
    if (value !== null && value !== undefined) values[field] = field === 'rounds' || field === 'gates' ? String(value) : formatMin(value);
    else if (na.has(field) && String(na.get(field)).trim()) values[field] = naValueFn(String(na.get(field)).trim());
    else values[field] = naValueFn(missingReason(field));
  }
  return values;
}

/** Ручной флаг измеренного поля - отказ (k5891). */
export function manualFieldError(key) {
  return 'ручной ввод ' + key + ' запрещён (k5891): значение считается из замера store';
}
