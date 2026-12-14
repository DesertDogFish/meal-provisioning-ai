/**
 * k3059 (§7а, владелец 14.12.2026): перенос и порядок блюд/продуктов в меню
 * похода через ОЧЕРЕДЬ СИНКА, а не прямым api.put.
 *
 * Почему через очередь: перетаскивание - такая же мутация, как добавление
 * блюда. Офлайн она должна пережить перезагрузку и уйти сама, а конфликт -
 * попасть в журнал синка, а не потеряться в модалке.
 *
 * Схема правки:
 *  - локально сразу переставляем кэш похода/ручных позиций (оптимистично);
 *  - в очередь кладём элемент action='move' с телом контракта
 *    `{ dayId, position }` / `{ tripDayId, position }` и служебными
 *    `fromDayId/fromPosition` для отката;
 *  - постановка не удалась - локальную перестановку откатываем сами;
 *  - сервер отверг правку - её снимает очередь, а откат делает «Снять» в
 *    очереди (tripEditRollback).
 */
import type { TripManualItem } from '../api/tripManualItems';
import { patchCachedManual, patchCachedTrip } from '../offline/tripLocalActions';
import type { Trip, TripMeal } from '../types/tripDetail';

import { syncQueue } from './SyncQueue';

export interface MoveMealInput {
  tripId: string;
  /** День, где блюдо лежит сейчас (он же день в адресе элемента). */
  fromDayId: string;
  mealId: string;
  /** Целевой день: другой - перенос, тот же - перестановка. */
  toDayId: string;
  /** Место в целевом дне с нуля. */
  position: number;
}

export interface MoveManualItemInput {
  tripId: string;
  itemId: string;
  /** Целевой день; null - «на весь поход». */
  toDayId: string | null;
  position: number;
}

/** Где строка лежала до правки - для отката локальной перестановки. */
interface PreviousPlace {
  dayId: string | null;
  position: number | null;
}

/**
 * Тело PATCH по контракту §7а - ТОЛЬКО поля контракта. Служебные from*
 * остаются в очереди для отката и на сервер не уходят.
 */
export function moveRequestBody(
  entityType: string,
  payload: Record<string, unknown> = {},
): Record<string, unknown> {
  if (entityType === 'manual') {
    return { tripDayId: payload.tripDayId ?? null, position: payload.position };
  }
  return { dayId: payload.dayId, position: payload.position };
}

/** Человеческая запись в журнал синка: «блюдо X → день 2, позиция N» (§7а п.7). */
export function moveJournalDetail(
  entityType: string,
  entityId: string,
  payload: Record<string, unknown> = {},
): string {
  const id = entityId.split('/').pop() ?? entityId;
  const day = entityType === 'manual' ? payload.tripDayId : payload.dayId;
  const noun = entityType === 'manual' ? 'продукт' : 'блюдо';
  const where = day == null ? 'весь поход' : `день ${String(day)}`;
  return `${noun} ${id} → ${where}, позиция ${String(payload.position ?? 0)}`;
}

/** Переставить блюдо внутри дня и плотно перенумеровать день (как сервер, §7а). */
function placeMeal(trip: Trip, mealId: string, toDayId: string, position: number): PreviousPlace | null {
  let meal: TripMeal | undefined;
  let previous: PreviousPlace | null = null;
  for (const day of trip.days ?? []) {
    const meals = day.meals ?? [];
    const index = meals.findIndex((m) => String(m.id) === mealId);
    if (index < 0) continue;
    [meal] = meals.splice(index, 1);
    previous = { dayId: String(day.id), position: meal.position ?? null };
    meals.forEach((m, i) => { m.position = i; });
    break;
  }
  if (!meal) return null;
  const target = (trip.days ?? []).find((d) => String(d.id) === toDayId);
  if (!target) return previous;
  target.meals = target.meals ?? [];
  const at = Math.max(0, Math.min(position, target.meals.length));
  target.meals.splice(at, 0, meal);
  target.meals.forEach((m, i) => { m.position = i; });
  return previous;
}

/** Переставить ручную позицию и плотно перенумеровать её группу. */
function placeManualItem(
  items: TripManualItem[],
  itemId: string,
  toDayId: string | null,
  position: number,
): PreviousPlace | null {
  const item = items.find((i) => String(i.id) === itemId);
  if (!item) return null;
  const target = toDayId ?? null;
  const previous: PreviousPlace = { dayId: item.dayId ?? null, position: item.position ?? null };
  const group = items
    .filter((i) => String(i.id) !== itemId && (i.dayId ?? null) === target)
    .sort((a, b) => (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER));
  const at = Math.max(0, Math.min(position, group.length));
  group.splice(at, 0, item);
  group.forEach((i, n) => { i.dayId = target; i.position = n; });
  if (previous.dayId !== target) {
    items
      .filter((i) => (i.dayId ?? null) === previous.dayId)
      .sort((a, b) => (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER))
      .forEach((i, n) => { i.position = n; });
  }
  return previous;
}

/**
 * Оптимистично переставить блюдо и поставить перенос в очередь.
 * Если постановка в очередь не удалась - локальная перестановка откатывается.
 */
export async function moveMealInMenu(input: MoveMealInput): Promise<void> {
  // Держатель, а не let: TS не видит присваивание внутри колбэка и сузил бы
  // переменную до null («never» при чтении .position).
  const state: { previous: PreviousPlace | null } = { previous: null };
  patchCachedTrip(input.tripId, (trip) => {
    state.previous = placeMeal(trip, input.mealId, input.toDayId, input.position);
  });
  try {
    await syncQueue.enqueue({
      entityType: 'meal',
      entityId: `${input.tripId}/${input.fromDayId}/${input.mealId}`,
      action: 'move',
      payload: {
        dayId: input.toDayId,
        position: input.position,
        // Служебное: адрес и место до правки для отката (moveRequestBody их не шлёт).
        fromDayId: input.fromDayId,
        fromPosition: state.previous?.position ?? null,
      },
    });
  } catch (err) {
    restoreMealMove(input.tripId, input.mealId, input.fromDayId, state.previous?.position ?? null);
    throw err;
  }
}

/** Оптимистично переставить ручную позицию и поставить перенос в очередь. */
export async function moveManualItemInMenu(input: MoveManualItemInput): Promise<void> {
  const state: { previous: PreviousPlace | null } = { previous: null };
  patchCachedManual(input.tripId, (items) => {
    state.previous = placeManualItem(items, input.itemId, input.toDayId, input.position);
    return items;
  });
  try {
    await syncQueue.enqueue({
      entityType: 'manual',
      entityId: `${input.tripId}/${input.itemId}`,
      action: 'move',
      payload: {
        tripDayId: input.toDayId,
        position: input.position,
        fromDayId: state.previous?.dayId ?? null,
        fromPosition: state.previous?.position ?? null,
      },
    });
  } catch (err) {
    restoreManualMove(input.tripId, input.itemId, state.previous?.dayId ?? null, state.previous?.position ?? null);
    throw err;
  }
}

/** Откат локальной перестановки блюда (ошибка постановки или «Снять» в очереди). */
export function restoreMealMove(
  tripId: string,
  mealId: string,
  fromDayId: string,
  fromPosition: number | null,
): void {
  if (!fromDayId) return;
  patchCachedTrip(tripId, (trip) => {
    placeMeal(trip, mealId, fromDayId, fromPosition ?? 0);
  });
}

/** Откат локальной перестановки ручной позиции. */
export function restoreManualMove(
  tripId: string,
  itemId: string,
  fromDayId: string | null,
  fromPosition: number | null,
): void {
  patchCachedManual(tripId, (items) => {
    placeManualItem(items, itemId, fromDayId ?? null, fromPosition ?? 0);
    return items;
  });
}
