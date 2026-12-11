import { describe, it, expect, beforeEach, vi } from 'vitest';

import { db } from '../db/indexedDb';
import { syncQueue } from '../sync/SyncQueue';
import {
  loadActualPrices, loadExcluded, saveActualPrice, setExcluded,
} from '../utils/tripStaging';
import { getServerBought } from '../api/checklist';
import type { SyncQueueItem } from '../db/schema';
import type { Recipe } from '../types';

import { enqueueTripEdit } from './tripEditsOffline';
import {
  readAmountOverridesLocal, readChecksGrandLocal, saveAmountOverrideLocal, saveChecksGrandLocal,
} from './tripEditStaging';
import { cacheTripDetail, readCachedTripDetail } from './tripDetailCache';
import { rollbackQueuedEdit } from './tripEditRollback';
import { createLocalMeal } from './tripLocalActions';

/**
 * k1686: «Снять» = откат локальной правки. Проверяем, что после снятия записи
 * очереди локальное состояние возвращается к серверному источнику, а не висит
 * «фантомом» (дефект аудита k1017).
 */

vi.mock('../api/checklist', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/checklist')>();
  return {
    ...actual,
    getServerBought: vi.fn(async () => []),
    syncServerBought: vi.fn(async () => ({ ok: true, sent: 0, rejected: [] })),
  };
});

vi.mock('../api/checklistActual', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/checklistActual')>();
  return {
    ...actual,
    getServerActualQty: vi.fn(async () => []),
    syncServerActualQty: vi.fn(async () => ({ ok: true, sent: 0, rejected: [] })),
  };
});

const TRIP = '37';
const DAY = 'd1';

async function queuedLast(): Promise<SyncQueueItem> {
  const all = await syncQueue.getAll();
  return all[all.length - 1];
}

beforeEach(async () => {
  await db.syncQueue.clear();
  await db.syncBase.clear();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('rollbackQueuedEdit: локальная правка откатывается вместе с очередью', () => {
  it('количество: стейдж позиции очищен, запись снята', async () => {
    saveAmountOverrideLocal(TRIP, '640', 2.5);
    await enqueueTripEdit('amountOverride', `${TRIP}/640`, 'update', { amount: 2.5 });

    const result = await rollbackQueuedEdit(await queuedLast());

    expect(result).toEqual({ rolledBack: true, tripId: TRIP });
    expect(readAmountOverridesLocal(TRIP)).toEqual({});
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('количество: откат одной позиции не трогает другую', async () => {
    saveAmountOverrideLocal(TRIP, '640', 2.5);
    saveAmountOverrideLocal(TRIP, '641', 1.5);
    await enqueueTripEdit('amountOverride', `${TRIP}/640`, 'update', { amount: 2.5 });
    await enqueueTripEdit('amountOverride', `${TRIP}/641`, 'update', { amount: 1.5 });

    const items = await syncQueue.getAll();
    await rollbackQueuedEdit(items.find((i) => i.entityId === `${TRIP}/640`)!);

    expect(readAmountOverridesLocal(TRIP)).toEqual({ '641': 1.5 });
    expect((await syncQueue.getAll()).map((i) => i.entityId)).toEqual([`${TRIP}/641`]);
  });

  it('общая сумма чека: локальное значение снято', async () => {
    saveChecksGrandLocal(TRIP, 5000);
    await enqueueTripEdit('checksGrand', TRIP, 'update', { amount: 5000 });

    await rollbackQueuedEdit(await queuedLast());

    expect(readChecksGrandLocal(TRIP)).toBeNull();
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('чек по позиции: цена убрана из стейджа', async () => {
    saveActualPrice(TRIP, '641', { price: 10, total: 100 });
    await enqueueTripEdit('priceOverride', `${TRIP}/641`, 'update', { actualPrice: 10 });

    await rollbackQueuedEdit(await queuedLast());

    expect(loadActualPrices(TRIP)).toEqual({});
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('исключения: локальный набор очищен (серверный смержится при загрузке)', async () => {
    setExcluded(TRIP, new Set(['640']));
    await enqueueTripEdit('shopping', TRIP, 'update', { items: [{ ingredientId: 640, dayDate: null }] });

    await rollbackQueuedEdit(await queuedLast());

    expect(loadExcluded(TRIP).size).toBe(0);
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('«взято»/факт, последняя запись: снята и серверный набор перечитан', async () => {
    await syncQueue.enqueue({ entityType: 'checklist', entityId: TRIP, action: 'update', payload: { items: [] } });

    const result = await rollbackQueuedEdit(await queuedLast());

    expect(result.rolledBack).toBe(true);
    expect(await syncQueue.getAll()).toHaveLength(0);
    expect(getServerBought).toHaveBeenCalledWith(TRIP);
  });

  it('«взято»/факт, есть другие записи: снимаем только эту, набор не перечитываем', async () => {
    await syncQueue.enqueue({ entityType: 'checklist', entityId: TRIP, action: 'update', payload: { items: [] } });
    // k1717: повтор того же ключа схлопывается в один элемент, поэтому
    // «другая запись по этому походу» — запись другого действия.
    await syncQueue.enqueue({ entityType: 'checklist', entityId: TRIP, action: 'delete', payload: { items: [] } });

    const result = await rollbackQueuedEdit(await queuedLast());

    // Набор «взято» — один на поход: перечитывание затёрло бы оставшуюся правку.
    expect(result.rolledBack).toBe(false);
    expect(await syncQueue.getAll()).toHaveLength(1);
    expect(getServerBought).not.toHaveBeenCalled();
  });

  it('офлайн-создание приёма: временный приём убран из кэша и очереди', async () => {
    cacheTripDetail(TRIP, {
      trip: { id: TRIP, name: 't', days: [{ id: DAY, dayDate: '2026-12-11', meals: [] }] },
    } as never);
    const meal = await createLocalMeal({
      tripId: TRIP, dayId: DAY, mealType: 'BREAKFAST', recipe: { id: 'r1', name: 'Каша' } as Recipe,
    });
    expect(readCachedTripDetail(TRIP)?.bundle.trip.days?.[0]?.meals).toHaveLength(1);

    const item = (await syncQueue.getAll()).find((i) => String(i.payload?.mealId) === meal.id)!;
    await rollbackQueuedEdit(item);

    expect(readCachedTripDetail(TRIP)?.bundle.trip.days?.[0]?.meals).toHaveLength(0);
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('запись без локального стейджа (правка серверного приёма) снимается, но не «откатывается»', async () => {
    await syncQueue.enqueue({
      entityType: 'meal', entityId: `${TRIP}/${DAY}/m1`, action: 'update', payload: { mealId: 'm1' },
    });

    const result = await rollbackQueuedEdit(await queuedLast());

    expect(result.rolledBack).toBe(false);
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('не-походная сущность (продукт) не получает tripId', async () => {
    await syncQueue.enqueue({ entityType: 'product', entityId: 'p1', action: 'update', payload: {} });

    const result = await rollbackQueuedEdit(await queuedLast());

    expect(result).toEqual({ rolledBack: false, tripId: undefined });
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('поход (trip): запись снимается, но локального стейджа у неё нет', async () => {
    await syncQueue.enqueue({ entityType: 'trip', entityId: TRIP, action: 'update', payload: { name: 'x' } });

    const result = await rollbackQueuedEdit(await queuedLast());

    expect(result).toEqual({ rolledBack: false, tripId: TRIP });
    expect(await syncQueue.getAll()).toHaveLength(0);
  });
});
