/** process-14.12: «как давно» вместо голой даты — владелец видит протухший срез. */

function toDate(value) {
  if (value == null || value === '') return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(d.getTime()) ? d : null;
}

/** Дата-время в Москве: YYYY-MM-DD HH:MM. */
export function formatDateTime(value) {
  const d = toDate(value);
  if (!d) return String(value ?? '?');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const p = (t) => parts.find((x) => x.type === t)?.value ?? '?';
  return `${p('year')}-${p('month')}-${p('day')} ${p('hour')}:${p('minute')}`;
}

/** Точные минуты назад; для суток добавляем дни, но минуты не теряем. */
export function agoMinutes(now = new Date(), then = null) {
  const t = toDate(then);
  if (!t) return null;
  return Math.max(0, Math.round((new Date(now).getTime() - t.getTime()) / 60000));
}

export function ago(now = new Date(), then = null) {
  const mins = agoMinutes(now, then);
  if (mins == null) return 'нет даты';
  if (mins < 1) return 'только что';
  if (mins < 60) return `${mins} мин назад`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  if (hours < 48) return rest ? `${hours} ч ${rest} мин назад` : `${hours} ч назад`;
  const days = Math.floor(hours / 24);
  return `${days} дн. назад (${mins} мин)`;
}

/** «2026-12-14 03:15 · 126 мин назад» — дата, время и возраст одним полем. */
export function formatDateTimeAgo(value, now = new Date()) {
  if (!toDate(value)) return String(value ?? '?');
  return `${formatDateTime(value)} · ${ago(now, value)}`;
}

/** Сколько итераций прошло с последнего события: «виснет N итераций». */
export function iterationsAgo(current = 0, last = null) {
  if (!Number.isFinite(Number(last)) || Number(last) <= 0) return 'нет наблюдений';
  const n = Math.max(0, Number(current) - Number(last));
  return n === 0 ? 'эта итерация' : n + ' итер назад';
}
