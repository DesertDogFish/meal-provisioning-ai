/**
 * Единый владелец оценки карточки: структурные поля complexity / estimateMinutes.
 * Note - описание задачи, а не хранилище оценки (k5928): код не разбирает «Оценка: …» из note.
 * Неполная пара или отсутствие поля означают «нет оценки», а не фолбэк на прозу.
 *
 * Поле минут приходит под двумя именами: estimateMinutes - контракт инструментов карточки,
 * estimateMin - колонка cards.estimate_min (сущность store). Читаем оба, это одно значение.
 *
 * Здесь же - записи калибровки из замеров store: калибровка принимает их в форме журнала
 * metrics-raw, поэтому сам расчёт (estimate-calibration) о смене источника ничего не знает.
 */
import { isEmptyMeasure } from './guard/lib/measure-empty.mjs';
import { workMinutes } from './measurement-segments.mjs';

/** Сложность 1..5 или null. */
const complexityOf = (value) => (Number.isInteger(value) && value >= 1 && value <= 5 ? value : null);

/** Минуты оценки: конечное число больше нуля или null. */
const minutesOf = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

/**
 * Оценка карточки: { complexity, minutes } из полей или null, если полной пары нет.
 * Note не читается: строка «Оценка: …» в нём оценкой не считается.
 */
export function readEstimate(card) {
  if (!card || typeof card !== 'object') return null;
  const complexity = complexityOf(card.complexity);
  // Оба имени - одно значение; битое estimateMinutes не прячет валидный estimateMin.
  const minutes = minutesOf(card.estimateMinutes) ?? minutesOf(card.estimateMin);
  return complexity === null || minutes === null ? null : { complexity, minutes };
}

/** Предел чтения замеров: measurements.list по умолчанию отдаёт 100 строк, калибровке нужен журнал целиком. */
const MEASUREMENTS_LIMIT = 10000;

/**
 * Этапы замера в минутах по имени: один этап может прийти несколькими кусками.
 * k5933: секунды копим до округления - иначе каждый мелкий кусок (2-4 с) давал
 * 0.1 мин и сумма этапа завышалась в разы, искажая факт калибровки.
 */
function stageMinutes(stages) {
  const secByName = {};
  for (const stage of Array.isArray(stages) ? stages : []) {
    const sec = Number(stage?.sec);
    const name = String(stage?.name ?? '');
    if (!name || !Number.isFinite(sec) || sec <= 0) continue;
    secByName[name] = (secByName[name] ?? 0) + sec;
  }
  const out = {};
  for (const [name, sec] of Object.entries(secByName)) out[name] = Math.round((sec / 60) * 10) / 10;
  return out;
}

/** Роль работы по имени агента: ревью - отдельная работа, а не второй finish кодера. */
const roleOfAgent = (agent) => (/^review/i.test(String(agent ?? '')) ? 'reviewer' : 'coder');

/**
 * Момент, на который работа замера зафиксирована: закрытый - finish_ts, открытый -
 * конец последнего сегмента (пауза). Идущий сегмент (endTs null) ещё не факт: null.
 * k5887: без этого paused-замеры (finish - пауза, k5930) не попадали в калибровку,
 * и store отставал от журнала на все незавершённые карточки.
 */
function fixedAt(measurement) {
  if (measurement?.finishTs != null) return measurement.finishTs;
  const segments = Array.isArray(measurement?.segments) ? measurement.segments : [];
  const last = segments[segments.length - 1];
  return last && last.endTs != null ? last.endTs : null;
}

/**
 * Записи калибровки из замеров store - единственный источник факта (k5887).
 * Берутся закрытые замеры и замеры на паузе (работа зафиксирована, карточка ещё идёт):
 * факт - сумма сегментов работы, а не календарь. Форма - finish-запись журнала
 * metrics-raw, поэтому estimate-calibration разбирает их без правок.
 * Замер без карточки пропускается: факт не к чему отнести, дедуп калибровки идёт по карточке.
 * Порядок - хронологический по ts: дедуп «последний finish на карточку×роль» идёт по нему.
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
  for (const measurement of store.measurements.list({ limit: MEASUREMENTS_LIMIT })) {
    if (!measurement?.cardId) continue;
    // k5930: схлопнутый дубль - не второй факт; работа - сумма сегментов, не календарь.
    if (measurement.collapsedInto !== null) continue;
    if (!(Number(measurement.estimateMin) > 0)) continue;
    const ts = fixedAt(measurement);
    if (ts === null) continue;
    const record = {
      kind: 'finish',
      card: measurement.cardId,
      agent: measurement.agent ?? '',
      role: roleOfAgent(measurement.agent),
      model: measurement.model ?? '',
      task_kind: kindOf(measurement.cardId),
      complexity: measurement.complexity ?? null,
      estimate_min: Number(measurement.estimateMin),
      total_min: workMinutes(measurement, ts),
      stage_min: stageMinutes(measurement.stages),
      ts,
    };
    // Пустой замер (перенос потока) - не факт, ровно как finish-строка журнала.
    if (isEmptyMeasure(record)) continue;
    records.push(record);
  }
  const timeOf = (record) => {
    const t = Date.parse(record.ts ?? '');
    return Number.isFinite(t) ? t : 0;
  };
  return records.sort((a, b) => timeOf(a) - timeOf(b));
}
