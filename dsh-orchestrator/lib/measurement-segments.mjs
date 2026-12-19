// k5930: сегменты замера - работа наборами интервалов, а не одним старт/финишем.
//
// Замер на карточку+роль(+агент) живёт всю работу: стоп агента = ПАУЗА (сегмент
// закрывается), старт/перезапуск = ПРОДОЛЖЕНИЕ (новый сегмент того же замера).
// Сумма работы = сумма активных сегментов; паузы считаются отдельно
// (calendar = работа + паузы). Калибровка и факт берут сумму работы.

const MS_MIN = 60000;
const round1 = (value) => Math.round(value * 10) / 10;

/** Время ISO в миллисекундах; неразобранное - null (а не 0: «не мерили» ≠ ноль). */
export function timeMs(value) {
  const ms = Date.parse(String(value ?? ''));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Сегмент {startTs, endTs}: endTs null - сегмент идёт. Мусор отклоняется,
 * конец раньше начала подрезается к началу.
 */
function normalizeOne(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const start = timeMs(entry.startTs ?? entry.start ?? entry.ts);
  if (start === null) return null;
  const rawEnd = entry.endTs ?? entry.end ?? null;
  const end = rawEnd === null ? null : timeMs(rawEnd);
  return { start, end: end === null ? null : Math.max(start, end) };
}

/**
 * Нормализация набора сегментов: валидные, по возрастанию, перекрытия слиты.
 * Пустой набор - один сегмент из startTs/finishTs (старые записи без segments_json).
 * Возвращает [{startTs, endTs}] в ISO: открытый сегмент (null) всегда последний.
 */
export function normalizeSegments(segments, { startTs = null, finishTs = null } = {}) {
  const list = (Array.isArray(segments) ? segments : [])
    .map(normalizeOne)
    .filter(Boolean)
    .sort((a, b) => a.start - b.start || (a.end ?? Infinity) - (b.end ?? Infinity));
  if (!list.length) {
    const start = timeMs(startTs);
    if (start === null) return [];
    const finish = timeMs(finishTs);
    return [{ startTs: new Date(start).toISOString(), endTs: finish === null ? null : new Date(Math.max(start, finish)).toISOString() }];
  }
  const merged = [];
  for (const item of list) {
    const prev = merged[merged.length - 1];
    if (prev && (prev.end === null || item.start <= prev.end)) {
      // Перекрытие или стык: один отрезок работы; открытый конец поглощает следующие.
      if (prev.end !== null) prev.end = item.end === null ? null : Math.max(prev.end, item.end);
      continue;
    }
    merged.push({ ...item });
  }
  return merged.map((item) => ({
    startTs: new Date(item.start).toISOString(),
    endTs: item.end === null ? null : new Date(item.end).toISOString(),
  }));
}

/** Сегменты замера (store-строка или журнальная запись) - с фолбэком на start/finish. */
export function segmentsOf(measurement) {
  const stored = Array.isArray(measurement?.segments) ? measurement.segments : null;
  return normalizeSegments(stored, {
    startTs: measurement?.startTs ?? measurement?.start_ts ?? null,
    finishTs: measurement?.finishTs ?? measurement?.finish_ts ?? null,
  });
}

/** Индекс открытого сегмента или -1: открыт максимум один и только последний. */
export function openSegmentIndex(segments) {
  const list = Array.isArray(segments) ? segments : [];
  const last = list.length - 1;
  if (last < 0) return -1;
  return list[last]?.endTs === null || list[last]?.endTs === undefined ? last : -1;
}

/**
 * Замер на паузе: он ОТКРЫТ, сегменты есть, но ни один не идёт (стоп агента без
 * закрытия работы). Закрытый замер - завершён, а не на паузе.
 */
export function isPaused(measurement) {
  if (measurement?.finishTs !== null && measurement?.finishTs !== undefined) return false;
  if (measurement?.finish_ts !== null && measurement?.finish_ts !== undefined) return false;
  const segments = segmentsOf(measurement);
  return segments.length > 0 && openSegmentIndex(segments) < 0;
}

/** Миллисекунды работы: сумма сегментов; открытый считается до now (или до finishTs). */
export function workMs(measurement, now = new Date()) {
  const nowMs = timeMs(now instanceof Date ? now.toISOString() : now) ?? Date.now();
  let total = 0;
  for (const segment of segmentsOf(measurement)) {
    const start = timeMs(segment.startTs);
    if (start === null) continue;
    const end = segment.endTs === null ? nowMs : timeMs(segment.endTs);
    if (end === null) continue;
    total += Math.max(0, end - start);
  }
  return total;
}

/** Миллисекунды календаря: от первого старта до финиша (или now). */
export function calendarMs(measurement, now = new Date()) {
  const nowMs = timeMs(now instanceof Date ? now.toISOString() : now) ?? Date.now();
  const segments = segmentsOf(measurement);
  const starts = segments.map((s) => timeMs(s.startTs)).filter((v) => v !== null);
  const legacyStart = timeMs(measurement?.startTs ?? measurement?.start_ts);
  if (legacyStart !== null) starts.push(legacyStart);
  if (!starts.length) return 0;
  const first = Math.min(...starts);
  const finish = timeMs(measurement?.finishTs ?? measurement?.finish_ts);
  const end = finish !== null ? Math.max(first, finish) : nowMs;
  return Math.max(0, end - first);
}

/** Минуты пауз: календарь минус работа (никогда не отрицательно). */
export function pauseMinutes(measurement, now = new Date()) {
  return round1(Math.max(0, calendarMs(measurement, now) - workMs(measurement, now)) / MS_MIN);
}

/** Минуты работы (0.1): то, что входит в калибровку и факт карточки. */
export function workMinutes(measurement, now = new Date()) {
  return round1(workMs(measurement, now) / MS_MIN);
}

/** Короткая сводка для отчётов и панели: работа, паузы, календарь и состояние. */
export function segmentSummary(measurement, now = new Date()) {
  const segments = segmentsOf(measurement);
  const open = openSegmentIndex(segments) >= 0;
  return {
    segments: segments.length,
    open,
    paused: isPaused(measurement),
    workMin: workMinutes(measurement, now),
    pauseMin: pauseMinutes(measurement, now),
    calendarMin: round1(calendarMs(measurement, now) / MS_MIN),
  };
}
