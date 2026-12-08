import { db } from '../db/indexedDb';

import { compositionOfflineEntityId } from './SyncManager';

/**
 * k388: HTTP-адрес записи состава приёма.
 *
 * <b>Зачем отдельный модуль.</b> У элемента очереди состава entityId —
 * составной `{tripId}/{mealId}`, и его нельзя кодировать как один сегмент
 * (слэш в нём — разделитель адреса). Плюс сам адрес вложенный:
 * `/trips/{t}/meals/{m}/composition`. Поэтому все, кому нужен адрес записи
 * состава, берут его ЗДЕСЬ — одного владельца адреса достаточно:
 *
 *  - `SyncManager` — досылка из очереди (`compositionSyncRoute`);
 *  - модалка состава — прямой PUT, когда сеть есть (`compositionRoutePath`).
 */

/** Путь записи состава приёма (сегменты закодированы, без префикса /api/v1). */
export function compositionRoutePath(tripId: string, mealId: string): string {
  const trip = encodeURIComponent(tripId);
  const meal = encodeURIComponent(mealId);
  return `/trips/${trip}/meals/${meal}/composition`;
}

/**
 * Адрес записи из элемента очереди (`{tripId}/{mealId}`).
 *
 * Нотация `{tripId}/*` (пометка похода) — не адрес записи: возвращается null,
 * такой элемент не отправляется.
 */
export function compositionSyncRoute(entityId: string): { method: 'put'; path: string } | null {
  const [tripId = '', ...rest] = entityId.split('/');
  const mealId = rest.join('/');
  if (tripId === '' || mealId === '' || mealId === '*') return null;
  return { method: 'put', path: compositionRoutePath(tripId, mealId) };
}

/** Есть ли у похода недосланные правки состава (источник истины — очередь). */
export async function hasPendingCompositionWrites(tripId: string): Promise<boolean> {
  try {
    const all = await db.syncQueue.toArray();
    return all.some((it) => it.entityType === 'composition' && it.entityId.split('/')[0] === tripId);
  } catch {
    return false;
  }
}

export { compositionOfflineEntityId };
