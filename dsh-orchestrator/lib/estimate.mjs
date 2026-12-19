/**
 * Единый владелец оценки карточки: note-конвенция «Оценка: C4 · 20 мин» и структурные
 * поля complexity / estimateMinutes. Пока поля заполнены не везде, поле в приоритете,
 * note - фолбэк на время перехода.
 *
 * Поле минут приходит под двумя именами: estimateMinutes - контракт инструментов карточки,
 * estimateMin - колонка cards.estimate_min (сущность store). Читаем оба, это одно значение.
 *
 * Здесь же - записи калибровки из замеров store: калибровка принимает их в форме журнала
 * metrics-raw, поэтому сам расчёт (estimate-calibration) о смене источника ничего не знает.
 */
import { isEmptyMeasure } from './guard/lib/measure-empty.mjs';
import { workMinutes } from './measurement-segments.mjs';

/** Note-конвенция: C1-C5 и положительные минуты, в том числе дробные (7.5). */
const NOTE_ESTIMATE_RE = /Оценка:\s*C(\d)\s*·\s*(\d+(?:[.,]\d+)?)\s*мин/i;

/** Сложность 1..5 или null. */
const complexityOf = (value) => (Number.isInteger(value) && value >= 1 && value <= 5 ? value : null);

/** Минуты оценки: конечное число больше нуля или null. */
const minutesOf = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

/** Оценка из note карточки; нет строки или мусор - null. */
function parseNoteEstimate(note) {
  const match = String(note ?? '').match(NOTE_ESTIMATE_RE);
  if (!match) return null;
  const complexity = complexityOf(Number(match[1]));
  const minutes = minutesOf(Number(match[2].replace(',', '.')));
  return complexity === null || minutes === null ? null : { complexity, minutes };
}

/**
 * Оценка карточки: { complexity, minutes, source: 'field' | 'note' } или null, если оценки нет.
 * Полная пара полей сильнее note; неполное или битое поле - note-фолбэк.
 */
export function readEstimate(card) {
  if (!card || typeof card !== 'object') return null;
  const complexity = complexityOf(card.complexity);
  const minutes = minutesOf(card.estimateMinutes ?? card.estimateMin);
  if (complexity !== null && minutes !== null) return { complexity, minutes, source: 'field' };
  const note = parseNoteEstimate(card.note);
  return note ? { ...note, source: 'note' } : null;
}

/** Каноническая note-строка оценки «Оценка: C4 · 20 мин»; мусор - null. */
export function formatEstimate(estimate) {
  const complexity = complexityOf(estimate?.complexity);
  const minutes = minutesOf(estimate?.minutes);
  return complexity === null || minutes === null ? null : 'Оценка: C' + complexity + ' · ' + minutes + ' мин';
}

/** Предел чтения замеров: measurements.list по умолчанию отдаёт 100 строк, калибровке нужен журнал целиком. */
const MEASUREMENTS_LIMIT = 10000;

/** Минуты между ISO-временами; null - время не записано или конец раньше начала. */
function minutesBetween(start, end) {
  const from = Date.parse(start ?? '');
  const to = Date.parse(end ?? '');
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.round(((to - from) / 60000) * 10) / 10;
}

/** Этапы замера в минутах по имени: один этап может прийти несколькими кусками. */
function stageMinutes(stages) {
  const out = {};
  for (const stage of Array.isArray(stages) ? stages : []) {
    const sec = Number(stage?.sec);
    const name = String(stage?.name ?? '');
    if (!name || !Number.isFinite(sec) || sec <= 0) continue;
    out[name] = Math.round(((out[name] ?? 0) + sec / 60) * 10) / 10;
  }
  return out;
}

/** Роль работы по имени агента: ревью - отдельная работа, а не второй finish кодера. */
const roleOfAgent = (agent) => (/^review/i.test(String(agent ?? '')) ? 'reviewer' : 'coder');

/**
 * Записи калибровки из замеров store: закрытый непустой замер с оценкой и фактом.
 * Форма - finish-запись журнала metrics-raw, поэтому estimate-calibration разбирает их без правок.
 * Замер без карточки пропускается: факт не к чему отнести, дедуп калибровки идёт по карточке.
 */
export function calibrationRecordsFromStore(store) {
  if (typeof store?.measurements?.list !== 'function') {
    throw new TypeError('calibrationRecordsFromStore: нужен store с measurements.list');
  }
  const records = [];
  const kindByCard = new Map();
  // Тип карточки - тот же признак task_kind, что пишет агент в start/finish журнала:
  // замер сам его не хранит, а группа «модель × тип × C» без него не собиралась бы.
  const kindOf = (cardId) => {
    if (!cardId) return '';
    if (!kindByCard.has(cardId)) {
      let kind = '';
      try {
        kind = store.cards?.get?.(cardId)?.type ?? '';
      } catch { /* карточки нет - тип не указан */ }
      kindByCard.set(cardId, kind);
    }
    return kindByCard.get(cardId);
  };
  for (const measurement of store.measurements.list({ open: false, limit: MEASUREMENTS_LIMIT })) {
    if (!measurement?.cardId || measurement.finishTs == null) continue;
    // k5930: схлопнутый дубль - не второй факт; работа - сумма сегментов, не календарь.
    if (measurement.collapsedInto !== null) continue;
    if (!(Number(measurement.estimateMin) > 0)) continue;
    if (isEmptyMeasure(measurement)) continue;
    const span = minutesBetween(measurement.startTs, measurement.finishTs);
    if (span === null) continue;
    const total = workMinutes(measurement, measurement.finishTs);
    records.push({
      kind: 'finish',
      card: measurement.cardId,
      agent: measurement.agent ?? '',
      role: roleOfAgent(measurement.agent),
      model: measurement.model ?? '',
      task_kind: kindOf(measurement.cardId),
      complexity: measurement.complexity ?? null,
      estimate_min: Number(measurement.estimateMin),
      total_min: total,
      stage_min: stageMinutes(measurement.stages),
      ts: measurement.finishTs,
    });
  }
  return records;
}
