/** Barrel / re-export layer for the split mockTrips route handlers (R8). */

export { handleTripsPart1 } from './mockTripsPart1';
export { handleTripsPart2 } from './mockTripsPart2';
export { handleTripsPart3 } from './mockTripsPart3';
export { MAX_CHECKLIST_BOUGHT_ITEMS, isoDay } from './mockTripsShared';

import type { Recipe } from '../types';

import type { RecipeResponse } from './mockCatalog';
import { handleTripsPart1 } from './mockTripsPart1';
import { handleTripsPart2 } from './mockTripsPart2';
import { handleTripsPart3 } from './mockTripsPart3';
import type { CompositionServer, CompositionResponse, CompositionTrip } from './mockComposition';
import type { CompositionDay, CompositionMeal, CompositionRecipe } from './mockComposition';

/**
 * Поверхность mock-сервера, которой пользуются части роутера походов.
 * Объявлена здесь (а не `any`), чтобы `srv` в частях был проверяемым:
 * каждая часть получает ровно те методы, которые вызывает.
 */
export type TripsServer = CompositionServer & {
  handleMealComposition(method: string, tripId: string, mealId: string, body?: unknown): CompositionResponse;
  snapRecipeForTrip(tripId: string, r: Recipe): Recipe;
  recipeToResponse(r: Recipe): RecipeResponse;
  buildCompositionResponse(trip: CompositionTrip, day: CompositionDay | null, meal: CompositionMeal, recipe: CompositionRecipe): CompositionResponse;
  /** Внутренний вызов соседнего маршрута (`GET /trips/:id/summary/shopping`). */
  handleTrips(method: string, path: string, body?: unknown): unknown;
};

/** Ответ одной части роутера: `undefined` = «маршрут не мой», дальше идёт следующая. */
export type TripsRouteResult<T> = T | undefined;

/**
 * Узкое приведение «ответ роутера → `T` вызывающего» в ОДНОМ месте (было
 * `as any` в каждой части). Тело `handleRequest<T>` у мока — декларация
 * ожидания клиента, а не проверяемая гарантия: у бэкенда ответ описывает
 * спринг-DTO, у мока — JS-объект формы ответа.
 */
export function asRouteResult<T>(result: unknown): T {
  return result as T;
}

export function handleTripsImpl<T>(srv: TripsServer, method: string, path: string, body?: unknown): T {
  const r1 = handleTripsPart1(srv, method, path, body);
  if (r1 !== undefined) return asRouteResult<T>(r1);
  const r2 = handleTripsPart2(srv, method, path, body);
  if (r2 !== undefined) return asRouteResult<T>(r2);
  return asRouteResult<T>(handleTripsPart3(srv, method, path, body));
}
