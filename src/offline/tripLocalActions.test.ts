/// <reference types="vitest/globals" />
/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory fake cache/queue */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const queue: any[] = [];
const enqueue = vi.fn(async (i: any) => { queue.push({ ...i, id: `q${queue.length + 1}` }); });
const remove = vi.fn(async (id: string) => { const i = queue.findIndex(q => q.id === id); if (i >= 0) queue.splice(i, 1); });
let cached: any = null;

vi.mock('../sync/SyncQueue', () => ({
  syncQueue: {
    enqueue: (i: any) => enqueue(i),
    getAll: async () => queue.map(q => ({ ...q })),
    remove: (id: string) => remove(id),
    updatePayload: async (id: string, payload: any) => { const q = queue.find(x => x.id === id); if (q) q.payload = payload; },
  },
}));
vi.mock('./tripDetailCache', () => ({
  readCachedTripDetail: () => cached ? { bundle: JSON.parse(JSON.stringify(cached)), at: 0 } : null,
  cacheTripDetail: (_id: string, b: any) => { cached = JSON.parse(JSON.stringify(b)); },
}));

import { createLocalMeal, deleteLocalMeal, createLocalManualItem, deleteLocalManualItem, isTempMealId, remapTripLocalId, updateLocalMeal } from './tripLocalActions';

const recipe = { id: 'r1', name: 'Плов', mealType: 'LUNCH', baseServings: 1, source: 'MANUAL', ingredients: [], createdAt: 'x' } as any;

beforeEach(() => {
  queue.length = 0; enqueue.mockClear(); remove.mockClear();
  cached = { trip: { id: 't1', days: [{ id: 'd1', tripId: 't1', dayDate: '2026-07-15', meals: [] }] }, manualItems: [] };
});

describe('k941 — локальные офлайн-действия похода', () => {
  it('создание приёма: временный id, виден в кэше, одна запись в очереди', async () => {
    const meal = await createLocalMeal({ tripId: 't1', dayId: 'd1', mealType: 'LUNCH', recipe });
    expect(isTempMealId(meal.id)).toBe(true);
    expect(cached.trip.days[0].meals).toHaveLength(1);
    expect(cached.trip.days[0].meals[0]).toMatchObject({ id: meal.id, recipeId: 'r1' });
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ entityType: 'meal', action: 'create', entityId: 't1/d1' });
  });

  it('создание → удаление до синка: черновик снимается, дубля/delete не остаётся', async () => {
    const meal = await createLocalMeal({ tripId: 't1', dayId: 'd1', mealType: 'LUNCH', recipe });
    await deleteLocalMeal('t1', 'd1', meal.id);
    expect(queue).toHaveLength(0);
    expect(cached.trip.days[0].meals).toHaveLength(0);
  });

  it('удаление серверного приёма офлайн: локально убран, delete в очереди с вложенным адресом', async () => {
    cached.trip.days[0].meals = [{ id: 'm1', tripDayId: 'd1', mealType: 'LUNCH', recipeId: 'r1', sortOrder: 0 }];
    await deleteLocalMeal('t1', 'd1', 'm1');
    expect(cached.trip.days[0].meals).toHaveLength(0);
    expect(queue[0]).toMatchObject({ entityType: 'meal', action: 'delete', entityId: 't1/d1/m1' });
  });

  it('ручная позиция: создание и удаление локально + очередь manual', async () => {
    const item = await createLocalManualItem({ tripId: 't1', item: {
      dayId: 'd1', ingredientId: 'p1', ingredientName: 'Сахар', unit: 'KG', amount: 1,
    } });
    expect(cached.manualItems).toHaveLength(1);
    expect(queue[0]).toMatchObject({ entityType: 'manual', action: 'create', entityId: 't1' });
    await deleteLocalManualItem('t1', item.id);
    expect(cached.manualItems).toHaveLength(0);
    expect(queue).toHaveLength(0);
  });

  it('после синка временный id заменяется серверным (кэш + payload очереди)', async () => {
    const meal = await createLocalMeal({ tripId: 't1', dayId: 'd1', mealType: 'LUNCH', recipe });
    await remapTripLocalId('t1', meal.id, 'srv-1');
    expect(cached.trip.days[0].meals[0].id).toBe('srv-1');
    expect(queue[0].payload.mealId).toBe('srv-1');
  });

  it('офлайн-правка приёма: кэш изменён, очередь meal/update с вложенным адресом', async () => {
    cached.trip.days[0].meals = [{ id: 'm1', tripDayId: 'd1', mealType: 'LUNCH', recipeId: 'r1', sortOrder: 0 }];
    await updateLocalMeal({ tripId: 't1', dayId: 'd1', mealId: 'm1', patch: { mealType: 'DINNER' } });
    expect(cached.trip.days[0].meals[0].mealType).toBe('DINNER');
    expect(queue[0]).toMatchObject({ entityType: 'meal', action: 'update', entityId: 't1/d1/m1' });
  });

  it('каждое новое действие получает свой id/ключ (без дублей)', async () => {
    const a = await createLocalMeal({ tripId: 't1', dayId: 'd1', mealType: 'LUNCH', recipe });
    const b = await createLocalMeal({ tripId: 't1', dayId: 'd1', mealType: 'DINNER', recipe });
    expect(a.id).not.toBe(b.id);
    expect(queue).toHaveLength(2);
    expect(cached.trip.days[0].meals).toHaveLength(2);
  });
});
