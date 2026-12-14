/**
 * k3172: доступ к api приёмов пищи - в hooks, а не в components.
 */
import { api } from '../api/client';
import { createMealsBatch, type BatchMealResponse } from '../api/meals';

export interface NewMealBody {
  mealType: string;
  recipeId: string | number;
}

/** Добавить один приём пищи в день похода. */
export async function addTripMeal<T>(tripId: string, dayId: string, body: NewMealBody): Promise<T> {
  return api.post<T>(`/trips/${tripId}/days/${dayId}/meals`, body);
}

/** Пакетная засылка блюд в приём (ADR 19) с ключом идемпотентности. */
export async function createMealsBatchInTrip(
  tripId: string,
  dayId: string,
  body: { mealType: string; recipeIds: Array<string | number> },
  idempotencyKey: string,
): Promise<BatchMealResponse[]> {
  return createMealsBatch(tripId, dayId, body, idempotencyKey);
}
