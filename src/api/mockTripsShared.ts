/** Shared helpers for mockTrips route handlers (split for R8). */

export const MAX_CHECKLIST_BOUGHT_ITEMS = 2000;

/**
 * Узкое приведение «ответ роутера → `T` вызывающего» в ОДНОМ месте (было
 * `as any` в каждой части). Тело `handleRequest<T>` у мока — декларация
 * ожидания клиента, а не проверяемая гарантия: у бэкенда ответ описывает
 * спринг-DTO, у мока — JS-объект формы ответа.
 *
 * k2841: вынесено из mockTrips.ts, чтобы часть роутера не импортировала
 * баррель mockTrips (цикл mockTripsPart3 -> mockTrips).
 */
export function asRouteResult<T>(result: unknown): T {
  return result as T;
}

export function isoDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
