/**
 * k1718: единое правило счёта «сколько изменений ждёт отправки».
 *
 * Владелец числа один — этот модуль. Баннер (`TripSyncBanner`), экран
 * «Синхронизация» (`useSyncQueuePage`) и `SyncManager.refreshPending`
 * спрашивают его, а не считают по-своему.
 *
 * Почему не «просто элементы очереди»: «взято» и фактическое количество
 * отправляются своим каналом (прямой PUT + dirty-флаг в Dexie), а не общей
 * очередью `SyncQueue`. У «взято» при сбое в очереди лежит копия-страховка
 * (`entityType: 'checklist'`), у факта записи в очереди может не быть вовсе.
 * Поэтому единица счёта — не строка таблицы, а ЛОГИЧЕСКАЯ правка:
 *
 *   bought:<tripId>     — набор «взято» одного похода (один PUT набора);
 *   actualQty:<tripId>  — карта факта одного похода (один PUT карты);
 *   любой другой элемент очереди — своя единица.
 *
 * Дедуп по `tripId`+scope обязателен: копия в очереди и dirty-флаг описывают
 * ОДНУ правку, и без объединения одно действие показывалось бы как два
 * (ровно это и было причиной исключить `checklist` из счёта в k1651).
 */
import type { SyncQueueItem } from '../db/schema';
import { ChecklistRepository } from '../repositories/ChecklistRepository';
import {
  loadDirtyScopesCached,
  type DirtyChecklistScope,
} from '../repositories/ChecklistStore';

import { isCompositionTripMark } from './syncCompositionMark';

/** Область чеклиста, которую можно не дослать: «взято» или фактическое количество. */
export type PendingChecklistScope = DirtyChecklistScope;

function scopeKey(scope: PendingChecklistScope): string {
  return `${scope.scope}:${scope.tripId}`;
}

/**
 * Сколько логических правок ждёт отправки.
 *
 * Служебная пометка похода состава (`{tripId}/*`) не считается — это состояние,
 * а не запрос (пример того же класса, что и дедуп чеклиста ниже).
 */
export function countPendingEdits(
  items: readonly SyncQueueItem[],
  dirtyScopes: readonly PendingChecklistScope[],
): number {
  const checklistUnits = new Set<string>();
  let other = 0;
  for (const item of items) {
    if (isCompositionTripMark(item)) continue;
    if (item.entityType === 'checklist') {
      // Копия-страховка «взято»: сворачивается в ту же единицу, что и dirty.
      checklistUnits.add(`bought:${item.entityId}`);
      continue;
    }
    other++;
  }
  for (const scope of dirtyScopes) checklistUnits.add(scopeKey(scope));
  return other + checklistUnits.size;
}

/**
 * Не досланные области чеклиста: память (свежая, синхронная) + Dexie
 * (переживает reload). Объединение, потому что запись флага в Dexie
 * асинхронна и событие правки может опередить её.
 */
export async function loadDirtyChecklistScopes(): Promise<PendingChecklistScope[]> {
  const fromDb = await ChecklistRepository.listDirty().catch(() => []);
  const byKey = new Map<string, PendingChecklistScope>();
  for (const scope of loadDirtyScopesCached()) byKey.set(scopeKey(scope), scope);
  for (const scope of fromDb) byKey.set(scopeKey(scope), scope);
  return [...byKey.values()];
}
