import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '../db/indexedDb';

import { DEVICE_ID_STORAGE_KEY, getDeviceId } from './deviceId';
import { SyncQueue } from './SyncQueue';

/**
 * k1717: элемент очереди знает, КТО и КОГДА его правил, а повторная правка того
 * же ключа обновляет элемент вместо второго.
 */
describe('SyncQueue k1717 — deviceId/updatedAt и дедуп по ключу', () => {
  let queue: SyncQueue;

  beforeEach(async () => {
    await db.syncQueue.clear();
    localStorage.clear();
    vi.restoreAllMocks();
    queue = new SyncQueue();
  });

  it('deviceId стабилен и сохраняется локально', () => {
    const first = getDeviceId();
    const second = getDeviceId();
    expect(first).toBe(second);
    expect(localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(first);
  });

  it('каждый элемент помечен устройством и временем правки', async () => {
    await queue.enqueue({ entityType: 'product', entityId: 'p1', action: 'update', payload: {} });
    await queue.enqueue({ entityType: 'product', entityId: 'p2', action: 'update', payload: {} });

    const items = await queue.getAll();
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.deviceId).toBe(getDeviceId());
      expect(item.updatedAt).toBeGreaterThan(0);
    }
  });

  it('повторный enqueue по тому же ключу обновляет элемент, а не плодит дубль', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    await queue.enqueue({
      entityType: 'composition',
      entityId: 't1/42',
      action: 'update',
      payload: { items: [{ ingredientId: 'oil', state: 'EXTRA', amount: 80 }], substitutions: [] },
    });
    const [first] = await queue.getAll();

    await queue.enqueue({
      entityType: 'composition',
      entityId: 't1/42',
      action: 'update',
      payload: { items: [{ ingredientId: 'oil', state: 'EXTRA', amount: 50 }], substitutions: [] },
    });

    const all = await queue.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(first.id);
    expect(all[0].updatedAt).toBeGreaterThan(first.updatedAt);
    // Полное тело правки заменяется целиком, а не склеивается построчно.
    expect(all[0].payload.items).toEqual([{ ingredientId: 'oil', state: 'EXTRA', amount: 50 }]);
    now.mockRestore();
  });

  it('разные создания одного дня не схлопываются: ключ учитывает mealId', async () => {
    for (const mealId of ['m1', 'm2']) {
      await queue.enqueue({
        entityType: 'meal',
        entityId: 't1/d1',
        action: 'create',
        payload: { mealId, mealType: 'LUNCH', recipeId: 'r1' },
      });
    }
    expect(await queue.getAll()).toHaveLength(2);
  });

  it('removeIfUnchanged не снимает элемент, который успели поправить во время отправки', async () => {
    await queue.enqueue({ entityType: 'composition', entityId: 't1/7', action: 'update', payload: { items: [] } });
    const [sent] = await queue.getAll();

    // Пока «шёл запрос», человек сделал ещё одну правку того же ключа.
    await queue.enqueue({
      entityType: 'composition',
      entityId: 't1/7',
      action: 'update',
      payload: { items: [{ ingredientId: 'salt', state: 'EXTRA', amount: 5 }] },
    });

    expect(await queue.removeIfUnchanged(sent.id, sent.updatedAt)).toBe(false);
    const [kept] = await queue.getAll();
    expect(kept.id).toBe(sent.id);
    expect(await queue.removeIfUnchanged(kept.id, kept.updatedAt)).toBe(true);
    expect(await queue.getAll()).toHaveLength(0);
  });
});
