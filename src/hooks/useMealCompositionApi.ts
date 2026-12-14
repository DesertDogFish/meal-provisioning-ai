/**
 * k3172: доступ к api состава приёма пищи - в hooks, а не в components.
 */
import {
  getMealComposition,
  putMealComposition,
  type CompositionPutRequest,
  type CompositionResponse,
} from '../api/client';

/** GET состава: сервер считает всё масштабирование. */
export async function fetchMealComposition(tripId: string, mealId: string): Promise<CompositionResponse> {
  return getMealComposition(tripId, mealId);
}

/** PUT состава: атомарный диф-коммит, ответ = новый GET. */
export async function saveMealComposition(
  tripId: string,
  mealId: string,
  body: CompositionPutRequest,
): Promise<CompositionResponse> {
  return putMealComposition(tripId, mealId, body);
}
