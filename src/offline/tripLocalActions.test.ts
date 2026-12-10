/// <reference types="vitest/globals" />
/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory fake cache/queue */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const queue: any[] = [];
const enqueue = vi.fn(async (i: any) => { queue.push({ ...i, id: `q${queue.length + 1}` }); });
const remove = vi.fn(async (id: string) => { const i = queue.findIndex(q => q.id === id); if (i >= 0) queue.splice(i, 1); });
const updateEntityId = vi.fn(async (id: string, entityId: string) => {
  const q = queue.find(x => x.id === id);
  if (q) q.entityId = entityId;
});
let cached: any = null;

vi.mock('../sync/SyncQueue', () => ({
  syncQueue: {
    enqueue: (i: any) => enqueue(i),
    getAll: async () => queue.map(q => ({ ...q })),
    remove: (id: string) => remove(id),
    updatePayload: async (id: string, payload: any) => { const q = queue.find(x => x.id === id); if (q) q.payload = payload; },
    updateEntityId: (id: string, entityId: string) => updateEntityId(id, entityId),
  },
}));
vi.mock('./tripDetailCache', () => ({
  readCachedTripDetail: () => cached ? { bundle: JSON.parse(JSON.stringify(cached)), at: 0 } : null,
  cacheTripDetail: (_id: string, b: any) => { cached = JSON.parse(JSON.stringify(b)); },
}));

import { db } from '../db/indexedDb';
import { compositionScope, getBase, rememberBase } from '../sync/syncBase';
import { syncQueue } from '../sync/SyncQueue';

import { createLocalMeal, deleteLocalMeal, createLocalManualItem, deleteLocalManualItem, isTempMealId, remapTripLocalId, updateLocalMeal } from './tripLocalActions';

/* --- фикстуры: свои id и данные, один раз названы и переиспользуются --- */

const TRIP_ID = 't1';
const DAY_ID = 'd1';
const RECIPE_ID = 'r1';
/** Серверный id приёма в кэше (приём уже существует на сервере). */
const SERVER_MEAL_ID = 'm1';
/** Id продукта ручной позиции. */
const MANUAL_INGREDIENT_ID = 'p1';
/** Id, который сервер выдаёт вместо временного после синка. */
const REAL_ID = 'srv-1';

function makeRecipe(over: Record<string, unknown> = {}): any {
  return {
    id: RECIPE_ID, name: 'Плов', mealType: 'LUNCH', baseServings: 1,
    source: 'MANUAL', ingredients: [], createdAt: 'x', ...over,
  };
}

function makeMeal(over: Record<string, unknown> = {}): any {
  return {
    id: SERVER_MEAL_ID, tripDayId: DAY_ID, mealType: 'LUNCH', recipeId: RECIPE_ID,
    sortOrder: 0, ...over,
  };
}

function makeManualItem(over: Record<string, unknown> = {}): any {
  return {
    dayId: DAY_ID, ingredientId: MANUAL_INGREDIENT_ID, ingredientName: 'Сахар',
    unit: 'KG', amount: 1, ...over,
  };
}

/** Кэш похода: ровно один день и (по умолчанию) пустые приёмы/ручные позиции. */
function useCachedTrip(meals: any[] = [], manualItems: any[] = []): void {
  cached = {
    trip: { id: TRIP_ID, days: [{ id: DAY_ID, tripId: TRIP_ID, dayDate: '2026-07-15', meals }] },
    manualItems,
  };
}

const recipe = makeRecipe();

beforeEach(async () => {
  queue.length = 0; enqueue.mockClear(); remove.mockClear(); updateEntityId.mockClear();
  useCachedTrip();
  await db.syncBase.clear();
  await db.syncQueue.clear();
});

describe('k941 — локальные офлайн-действия похода', () => {
  it('создание приёма: временный id, виден в кэше, одна запись в очереди', async () => {
    const meal = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'LUNCH', recipe });
    expect(isTempMealId(meal.id)).toBe(true);
    expect(cached.trip.days[0].meals).toHaveLength(1);
    expect(cached.trip.days[0].meals[0]).toMatchObject({ id: meal.id, recipeId: RECIPE_ID });
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ entityType: 'meal', action: 'create', entityId: `${TRIP_ID}/${DAY_ID}` });
  });

  it('создание → удаление до синка: черновик снимается, дубля/delete не остаётся', async () => {
    const meal = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'LUNCH', recipe });
    await deleteLocalMeal(TRIP_ID, DAY_ID, meal.id);
    expect(queue).toHaveLength(0);
    expect(cached.trip.days[0].meals).toHaveLength(0);
  });

  it('удаление серверного приёма офлайн: локально убран, delete в очереди с вложенным адресом', async () => {
    useCachedTrip([makeMeal()]);
    await deleteLocalMeal(TRIP_ID, DAY_ID, SERVER_MEAL_ID);
    expect(cached.trip.days[0].meals).toHaveLength(0);
    expect(queue[0]).toMatchObject({
      entityType: 'meal', action: 'delete', entityId: `${TRIP_ID}/${DAY_ID}/${SERVER_MEAL_ID}`,
    });
  });

  it('ручная позиция: создание и удаление локально + очередь manual', async () => {
    const item = await createLocalManualItem({ tripId: TRIP_ID, item: makeManualItem() });
    expect(cached.manualItems).toHaveLength(1);
    expect(queue[0]).toMatchObject({ entityType: 'manual', action: 'create', entityId: TRIP_ID });
    await deleteLocalManualItem(TRIP_ID, item.id);
    expect(cached.manualItems).toHaveLength(0);
    expect(queue).toHaveLength(0);
  });

  it('после синка временный id заменяется серверным (кэш + payload очереди)', async () => {
    const meal = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'LUNCH', recipe });
    await remapTripLocalId(TRIP_ID, meal.id, REAL_ID);
    expect(cached.trip.days[0].meals[0].id).toBe(REAL_ID);
    expect(queue[0].payload.mealId).toBe(REAL_ID);
  });

  it('офлайн-правка приёма: кэш изменён, очередь meal/update с вложенным адресом', async () => {
    useCachedTrip([makeMeal()]);
    await updateLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealId: SERVER_MEAL_ID, patch: { mealType: 'DINNER' } });
    expect(cached.trip.days[0].meals[0].mealType).toBe('DINNER');
    expect(queue[0]).toMatchObject({
      entityType: 'meal', action: 'update', entityId: `${TRIP_ID}/${DAY_ID}/${SERVER_MEAL_ID}`,
    });
  });

  it('шаг 7: remap правит entityId очереди И scope базы слияния', async () => {
    const meal = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'LUNCH', recipe });
    const oldScope = compositionScope(TRIP_ID, meal.id);
    const newScope = compositionScope(TRIP_ID, REAL_ID);
    await syncQueue.enqueue({ entityType: 'composition', entityId: `${TRIP_ID}/${meal.id}`, action: 'update', payload: { items: [] } });
    await rememberBase(oldScope, { v: 'base' });

    await remapTripLocalId(TRIP_ID, meal.id, REAL_ID);

    expect(cached.trip.days[0].meals[0].id).toBe(REAL_ID);
    expect(queue[0].payload.mealId).toBe(REAL_ID);
    expect(queue[1].entityId).toBe(`${TRIP_ID}/${REAL_ID}`);
    expect(await getBase(oldScope)).toBeNull();
    expect((await getBase(newScope))?.data).toEqual({ v: 'base' });
  });

  it('шаг 7: правка типа временного приёма вливается в create (один элемент, без update)', async () => {
    const meal = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'LUNCH', recipe });

    await updateLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealId: meal.id, patch: { mealType: 'DINNER' } });

    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ entityType: 'meal', action: 'create' });
    expect(queue[0].payload).toMatchObject({ mealId: meal.id, mealType: 'DINNER', recipeId: RECIPE_ID });
    expect(cached.trip.days[0].meals[0].mealType).toBe('DINNER');
  });

  it('шаг 7: удаление временного приёма снимает create+update и базу слияния', async () => {
    const meal = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'LUNCH', recipe });
    await updateLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealId: meal.id, patch: { mealType: 'DINNER' } });
    await syncQueue.enqueue({ entityType: 'meal', entityId: `${TRIP_ID}/${DAY_ID}/${meal.id}`, action: 'update', payload: { mealId: meal.id, sortOrder: 1 } });
    const scope = compositionScope(TRIP_ID, meal.id);
    await rememberBase(scope, { v: 1 });

    await deleteLocalMeal(TRIP_ID, DAY_ID, meal.id);

    expect(queue).toHaveLength(0);
    expect(await getBase(scope)).toBeNull();
    expect(cached.trip.days[0].meals).toHaveLength(0);
  });

  it('каждое новое действие получает свой id/ключ (без дублей)', async () => {
    const a = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'LUNCH', recipe });
    const b = await createLocalMeal({ tripId: TRIP_ID, dayId: DAY_ID, mealType: 'DINNER', recipe });
    expect(a.id).not.toBe(b.id);
    expect(queue).toHaveLength(2);
    expect(cached.trip.days[0].meals).toHaveLength(2);
  });
});
