/**
 * Время синка в формате макета `m-integrations.html`:
 * «сегодня 09:12», «вчера 21:40», «05.12 18:04».
 *
 * Макет использует два варианта подписи: в мете источника — без запятой
 * («обновлено сегодня 09:12»), в мете «Автосинка» — с запятой после дня
 * («последний автосинк: сегодня, 09:12»). Поэтому наружу отдаём части отдельно.
 */
export interface SyncTimeParts {
  /** «сегодня» | «вчера» | «05.12» */
  day: string;
  /** «18:04» */
  clock: string;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function syncTimeParts(raw: string | null | undefined, now = new Date()): SyncTimeParts | null {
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
export function formatSyncTime(raw: string | null | undefined, now = new Date()): string {
  const p = syncTimeParts(raw, now);
  return p ? `${p.day} ${p.clock}` : '';
}

/** «сегодня, 09:12» (мета «Автосинка» — в макете с запятой). */
export function formatSyncTimeComma(raw: string | null | undefined, now = new Date()): string {
  const p = syncTimeParts(raw, now);
  return p ? `${p.day}, ${p.clock}` : '';
}
