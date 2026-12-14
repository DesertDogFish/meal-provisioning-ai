import type { MealType, Recipe, Trip, TripMeal } from '../types';
import type { TripManualItem } from '../api/tripManualItems';
import { syncQueue } from '../sync/SyncQueue';
import { clearBaseIfDrained, compositionScope, remapScope } from '../sync/syncBase';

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

/** Локальная правка кэша похода (k3059: переиспользуется переносом меню). */
export function patchCachedTrip(tripId: string, patch: (trip: Trip) => void): void {
  const cached = readCachedTripDetail(tripId);
  if (!cached) return;
  const trip = JSON.parse(JSON.stringify(cached.bundle.trip)) as Trip;
  patch(trip);
  cacheTripDetail(tripId, { ...cached.bundle, trip });
}

/** Локальная правка кэша ручных позиций (k3059: переиспользуется переносом меню). */
export function patchCachedManual(tripId: string, patch: (items: TripManualItem[]) => TripManualItem[]): void {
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
    // k1651 (шаг 7): у черновика в очереди может быть не только create, но и
    // update (правка типа/блюда до синка) и composition-правка состава того же
    // временного приёма. Снимаем всё: после удаления приёма они бессмысленны.
    await dropPendingForTemp(mealId, ['meal', 'composition']);
  } else {
    await syncQueue.enqueue({
      entityType: 'meal', entityId: `${tripId}/${dayId}/${mealId}`, action: 'delete',
      payload: { dayId, mealId },
    });
  }
  // База слияния состава для этого приёма больше не нужна (если по нему не
  // осталось других недосланных правок — это решает clearBaseIfDrained).
  await clearBaseIfDrained(compositionScope(tripId, mealId));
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
  if (isTempMealId(input.mealId)) {
    // k1651 (шаг 7): у временного приёма ещё нет серверного id, отдельный
    // update ушёл бы на `local-meal-…` → 404. Правка вливается в ожидающий
    // create и уходит вместе с ним одним запросом.
    const pending = await syncQueue.getAll();
    const create = pending.find((item) => item.entityType === 'meal' && item.action === 'create'
      && String(item.payload?.mealId) === input.mealId);
    if (create) {
      // Это правка человека поверх ещё не отправленного создания: время
      // правки элемента должно стать свежим (touch), иначе SyncManager
      // посчитает элемент неизменным, пока шла отправка.
      await syncQueue.updatePayload(create.id, { ...create.payload, ...input.patch }, { touch: true });
    }
    return;
  }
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

/** Значение (в том числе вложенное) ссылается на id? */
function refersTo(value: unknown, id: string): boolean {
  if (value === id) return true;
  if (Array.isArray(value)) return value.some((v) => refersTo(v, id));
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((v) => refersTo(v, id));
  }
  return false;
}

/**
 * k1651 (шаг 7): снять из очереди всё, что относится к временному id, — create,
 * возможный update и правки состава того же приёма. Ищется по адресу и payload:
 * после удаления черновика ни один из этих элементов не имеет цели.
 */
async function dropPendingForTemp(tempId: string, entityTypes: string[]): Promise<void> {
  const pending = await syncQueue.getAll();
  for (const item of pending) {
    if (!entityTypes.includes(item.entityType)) continue;
    if (!item.entityId.split('/').includes(tempId) && !refersTo(item.payload, tempId)) continue;
    await syncQueue.remove(item.id);
  }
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
    // k1651 (шаг 7): временный id живёт и в АДРЕСЕ элемента
    // (`t1/d1/local-meal-x`), а не только в payload — иначе правка уходила в 404.
    const segments = item.entityId.split('/');
    if (segments.includes(tempId)) {
      await syncQueue.updateEntityId(item.id, segments.map((s) => s === tempId ? realId : s).join('/'));
    }
    const r = replaceDeep(item.payload, tempId, realId);
    if (r.changed) await syncQueue.updatePayload(item.id, r.value as Record<string, unknown>);
  }
  // База слияния состава адресуется id приёма (`composition:<t>/<m>`) и
  // переезжает вместе с ним: иначе слияние осталось бы без базы.
  if (isTempMealId(tempId)) {
    await remapScope(compositionScope(tripId, tempId), compositionScope(tripId, realId));
  }
}

export async function deleteLocalManualItem(tripId: string, itemId: string): Promise<void> {
  if (isTempManualId(itemId)) {
    // k1651 (шаг 7): у черновика ручной позиции тоже может быть update.
    // Базы слияния на id позиции нет (адреса — composition/checklist/trip).
    await dropPendingForTemp(itemId, ['manual']);
  } else {
    await syncQueue.enqueue({
      entityType: 'manual', entityId: `${tripId}/${itemId}`, action: 'delete', payload: { itemId },
    });
  }
  patchCachedManual(tripId, (items) => items.filter((i) => String(i.id) !== String(itemId)));
}
