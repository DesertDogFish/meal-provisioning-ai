import 'fake-indexeddb/auto';
/**
 * k388 (05.12.2026): состав приёма офлайн — очередь → Dexie → досылка.
 *
 * Проверяется весь путь записи без сети и «возврата сети» БЕЗ моков очереди
 * (fake-indexeddb + настоящие SyncQueue/SyncManager); мокаются только
 * транспорт (`api`) и `networkMonitor`:
 *
 *  1. правка состава офлайн → элемент очереди с тем же телом PUT + пометка похода;
 *  2. повторная правка того же приёма склеивается (последняя затирает прежнюю);
 *  3. закупка («взято») офлайн → Dexie checklistBought;
 *  4. «сеть вернулась» → очередь пуста, PUT ушёл на адрес composition,
 *     «взято» лежит в Dexie;
 *  5. пометка похода снимается последней — когда у похода нет других правок.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: false }));

vi.mock('../sync/NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

import { db } from '../db/indexedDb';
import { api } from '../api/client';
import { syncQueue } from '../sync/SyncQueue';
import { SyncManager, compositionOfflineEntityId } from '../sync/SyncManager';
import { enqueueCompositionWrite } from '../components/mealCompositionOffline';
import { setBought } from '../utils/tripStaging';
import { ChecklistRepository } from '../repositories/ChecklistRepository';
import type { CompositionPutRequest, CompositionResponse } from '../api/client';

const TRIP = 't1';
const MEAL = 'm1';

function localSnapshot(over: Partial<CompositionResponse> = {}): CompositionResponse {
  return {
    mealId: MEAL,
    dayDate: '2026-12-05',
    mealType: 'LUNCH',
    people: 4,
    baseServings: 2,
    recipeId: 'rec1',
    recipeName: 'Каша гречневая',
    items: [
      {
        ingredientId: '1', name: 'Гречка', unit: 'KG', packSize: null, pieceWeightG: null,
        kcalPer100g: 350, baseAmountPerServing: 0.2, derivedAmount: 0.4,
        effectiveAmount: 0.6, state: 'SCALED', ratio: 1.5, substitutedFrom: null, kcalTotal: 2100,
      },
    ],
    substitutions: [],
    totals: { kcal: 2100, weightGrams: 600, plannedCost: 100 },
    ...over,
  };
}

const body: CompositionPutRequest = {
  items: [{ ingredientId: '1', state: 'SCALED', ratio: 1.5 }],
  substitutions: [],
};

/** «Взято» пишется в Dexie асинхронно (кэш памяти обновляется сразу). */
async function waitedBought(): Promise<void> {
  await vi.waitFor(async () => {
    expect(await ChecklistRepository.loadBought(TRIP)).toEqual(new Set(['1@400']));
  });
}

/** Вызовы PUT, принадлежащие составу приёма (сеть набора «взято» — не наш путь). */
function compositionPuts() {
  return vi.mocked(api.put).mock.calls
    .filter(([path]) => String(path).includes('/composition'))
    .map(([path, payload]) => [path, payload]);
}

describe('k388 — состав приёма офлайн и закупка', () => {
  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.compositionCache.clear();
    await db.checklistBought.clear();
    await db.checklistActual.clear();
    await db.dirtyFlags.clear();
    vi.clearAllMocks();
    net.online = false;
    vi.mocked(api.put).mockResolvedValue({ mealId: MEAL } as never);
    vi.mocked(api.get).mockResolvedValue([] as never);
  });

  it('правка состава офлайн → в очередь (то же тело PUT) + пометка похода, сеть не дёргали', async () => {
    await enqueueCompositionWrite({ tripId: TRIP, mealId: MEAL, body, local: localSnapshot() });

    const queued = await syncQueue.getAll();
    const edit = queued.find((i) => i.entityId === `${TRIP}/${MEAL}`);
    const mark = queued.find((i) => i.entityId === compositionOfflineEntityId(TRIP));

    expect(edit).toBeDefined();
    expect(edit?.entityType).toBe('composition');
    expect(edit?.action).toBe('update');
    expect(edit?.payload).toEqual(body); // ровно тело PUT composition
    expect(mark).toBeDefined();
    expect(mark?.entityType).toBe('composition');
    expect(api.put).not.toHaveBeenCalled(); // офлайн ничего не отправляли

    // снимок запомнен — иначе офлайн-состав нечем показать
    const row = await db.compositionCache.get(TRIP);
    expect(row?.snapshot[`${TRIP}/${MEAL}`]).toMatchObject({ mealId: MEAL });
  });

  it('вторая правка того же приёма офлайн заменяет первую (PUT — полный снимок)', async () => {
    await enqueueCompositionWrite({ tripId: TRIP, mealId: MEAL, body, local: localSnapshot() });
    const second: CompositionPutRequest = {
      items: [{ ingredientId: '1', state: 'EXCLUDED' }],
      substitutions: [],
    };
    await enqueueCompositionWrite({
      tripId: TRIP, mealId: MEAL, body: second,
      local: localSnapshot({ items: [], totals: { kcal: 0, weightGrams: 0, plannedCost: 0 } }),
    });

    const edits = (await syncQueue.getAll()).filter((i) => i.entityId === `${TRIP}/${MEAL}`);
    // Правки копятся как есть (PUT — полный снимок), но на досылку уходит
    // ТОЛЬКО последняя: устаревший снимок откатил бы новый.
    expect(edits.length).toBeGreaterThanOrEqual(1);
    expect(edits[edits.length - 1].payload).toEqual(second);

    net.online = true;
    await new SyncManager().forceSync();
    const puts = compositionPuts();
    expect(puts).toHaveLength(1);
    expect(puts[0]).toEqual([`/trips/${TRIP}/meals/${MEAL}/composition`, second]);
  });

  it('«взято» офлайн → Dexie (checklistBought), без сети', async () => {
    setBought(TRIP, new Set(['1@400']));
    await waitedBought();
    const rows = await db.checklistBought.where('tripId').equals(TRIP).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tripId: TRIP, key: '1@400', taken: true });
  });

  it('«возврат сети» → SyncManager досылает состав, очередь пустеет, «взято» уже в Dexie', async () => {
    await enqueueCompositionWrite({ tripId: TRIP, mealId: MEAL, body, local: localSnapshot() });
    setBought(TRIP, new Set(['1@400']));
    await waitedBought();
    expect((await syncQueue.getAll()).length).toBe(2);

    net.online = true;
    const result = await new SyncManager().forceSync();

    // элемент правки ушёл по адресу composition с тем же телом
    const puts = compositionPuts();
    expect(puts).toHaveLength(1);
    expect(puts[0]).toEqual([`/trips/${TRIP}/meals/${MEAL}/composition`, body]);
    expect((await syncQueue.getAll()).map((i) => [i.entityId, i.lastError])).toEqual([]);
    expect(result.sent).toBeGreaterThanOrEqual(1);
    expect(result).toMatchObject({ skipped: false, failed: 0 });
    expect(await syncQueue.getAll()).toHaveLength(0);
    // закупка на месте — досылка состава её не тронула
    expect(await ChecklistRepository.loadBought(TRIP)).toEqual(new Set(['1@400']));
  });

  it('пометка похода остаётся, пока правка состава не дослана (сорвалась — снимок не «чистый»)', async () => {
    await enqueueCompositionWrite({ tripId: TRIP, mealId: MEAL, body, local: localSnapshot() });
    // сервер пятисотит на составе: правка остаётся в очереди
    vi.mocked(api.put).mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }));
    net.online = true;

    await new SyncManager().forceSync();

    const left = await syncQueue.getAll();
    // правка на месте с причиной, пометка НЕ снята: серверный снимок ещё не
    // содержит этой правки, и UI не должен считать состав «серверным»
    const edit = left.find((i) => i.entityId === `${TRIP}/${MEAL}`);
    expect(edit?.lastError).toContain('500');
    expect(left.map((i) => i.entityId)).toContain(compositionOfflineEntityId(TRIP));
  });

  it('пометка похода снимается, когда все правки состава досланы', async () => {
    await enqueueCompositionWrite({ tripId: TRIP, mealId: MEAL, body, local: localSnapshot() });
    await enqueueCompositionWrite({ tripId: TRIP, mealId: 'm2', body, local: localSnapshot({ mealId: 'm2' }) });
    net.online = true;

    await new SyncManager().forceSync();

    expect(await syncQueue.getAll()).toHaveLength(0);
  });
});
