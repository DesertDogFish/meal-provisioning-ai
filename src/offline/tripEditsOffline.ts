import { syncQueue } from '../sync/SyncQueue';
import { syncManager } from '../sync/SyncManager';

/**
 * Офлайн-правки экранов похода (offline-trip-edits, k1681/k1679).
 *
 * Правило одно для всех точек (исключение, чек по позиции, правка количества,
 * общая сумма чека): действие применяется локально СРАЗУ, затем либо уходит
 * запросом, либо ложится в общую очередь `SyncQueue` и уходит при связи.
 * Очередь — единственный канал досылки (k704), локальный стейдж — только то,
 * что ещё не подтверждено сервером (иначе экраны показали бы откат).
 */

export type TripEditEntity = 'shopping' | 'priceOverride' | 'amountOverride' | 'checksGrand';

const PENDING_KEY_SEP = ':';

/** Поставить правку в очередь, заменив прошлую по той же сущности (last-write-wins). */
export async function enqueueTripEdit(
  entityType: TripEditEntity,
  entityId: string,
  action: 'update' | 'delete',
  payload: Record<string, unknown>,
): Promise<void> {
  const pending = (await syncQueue.getAll())
    .filter((i) => i.entityType === entityType && i.entityId === entityId);
  for (const item of pending) await syncQueue.remove(item.id);
  await syncQueue.enqueue({ entityType, entityId, action, payload });
  // k1651 (P2): счётчик баннера обновляем сразу после постановки/замены, не
  // дожидаясь прогона синка.
  void syncManager.refreshPending();
}

/** Ключи «что ещё не отправлено» для похода — в формате `тип:entityId`. */
export async function pendingTripEditKeys(tripId: string): Promise<Set<string>> {
  const all = await syncQueue.getAll();
  const out = new Set<string>();
  for (const item of all) {
    if (item.entityType === 'shopping' && item.entityId === String(tripId)) out.add('shopping');
    if (item.entityType === 'checksGrand' && item.entityId === String(tripId)) out.add('checksGrand');
    if ((item.entityType === 'amountOverride' || item.entityType === 'priceOverride')
      && item.entityId.startsWith(`${tripId}/`)) {
      out.add(`${item.entityType}${PENDING_KEY_SEP}${item.entityId}`);
    }
  }
  return out;
}

/**
 * Дослать очередь сейчас (после действия). true — всё ушло; false — нет сети или
 * остались ошибки (элементы остаются в очереди, `TripSyncBadge` покажет статус).
 */
export async function flushTripEdits(): Promise<boolean> {
  try {
    const result = await syncManager.forceSync();
    return result.reason === 'succeeded' && result.failed === 0;
  } catch {
    return false;
  }
}
