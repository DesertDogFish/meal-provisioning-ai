import 'fake-indexeddb/auto';
/**
 * k1718: после перезагрузки страницы счётчик не удваивает правку.
 *
 * В памяти после reload пусто, «не дослано» лежит только в Dexie (`dirtyFlags`),
 * а копия того же набора «взято» — в общей очереди. Оба источника описывают
 * ОДНУ логическую правку, поэтому счёт должен остаться 1.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../db/indexedDb';
import { ChecklistRepository } from '../repositories/ChecklistRepository';
import { loadDirtyScopesCached } from '../repositories/ChecklistStore';

import { countPendingEdits, loadDirtyChecklistScopes } from './pendingCount';
import { syncQueue } from './SyncQueue';

const TRIP_ID = 'trip-reload';

describe('pendingCount после перезагрузки', () => {
  beforeEach(async () => {
    await db.dirtyFlags.clear();
    await db.syncQueue.clear();
  });

  it('dirty из Dexie + копия в очереди дают 1, а не 2', async () => {
    // памяти нет (как после reload): dirty пишем прямо в Dexie
    expect(loadDirtyScopesCached()).toEqual([]);
    await ChecklistRepository.markDirty(TRIP_ID, 'bought');
    await syncQueue.enqueue({
      entityType: 'checklist', entityId: TRIP_ID, action: 'update', payload: { items: [] },
    });

    const dirtyScopes = await loadDirtyChecklistScopes();

    expect(dirtyScopes).toEqual([{ tripId: TRIP_ID, scope: 'bought' }]);
    expect(countPendingEdits(await syncQueue.getAll(), dirtyScopes)).toBe(1);
  });

  it('снятый dirty-флаг из Dexie не считается', async () => {
    await ChecklistRepository.markDirty(TRIP_ID, 'actualQty', false);
    expect(await loadDirtyChecklistScopes()).toEqual([]);
  });
});
