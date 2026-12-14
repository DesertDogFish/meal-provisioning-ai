/**
 * k3059 (§7а): синк-клиент переноса/порядка в меню похода.
 *
 * Проверяется эффект: локальная копия похода/ручных позиций переставляется
 * сразу, в очередь уходит элемент action='move' с телом контракта
 * (`{dayId, position}` / `{tripDayId, position}`), служебные from* на сервер не
 * идут, а неудачная постановка откатывает локальную перестановку.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TripManualItem } from '../api/tripManualItems';
import { cacheTripDetail, readCachedTripDetail } from '../offline/tripDetailCache';
import type { Trip } from '../types/tripDetail';

const { enqueue } = vi.hoisted(() => ({ enqueue: vi.fn() }));
vi.mock('./SyncQueue', () => ({ syncQueue: { enqueue } }));

import {
  moveJournalDetail,
  moveManualItemInMenu,
  moveMealInMenu,
  moveRequestBody,
  restoreManualMove,
  restoreMealMove,
} from './tripMenuMove';

const TRIP_ID = 't1';
const DAY_1 = '5';
const DAY_2 = '6';

function fixtureTrip(): Trip {
  return {
    id: TRIP_ID, userId: 'u1', name: 'Поход', startDate: '2026-06-01', endDate: '2026-06-02', defaultPeople: 2,
    days: [
      { id: DAY_1, tripId: TRIP_ID, dayDate: '2026-06-01', meals: [
        { id: 'm1', tripDayId: DAY_1, mealType: 'LUNCH', recipeId: 'r1', sortOrder: 0, position: 0 },
        { id: 'm2', tripDayId: DAY_1, mealType: 'DINNER', recipeId: 'r2', sortOrder: 1, position: 1 },
        { id: 'm3', tripDayId: DAY_1, mealType: 'BREAKFAST', recipeId: 'r3', sortOrder: 2, position: 2 },
      ] },
      { id: DAY_2, tripId: TRIP_ID, dayDate: '2026-06-02', meals: [
        { id: 'm4', tripDayId: DAY_2, mealType: 'LUNCH', recipeId: 'r4', sortOrder: 0, position: 0 },
      ] },
    ],
  };
}

function fixtureManual(): TripManualItem[] {
  return [
    { id: 'i1', tripId: TRIP_ID, dayId: DAY_1, ingredientId: 'p1', ingredientName: 'A', unit: 'PCS', amount: 1, position: 0 },
    { id: 'i2', tripId: TRIP_ID, dayId: DAY_1, ingredientId: 'p2', ingredientName: 'B', unit: 'PCS', amount: 1, position: 1 },
    { id: 'i3', tripId: TRIP_ID, dayId: DAY_2, ingredientId: 'p3', ingredientName: 'C', unit: 'PCS', amount: 1, position: 0 },
  ];
}

function cacheFixture(): void {
  cacheTripDetail(TRIP_ID, {
    trip: fixtureTrip(),
    recipes: [],
    tripRecipes: [],
    prices: [],
    tripEdits: [],
    manualItems: fixtureManual(),
    products: [],
    serverOverrides: {},
  });
}

const cachedTrip = (): Trip => readCachedTripDetail(TRIP_ID)!.bundle.trip;
const cachedManual = (): TripManualItem[] => readCachedTripDetail(TRIP_ID)!.bundle.manualItems;

beforeEach(() => {
  localStorage.clear();
  enqueue.mockReset();
  enqueue.mockResolvedValue(undefined);
  cacheFixture();
});

describe('moveRequestBody: тело PATCH строго по контракту §7а', () => {
  it('блюдо: dayId+position, служебные from* не уходят', () => {
    expect(moveRequestBody('meal', { dayId: DAY_2, position: 2, fromDayId: DAY_1, fromPosition: 0 }))
      .toEqual({ dayId: DAY_2, position: 2 });
  });

  it('ручная позиция: tripDayId+position; null дня - «на весь поход»', () => {
    expect(moveRequestBody('manual', { tripDayId: null, position: 1, fromDayId: DAY_1 }))
      .toEqual({ tripDayId: null, position: 1 });
  });
});

describe('moveJournalDetail: запись журнала синка', () => {
  it('блюдо и продукт читаются словами, а не техническими id', () => {
    expect(moveJournalDetail('meal', 't1/5/m9', { dayId: DAY_2, position: 0 }))
      .toBe('блюдо m9 → день 6, позиция 0');
    expect(moveJournalDetail('manual', 't1/i1', { tripDayId: null, position: 3 }))
      .toBe('продукт i1 → весь поход, позиция 3');
  });
});

describe('moveMealInMenu', () => {
  it('переставляет кэш сразу и ставит в очередь action=move с адресом блюда', async () => {
    await moveMealInMenu({ tripId: TRIP_ID, fromDayId: DAY_1, mealId: 'm1', toDayId: DAY_2, position: 0 });

    const day1 = cachedTrip().days!.find(d => d.id === DAY_1)!;
    const day2 = cachedTrip().days!.find(d => d.id === DAY_2)!;
    expect(day1.meals!.map(m => m.id)).toEqual(['m2', 'm3']);
    expect(day1.meals!.map(m => m.position)).toEqual([0, 1]);
    expect(day2.meals!.map(m => m.id)).toEqual(['m1', 'm4']);
    expect(day2.meals!.map(m => m.position)).toEqual([0, 1]);

    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      entityType: 'meal',
      entityId: `${TRIP_ID}/${DAY_1}/m1`,
      action: 'move',
      payload: { dayId: DAY_2, position: 0, fromDayId: DAY_1, fromPosition: 0 },
    });
  });

  it('неудачная постановка в очередь откатывает локальную перестановку', async () => {
    enqueue.mockRejectedValueOnce(new Error('quota'));

    await expect(moveMealInMenu({ tripId: TRIP_ID, fromDayId: DAY_1, mealId: 'm1', toDayId: DAY_2, position: 0 }))
      .rejects.toThrow('quota');

    expect(cachedTrip().days!.find(d => d.id === DAY_1)!.meals!.map(m => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(cachedTrip().days!.find(d => d.id === DAY_2)!.meals!.map(m => m.id)).toEqual(['m4']);
  });

  it('restoreMealMove возвращает блюдо в прежний день и место', () => {
    restoreMealMove(TRIP_ID, 'm1', DAY_1, 2);

    expect(cachedTrip().days!.find(d => d.id === DAY_1)!.meals!.map(m => m.id)).toEqual(['m2', 'm3', 'm1']);
  });
});

describe('moveManualItemInMenu', () => {
  it('переносит позицию в другой день, плотно нумерует группу и ставит в очередь', async () => {
    await moveManualItemInMenu({ tripId: TRIP_ID, itemId: 'i2', toDayId: DAY_2, position: 0 });

    expect(cachedManual().find(i => i.id === 'i2')).toMatchObject({ dayId: DAY_2, position: 0 });
    expect(cachedManual().find(i => i.id === 'i3')).toMatchObject({ dayId: DAY_2, position: 1 });
    expect(enqueue.mock.calls[0][0]).toMatchObject({
      entityType: 'manual',
      entityId: `${TRIP_ID}/i2`,
      action: 'move',
      payload: { tripDayId: DAY_2, position: 0, fromDayId: DAY_1, fromPosition: 1 },
    });
  });

  it('restoreManualMove возвращает позицию в прежнюю группу', () => {
    restoreManualMove(TRIP_ID, 'i2', DAY_1, 1);

    expect(cachedManual().find(i => i.id === 'i2')).toMatchObject({ dayId: DAY_1, position: 1 });
  });
});
