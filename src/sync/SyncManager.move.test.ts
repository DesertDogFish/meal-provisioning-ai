import 'fake-indexeddb/auto';
/**
 * k3059 (§7а): перенос строки меню уходит через очередь синка методом PATCH
 * по вложенному адресу, телом строго `{dayId, position}` / `{tripDayId, position}`,
 * а в журнал синка пишется «блюдо X → день 2, позиция N».
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), patch: vi.fn() },
}));

import { db } from '../db/indexedDb';
import { api } from '../api/client';

import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';
import { listJournal } from './syncJournal';

describe('SyncManager: перенос строки меню (k3059)', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.syncJournal.clear();
    vi.clearAllMocks();
    net.online = true;
    vi.mocked(api.patch).mockResolvedValue({} as never);
    manager = new SyncManager();
  });

  it('meal/move → PATCH /trips/{t}/days/{d}/meals/{m}, тело без служебных from*', async () => {
    await syncQueue.enqueue({
      entityType: 'meal', entityId: '7/d1/m1', action: 'move',
      payload: { dayId: 'd2', position: 0, fromDayId: 'd1', fromPosition: 1 },
    });

    const result = await manager.forceSync();

    expect(api.patch).toHaveBeenCalledTimes(1);
    expect(api.patch).toHaveBeenCalledWith(
      '/trips/7/days/d1/meals/m1',
      { dayId: 'd2', position: 0 },
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );
    expect(api.put).not.toHaveBeenCalled();
    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);

    const journal = await listJournal();
    expect(journal[0]).toMatchObject({
      outcome: 'sent',
      entityType: 'meal',
      entityId: '7/d1/m1',
      detail: 'блюдо m1 → день d2, позиция 0',
    });
  });

  it('manual/move → PATCH /trips/{t}/manual-items/{i}; null дня означает «на весь поход»', async () => {
    await syncQueue.enqueue({
      entityType: 'manual', entityId: '7/i1', action: 'move',
      payload: { tripDayId: null, position: 2, fromDayId: 'd1', fromPosition: 0 },
    });

    await manager.forceSync();

    expect(api.patch).toHaveBeenCalledWith(
      '/trips/7/manual-items/i1',
      { tripDayId: null, position: 2 },
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );
    const journal = await listJournal();
    expect(journal[0].detail).toBe('продукт i1 → весь поход, позиция 2');
  });
});
