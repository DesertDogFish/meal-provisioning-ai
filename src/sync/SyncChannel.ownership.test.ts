import 'fake-indexeddb/auto';
/**
 * Задача offline-write-durability (подзадача 1): ОДИН канал записи.
 *
 * До этой правки офлайн-правки уходили двумя путями, и это приходилось
 * выяснять заново:
 *  1) SyncQueue -> SyncManager (Dexie `syncQueue`): каталог (product/recipe/trip),
 *     поставленный репозиториями через `syncQueue.enqueue`;
 *  2) flushBoughtPuts/flushActualQtyPuts в tripStaging: «взято» и факт
 *     количества, уходящие идемпотентным PUT сразу из UI.
 *
 * Это НЕ дубль: разные сущности, разные адреса, разные единицы записи. Но два
 * пути легко «съезжаются» и начинают слать одно и то же — поэтому граница
 * закреплена тестом, а не абзацем в документе.
 *
 * ВЛАДЕЛЬЦЫ (проверяется ниже):
 *  - SyncQueue — владелец АДРЕСОВ ВСЕЙ ПОИМЁННОЙ ЗАПИСИ (какие URL и методы);
 *    тип, которого нет в карте, на сервер не уходит вообще;
 *  - tripStaging — владелец ЛОКАЛЬНОГО СОСТОЯНИЯ похода (взято/факт/цены);
 *    наружу он отдаёт только trip-scoped PUT полного набора;
 *  - tripStaging НЕ ставит задачи в SyncQueue (иначе одна правка уехала бы
 *    дважды: и сразу, и из очереди).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));
const staging = vi.hoisted(() => ({ entries: [] as Array<{ method: string; path: string }> }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(async (path: string) => { staging.entries.push({ method: 'GET', path }); return []; }),
    post: vi.fn(async (path: string) => { staging.entries.push({ method: 'POST', path }); return {}; }),
    put: vi.fn(async (path: string) => { staging.entries.push({ method: 'PUT', path }); return {}; }),
    del: vi.fn(async (path: string) => { staging.entries.push({ method: 'DEL', path }); return {}; }),
  },
}));

import { db } from '../db/indexedDb';
import { setBought, setActualQty, flushBoughtPuts, flushActualQtyPuts } from '../utils/tripStaging';
import { forgetChecklistCache, seedChecklistCache } from '../repositories/ChecklistStore';
import { OfflineTripRepository } from '../repositories/OfflineTripRepository';

import { syncQueue } from './SyncQueue';
import { SyncManager, isSyncableEntityType } from './SyncManager';

describe('Единственный канал записи: граница владельцев', () => {
  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.trips.clear();
    vi.clearAllMocks();
    staging.entries.length = 0;
    net.online = true;
    forgetChecklistCache('t1');
    seedChecklistCache('t1', new Set());
  });

  it('«взято» и факт идут СВОИМ путём и НЕ ставят задачу в SyncQueue', async () => {
    // Если бы tripStaging ещё и enqueue-ил задачу, одна правка уехала бы дважды:
    // сразу (PUT набора) и потом из очереди — и порядок между ними был бы случайным.
    setBought('t1', new Set(['12@5000']));
    setActualQty('t1', '12', { amount: 2, unit: 'кг' });
    await flushBoughtPuts('t1');
    await flushActualQtyPuts('t1');

    expect(await syncQueue.getAll()).toHaveLength(0);
    expect(staging.entries.filter(e => e.method === 'PUT').map(e => e.path).sort()).toEqual([
      '/trips/t1/checklist-actual-qty',
      '/trips/t1/checklist-bought',
    ]);
  });

  it('репозиторий каталога ставит задачу в SyncQueue (единственный канал для похода)', async () => {
    const repo = new OfflineTripRepository();
    await repo.save({
      id: 't1', userId: 'u1', name: 'Поход', startDate: '2026-12-01', endDate: '2026-12-03',
      defaultPeople: 2, createdAt: '', updatedAt: '', syncStatus: 'synced',
    });
    const queued = await syncQueue.getAll();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ entityType: 'trip', entityId: 't1', action: 'update' });
    // и наружу пока НИЧЕГО не ушло: отправка — ответственность SyncManager
    expect(staging.entries).toHaveLength(0);
  });

  it('SyncManager обслуживает только типá из карты; остальное не шлёт наугад', async () => {
    // Это и есть «владелец адресов»: неизвестный тип не порождает запрос.
    expect(isSyncableEntityType('checklist')).toBe(true);
    expect(isSyncableEntityType('shopping')).toBe(true);
    expect(isSyncableEntityType('unknown-entity')).toBe(false);

    await syncQueue.enqueue({ entityType: 'product', entityId: '1', action: 'update', payload: {} });
    const manager = new SyncManager();
    const result = await manager.forceSync();
    expect(result.sent).toBe(1);
    expect(staging.entries).toEqual([{ method: 'PUT', path: '/admin/ingredients/1' }]);
  });

  it('порядок правок внутри похода сохраняется (очередь, а не «кто первый ответил»)', async () => {
    // До фикса timestamp был Date.now(): две правки в одну миллисекунду
    // склеивались в произвольном порядке.
    // k1717: три правки ОДНОГО ключа теперь схлопываются в один элемент
    // (последняя побеждает), поэтому порядок проверяется на разных адресах
    // одного похода.
    await syncQueue.enqueue({ entityType: 'amountOverride', entityId: 't9/640', action: 'update', payload: { step: 1 } });
    await syncQueue.enqueue({ entityType: 'amountOverride', entityId: 't9/641', action: 'update', payload: { step: 2 } });
    await syncQueue.enqueue({ entityType: 'amountOverride', entityId: 't9/642', action: 'update', payload: { step: 3 } });
    const manager = new SyncManager();
    await manager.forceSync();
    const bodies = (vi.mocked((await import('../api/client')).api.put).mock.calls as unknown[][])
      .map(c => (c[1] as { step: number }).step);
    expect(bodies).toEqual([1, 2, 3]);
  });
});
