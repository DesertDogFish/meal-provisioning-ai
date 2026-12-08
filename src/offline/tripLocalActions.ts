import type { MealType, Recipe, Trip, TripMeal } from '../types';
import type { TripManualItem } from '../api/tripManualItems';
import { syncQueue } from '../sync/SyncQueue';

import { cacheTripDetail, readCachedTripDetail } from './tripDetailCache';

export const TEMP_MEAL_PREFIX = 'local-meal-';
export const TEMP_MANUAL_PREFIX = 'local-manual-';

export const isTempMealId = (id: string) => id.startsWith(TEMP_MEAL_PREFIX);
export const isTempManualId = (id: string) => id.startsWith(TEMP_MANUAL_PREFIX);

/** Сетевой сбой (нет HTTP-статуса) — повод применить действие локально. */
export function isNetworkError(err: unknown): boolean {
  const e = err as { status?: number; error?: { status?: number } } | null;
  return (e?.status ?? e?.error?.status) == null;
}

function patchCachedTrip(tripId: string, patch: (trip: Trip) => void): void {
  const cached = readCachedTripDetail(tripId);
  if (!cached) return;
  const trip = JSON.parse(JSON.stringify(cached.bundle.trip)) as Trip;
  patch(trip);
  cacheTripDetail(tripId, { ...cached.bundle, trip });
}

function patchCachedManual(tripId: string, patch: (items: TripManualItem[]) => TripManualItem[]): void {
  const cached = readCachedTripDetail(tripId);
  if (!cached) return;
  cacheTripDetail(tripId, { ...cached.bundle, manualItems: patch(cached.bundle.manualItems ?? []) });
}

/** k941: приём офлайн — временный id, локальная вставка в кэш и очередь. */
export async function createLocalMeal(input: {
  tripId: string;
  dayId: string;
  mealType: MealType;
  recipe: Recipe;
}): Promise<TripMeal> {
  const id = `${TEMP_MEAL_PREFIX}${crypto.randomUUID()}`;
  const meal: TripMeal = {
    id, tripDayId: input.dayId, mealType: input.mealType,
    recipeId: input.recipe.id, recipe: input.recipe, sortOrder: Date.now(),
  };
  await syncQueue.enqueue({
    entityType: 'meal', entityId: `${input.tripId}/${input.dayId}`, action: 'create',
    payload: { mealId: id, mealType: input.mealType, recipeId: input.recipe.id },
  });
  patchCachedTrip(input.tripId, (trip) => {
    const day = trip.days?.find((d) => String(d.id) === String(input.dayId));
    if (day) day.meals = [...(day.meals ?? []), meal];
  });
  return meal;
}

/** k941: удаление приёма офлайн. Временный (ещё не ушедший) — снимаем и очередь. */
export async function deleteLocalMeal(tripId: string, dayId: string, mealId: string): Promise<void> {
  if (isTempMealId(mealId)) {
    const pending = await syncQueue.getAll();
    for (const item of pending) {
      if (item.entityType === 'meal' && item.action === 'create'
          && String(item.payload?.mealId) === mealId) {
        await syncQueue.remove(item.id);
      }
    }
  } else {
    await syncQueue.enqueue({
      entityType: 'meal', entityId: `${tripId}/${dayId}/${mealId}`, action: 'delete',
      payload: { dayId, mealId },
    });
  }
  patchCachedTrip(tripId, (trip) => {
    const day = trip.days?.find((d) => String(d.id) === String(dayId));
    if (day?.meals) day.meals = day.meals.filter((m) => String(m.id) !== String(mealId));
  });
}

/** k941: ручная позиция офлайн — локальная запись + очередь manual/create. */
export async function createLocalManualItem(input: {
  tripId: string; item: Omit<TripManualItem, 'id' | 'tripId'>;
}): Promise<TripManualItem> {
  const item: TripManualItem = { ...input.item, id: `${TEMP_MANUAL_PREFIX}${crypto.randomUUID()}`, tripId: input.tripId };
  await syncQueue.enqueue({
    entityType: 'manual', entityId: input.tripId, action: 'create',
    payload: { itemId: item.id, dayId: item.dayId, ingredientId: item.ingredientId, amount: item.amount, note: item.note },
  });
  patchCachedManual(input.tripId, (items) => [...items, item]);
  return item;
}


/** k943: офлайн-правка приёма — локально + очередь meal/update. */
export async function updateLocalMeal(input: {
  tripId: string; dayId: string; mealId: string;
  patch: { mealType?: MealType; recipeId?: string; sortOrder?: number };
}): Promise<void> {
  patchCachedTrip(input.tripId, (trip) => {
    const day = trip.days?.find((d) => String(d.id) === String(input.dayId));
    if (day?.meals) day.meals = day.meals.map((m) => String(m.id) === String(input.mealId) ? { ...m, ...input.patch } : m);
  });
  await syncQueue.enqueue({
    entityType: 'meal', entityId: `${input.tripId}/${input.dayId}/${input.mealId}`,
    action: 'update', payload: { ...input.patch, mealId: input.mealId },
  });
}

/** Рекурсивная замена temp-id в payload очереди/снимке. */
function replaceDeep(value: unknown, from: string, to: string): { value: unknown; changed: boolean } {
  if (value === from) return { value: to, changed: true };
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((v) => { const r = replaceDeep(v, from, to); changed ||= r.changed; return r.value; });
    return { value: next, changed };
  }
  if (value && typeof value === 'object') {
    let changed = false;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const r = replaceDeep(v, from, to); changed ||= r.changed; next[k] = r.value;
    }
    return { value: next, changed };
  }
  return { value, changed: false };
}

/** k941: временный id приёма/позиции → серверный во всех локальных ссылках. */
export async function remapTripLocalId(tripId: string, tempId: string, realId: string): Promise<void> {
  if (!tempId || !realId || tempId === realId) return;
  patchCachedTrip(tripId, (trip) => {
    for (const day of trip.days ?? []) {
      day.meals = (day.meals ?? []).map((m) => String(m.id) === tempId ? { ...m, id: realId } : m);
    }
  });
  patchCachedManual(tripId, (items) => items.map((i) => String(i.id) === tempId ? { ...i, id: realId } : i));
  const pending = await syncQueue.getAll();
  for (const item of pending) {
    const r = replaceDeep(item.payload, tempId, realId);
    if (r.changed) await syncQueue.updatePayload(item.id, r.value as Record<string, unknown>);
  }
}

export async function deleteLocalManualItem(tripId: string, itemId: string): Promise<void> {
  if (isTempManualId(itemId)) {
    const pending = await syncQueue.getAll();
    for (const item of pending) {
      if (item.entityType === 'manual' && item.action === 'create'
          && String(item.payload?.itemId) === itemId) {
        await syncQueue.remove(item.id);
      }
    }
  } else {
    await syncQueue.enqueue({
      entityType: 'manual', entityId: `${tripId}/${itemId}`, action: 'delete', payload: { itemId },
    });
  }
  patchCachedManual(tripId, (items) => items.filter((i) => String(i.id) !== String(itemId)));
}
