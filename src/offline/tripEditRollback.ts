import type { SyncQueueItem } from '../db/schema';
import { setDirtyCached } from '../repositories/ChecklistStore';
import { clearBaseIfDrained, checklistActualScope, checklistScope } from '../sync/syncBase';
import { syncQueue } from '../sync/SyncQueue';
import { restoreManualMove, restoreMealMove } from '../sync/tripMenuMove';
import { refreshActualQtyFromServer, refreshBoughtFromServer, saveActualPrice, setExcluded } from '../utils/tripStaging';

import { clearAmountOverrideLocal, clearChecksGrandLocal } from './tripEditStaging';
import { deleteLocalManualItem, deleteLocalMeal, isTempManualId, isTempMealId } from './tripLocalActions';

/**
 * k1686: «Снять» в очереди синка = ОТКАТ локальной правки, а не только
 * удаление записи из очереди.
 *
 * Почему так: правка экранов похода применяется локально сразу (степдж
 * `tripEditStaging`, `tripStaging`, кэш похода), а очередь лишь досылает её.
 * Если снять только запись очереди, локальное значение остаётся висеть и
 * больше никогда не уйдёт на сервер — это дефект из аудита k1017
 * («правка снята с очереди, но остаётся в кэше»).
 *
 * Правило: сначала откатываем локальное состояние, потом убираем запись.
 * Исключение — «взято»/факт (checklist): их владелец — Dexie-набор, поэтому
 * запись снимается первой, а набор перечитывается с сервера.
 */

export interface RollbackResult {
  /** Локальная правка действительно откачена (не только снята из очереди). */
  rolledBack: boolean;
  /** Поход, к которому относилась правка. */
  tripId?: string;
}

/** `tripId/остаток` → [tripId, остаток]; без «/» остаток пустой. */
function splitEntityId(entityId: string): [string, string] {
  const at = entityId.indexOf('/');
  return at < 0 ? [entityId, ''] : [entityId.slice(0, at), entityId.slice(at + 1)];
}

function tripIdOf(item: SyncQueueItem): string | undefined {
  switch (item.entityType) {
    case 'amountOverride':
    case 'priceOverride':
    case 'meal':
    case 'manual':
    case 'composition':
      return splitEntityId(item.entityId)[0] || undefined;
    case 'trip':
    case 'shopping':
    case 'checklist':
    case 'checksGrand':
      return item.entityId || undefined;
    default:
      return undefined; // product/recipe живут вне похода
  }
}

/** Число из payload очереди (JSON не различает int/float) или null. */
function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Откат локального состояния для одного типа правки. */
async function rollbackLocal(item: SyncQueueItem, tripId: string | undefined): Promise<boolean> {
  if (!tripId) return false;
  const [, rest] = splitEntityId(item.entityId);
  switch (item.entityType) {
    case 'amountOverride':
      if (!rest) return false;
      clearAmountOverrideLocal(tripId, rest);
      return true;
    case 'checksGrand':
      clearChecksGrandLocal(tripId);
      return true;
    case 'priceOverride':
      if (!rest) return false;
      // Пустая цена = «как будто её не было»: тот же путь, что у снятия чека.
      saveActualPrice(tripId, rest, null);
      return true;
    case 'shopping':
      // Пустой локальный набор: серверный набор снова смержится при загрузке.
      setExcluded(tripId, new Set());
      return true;
    case 'meal': {
      // k3059: перенос/перестановка - откат локальной перестановки кэша похода
      // (адрес и место «до» лежат в payload, на сервер они не уходят).
      if (item.action === 'move') {
        const movedMealId = item.entityId.split('/')[2] ?? '';
        const fromDayId = String(item.payload?.fromDayId ?? '');
        if (!movedMealId || !fromDayId) return false;
        restoreMealMove(tripId, movedMealId, fromDayId, numberOrNull(item.payload?.fromPosition));
        return true;
      }
      // Откат офлайн-создания приёма: временный приём существует только локально.
      const mealId = String(item.payload?.mealId ?? '');
      if (item.action !== 'create' || !isTempMealId(mealId)) return false;
      // У create адрес — `tripId/dayId`, у update/delete — `tripId/dayId/mealId`.
      const dayId = rest.split('/')[0];
      if (!dayId) return false;
      await deleteLocalMeal(tripId, dayId, mealId);
      return true;
    }
    case 'manual': {
      if (item.action === 'move') {
        const movedItemId = item.entityId.split('/')[1] ?? '';
        if (!movedItemId) return false;
        const fromDayId = item.payload?.fromDayId == null ? null : String(item.payload.fromDayId);
        restoreManualMove(tripId, movedItemId, fromDayId, numberOrNull(item.payload?.fromPosition));
        return true;
      }
      const itemId = String(item.payload?.itemId ?? '');
      if (item.action !== 'create' || !isTempManualId(itemId)) return false;
      await deleteLocalManualItem(tripId, itemId);
      return true;
    }
    default:
      // composition/trip/update/delete серверных записей: своего локального
      // стейджа нет, кэш похода перезапишется серверным ответом при следующей
      // загрузке (как и после любого reload).
      return false;
  }
}

/**
 * Откат «взято»/факта: сервер снова владелец. Вызывать, только когда других
 * записей по этому походу в очереди нет (иначе перечитывание затёрло бы их
 * локальную правку). Tombstone удалённых ключей снимет ближайший успешный PUT.
 */
async function rollbackChecklist(tripId: string): Promise<void> {
  setDirtyCached(tripId, 'bought', false);
  setDirtyCached(tripId, 'actualQty', false);
  await clearBaseIfDrained(checklistScope(tripId)).catch(() => false);
  await clearBaseIfDrained(checklistActualScope(tripId)).catch(() => false);
  await refreshBoughtFromServer(tripId).catch(() => undefined);
  await refreshActualQtyFromServer(tripId).catch(() => undefined);
}

/**
 * Откатить правку и снять её из очереди.
 * Возвращает, удалось ли откатить локальное состояние.
 */
export async function rollbackQueuedEdit(item: SyncQueueItem): Promise<RollbackResult> {
  const tripId = tripIdOf(item);
  if (item.entityType === 'checklist' && tripId) {
    // Сначала очередь (набор читает её при слиянии), затем серверное состояние.
    await syncQueue.remove(item.id);
    const left = await syncQueue.pendingFor('checklist', tripId);
    if (left.length > 0) return { rolledBack: false, tripId };
    await rollbackChecklist(tripId);
    return { rolledBack: true, tripId };
  }
  const rolledBack = await rollbackLocal(item, tripId);
  await syncQueue.remove(item.id);
  return { rolledBack, tripId };
}
