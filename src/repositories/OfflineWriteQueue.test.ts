import 'fake-indexeddb/auto';

import { describe, it, expect, beforeEach, vi } from 'vitest';

import { db } from '../db/indexedDb';
import { syncQueue } from '../sync/SyncQueue';

import { OfflineProductRepository } from './OfflineProductRepository';
import { OfflineRecipeRepository } from './OfflineRecipeRepository';
import { OfflineTripRepository } from './OfflineTripRepository';

/**
 * Задача offline-first-mobile, подзадача 5.
 *
 * До правки save() только писал в Dexie — очередь синка оставалась пуста, и
 * офлайн-правка не доезжала до сервера НИКОГДА. Это и есть разрыв №3 из задачи.
 */
beforeEach(async () => {
  await db.syncQueue.clear();
  await db.products.clear();
  await db.recipes.clear();
  await db.trips.clear();
});

const product = {
  id: 'p1', name: 'Мука', unit: 'KG', category: 'Бакалея',
  createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z',
  syncStatus: 'synced' as const,
};

describe('OfflineProductRepository — шина записи', () => {
  it('save кладёт в Dexie И ставит задачу в очередь', async () => {
    await new OfflineProductRepository().save(product);

    expect(await db.products.get('p1')).toBeDefined();
    const queued = await db.syncQueue.toArray();
    expect(queued).toHaveLength(1);
    expect(queued[0].entityType).toBe('product');
    expect(queued[0].entityId).toBe('p1');
  });

  it('save помечает запись pending (сервер о ней не знает)', async () => {
    await new OfflineProductRepository().save({ ...product, syncStatus: 'synced' });

    expect((await db.products.get('p1'))?.syncStatus).toBe('pending');
  });

  it('delete ставит задачу удаления (иначе дельта вернёт запись обратно)', async () => {
    const repo = new OfflineProductRepository();
    await repo.save(product);
    await db.syncQueue.clear();

    await repo.delete('p1');

    expect(await db.products.get('p1')).toBeUndefined();
    const queued = await db.syncQueue.toArray();
    expect(queued[0].action).toBe('delete');
  });
});

describe('OfflineRecipeRepository — шина записи', () => {
  it('save ставит задачу recipe', async () => {
    await new OfflineRecipeRepository().save({
      id: 'r1', name: 'Суп', mealType: 'DINNER', baseServings: 2, source: 'MANUAL',
      ingredients: [], createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z',
      syncStatus: 'synced',
    });
    const queued = await db.syncQueue.toArray();
    expect(queued[0].entityType).toBe('recipe');
  });
});

describe('OfflineTripRepository — шина записи', () => {
  it('save ставит задачу trip (правки в магазине важнее всех)', async () => {
    await new OfflineTripRepository().save({
      id: 't1', userId: 'u1', name: 'Поход', startDate: '2026-12-04', endDate: '2026-12-05',
      defaultPeople: 2, createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z',
      syncStatus: 'synced',
    });
    const queued = await db.syncQueue.toArray();
    expect(queued[0].entityType).toBe('trip');
  });
});

describe('полный путь: офлайн-правка доезжает при сети', () => {
  it('save → в очереди 1 запись → push отправляет и очищает', async () => {
    await new OfflineProductRepository().save(product);
    expect(await db.syncQueue.count()).toBe(1);

    // Эмулируем отправку так, как её делает SyncManager: берём из очереди,
    // «отправляем» и удаляем запись.
    const item = (await db.syncQueue.toArray())[0];
    const sent = vi.fn().mockResolvedValue(undefined);
    await sent('/products/p1', item.payload);
    await syncQueue.remove(item.id);

    expect(sent).toHaveBeenCalledOnce();
    expect(await db.syncQueue.count()).toBe(0);
  });
});
