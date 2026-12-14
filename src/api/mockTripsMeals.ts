/**
 * k1687 (R8): mock-роуты приёмов пищи дня - вынесено из mockTripsPart1.ts.
 *
 * POST/GET/DELETE /trips/:id/days/:dayId/meals и пакетная засылка meals:batch (ADR 19).
 */
import type { Recipe, TripMeal } from '../types';

import { mockError } from './mockCatalog';
import { findOwnTrip, nextMealId, recipes } from './mockState';
import type { TripsServer } from './mockTrips';

/** Лимит пачки блюд — паритет с `TripService.MAX_MEALS_PER_BATCH` и dto `@Size(max=20)` (ADR 19). */
export const MEALS_BATCH_LIMIT = 20;

/** Тело запросов приёмов пищи, которые читает этот блок. */
export interface TripsMealBody {
  recipeId?: string;
  recipeIds?: Array<string | number>;
  mealType?: TripMeal['mealType'];
  peopleOverride?: number | null;
  sortOrder?: number;
}

export function isMealsRoute(parts: string[], method: string): boolean {
  const isBatchRoute = parts.length === 5 && parts[4] === 'meals:batch';
  const isSingleMealRoute = parts.length === 5 && parts[4] === 'meals';
  const isDeleteMealRoute = parts.length === 6 && parts[4] === 'meals' && method === 'DELETE';
  return isSingleMealRoute || isBatchRoute || isDeleteMealRoute;
}

export function handleMealsRoutes(
  srv: TripsServer, method: string, path: string, parts: string[], body: TripsMealBody | undefined,
) {
  const isBatchRoute = parts.length === 5 && parts[4] === 'meals:batch';
  const isSingleMealRoute = parts.length === 5 && parts[4] === 'meals';
  const isDeleteMealRoute = parts.length === 6 && parts[4] === 'meals' && method === 'DELETE';
    const tripId = parts[1];
    const dayId = parts[3];
    const batch = isBatchRoute;
    const trip = findOwnTrip(tripId);
    if (!trip) {
      throw { status: 404, message: 'Not found', detail: `Trip ${tripId} not found` };
    }
    const day = (trip.days || []).find(d => d.id === dayId);
    if (!day) {
      throw { status: 404, message: 'Not found', detail: `Trip day ${dayId} not found` };
    }
    if (!day.meals) day.meals = [];

    if (batch && method === 'POST') {
      // Контракт ADR 19: 1..20 id, уникальность внутри пачки, всё или ничего.
      // Проверки — ДО первой записи: частичного успеха нет (как @Transactional на сервере).
      if (!body?.mealType) {
        throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'mealType is required' });
      }
      const requested = body.recipeIds;
      if (!Array.isArray(requested) || requested.length === 0) {
        throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'recipeIds must not be empty' });
      }
      if (requested.length > MEALS_BATCH_LIMIT) {
        throw mockError({
          status: 400,
          title: 'Bad request',
          message: 'Bad request',
          detail: `cannot add more than ${MEALS_BATCH_LIMIT} meals at once`,
        });
      }
      if (new Set(requested.map(String)).size !== requested.length) {
        throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'Duplicate recipe in batch' });
      }
      // V20: приём ссылается на trip-scoped копию блюда; рецепт чужого похода
      // для этого похода не существует (на сервере — 404 «Recipe not found»).
      const snaps: Recipe[] = [];
      for (const rawId of requested) {
        const id = String(rawId);
        const globalRecipe = recipes.find(r => r.id === id && !r.tripId);
        const snap = globalRecipe
          ? srv.snapRecipeForTrip(tripId, globalRecipe)
          : recipes.find(r => r.id === id && (!r.tripId || String(r.tripId) === tripId));
        if (!snap) {
          throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Recipe ${id} not found` });
        }
        snaps.push(snap);
      }
      // sortOrder последовательно от максимума дня — как TripService.addMealsBatch.
      let nextSortOrder = day.meals.reduce((max, m) => Math.max(max, Number(m.sortOrder ?? 0)), -1) + 1;
      const created: TripMeal[] = snaps.map(snap => ({
        id: nextMealId(),
        tripDayId: dayId,
        mealType: body.mealType as TripMeal['mealType'],
        recipeId: snap.id,
        peopleOverride: body.peopleOverride ?? undefined,
        sortOrder: nextSortOrder,
        // k3059: позиция нового блюда - в конец дня, как на сервере.
        position: nextSortOrder++,
      }));
      day.meals.push(...created);
      // B2 / k1681: мутация состава меню снимает утверждения меню и закупки.
      trip.menuApproved = false;
      trip.shoppingApproved = false;
      return created; // ответ — список в порядке recipeIds, у каждого блюда свой id
    }

    if (method === 'POST') {
      if (!body?.recipeId) {
        throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'recipeId is required' });
      }
      // V20: приём пищи ссылается на trip-scoped копию блюда, а не на справочник
      const globalRecipe: Recipe | undefined = recipes.find(r => r.id === body.recipeId && !r.tripId);
      const snap = globalRecipe ? srv.snapRecipeForTrip(tripId, globalRecipe) : recipes.find(r => r.id === body.recipeId);
      if (!snap) {
        throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Recipe ${body.recipeId} not found` });
      }
      const meal: TripMeal = {
        id: nextMealId(),
        tripDayId: dayId,
        mealType: body.mealType ?? 'LUNCH',
        recipeId: snap.id,
        peopleOverride: body.peopleOverride ?? undefined,
        sortOrder: body.sortOrder ?? day.meals.length + 1,
        position: body.sortOrder ?? day.meals.length + 1,
      };
      day.meals.push(meal);
      // B2: мутация состава меню снимает утверждение меню.
      trip.menuApproved = false;
    // k1681: изменение состава/меню снимает и утверждение закупки
    trip.shoppingApproved = false;
      return meal; // mock трактует отсутствие status как успешный ответ (200)
    }
    // DELETE /trips/:id/days/:dayId/meals/:mealId (было отдельной веткой ниже —
    // блок дня её перехватывал; порядок правок задачи не меняет).
    if (isDeleteMealRoute) {
      const idx = (day.meals || []).findIndex(m => String(m.id) === String(parts[5]));
      if (idx === -1) {
        throw { status: 404, message: 'Not found', detail: `Meal ${parts[5]} not found` };
      }
      day.meals.splice(idx, 1);
      // B2 / k1681: мутация состава меню снимает утверждения меню и закупки.
      trip.menuApproved = false;
      trip.shoppingApproved = false;
      return null;
    }
    if (method === 'GET') {
      return day.meals;
    }
    // Бэкенд: POST — единственный метод у :batch (GET/PUT/DELETE дают 405).
    throw mockError({ status: 405, title: 'Method not allowed', message: 'Method not allowed', detail: `${method} ${path} not supported` });
}
