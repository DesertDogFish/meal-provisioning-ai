/**
 * Относительная подпись момента: «сегодня 09:12», «вчера 21:40», «05.12 18:04».
 *
 * Один владелец правила: экран интеграций (syncTime.ts) и «Решённые» в «Разборе»
 * показывают время одинаково. Макет использует два разделителя: в мете источника -
 * пробел («обновлено сегодня 09:12»), в мете «Автосинка» и у времени решения -
 * запятая («сегодня, 09:12»). Поэтому части отдаются отдельно, а строку собирает
 * нужный форматтер.
 */
export interface RelativeDateTimeParts {
  /** «сегодня» | «вчера» | «05.12» */
  day: string;
  /** «18:04» */
  clock: string;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function relativeDateTimeParts(
  raw: string | null | undefined,
  now = new Date(),
): RelativeDateTimeParts | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const clock = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (sameDay(d, now)) return { day: 'сегодня', clock };
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, yesterday)) return { day: 'вчера', clock };
  return { day: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`, clock };
}

/** «сегодня 09:12» (мета источника). */
export function formatRelativeDateTime(raw: string | null | undefined, now = new Date()): string {
  const p = relativeDateTimeParts(raw, now);
  return p ? `${p.day} ${p.clock}` : '';
}

/** «сегодня, 09:12» (мета «Автосинка» и время решения в «Решённых»). */
export function formatRelativeDateTimeComma(raw: string | null | undefined, now = new Date()): string {
  const p = relativeDateTimeParts(raw, now);
  return p ? `${p.day}, ${p.clock}` : '';
}
