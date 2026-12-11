import { api } from './client';

export async function createMeal(tripId: string | number, dayId: string | number, body: any): Promise<{ id: string }> {
  return api.post<{ id: string }>(`/trips/${tripId}/days/${dayId}/meals`, body);
}

/** Ответ :batch — те же поля, что у одиночного TripMealResponse (ADR 19). */
export interface BatchMealResponse {
  id: string;
  tripDayId?: string;
  mealType?: string;
  recipeId?: string;
  sortOrder?: number;
}

/**
 * k1691 (срез 4, шаг 8; ADR 19): пакетная засылка блюд в приём.
 * `POST /trips/{t}/days/{d}/meals:batch`, тело `{ mealType, recipeIds[], peopleOverride? }`,
 * всё или ничего, ≤20 id. Один `Idempotency-Key` на пачку: повтор того же запроса
 * (двойной клик, ретрай) вернёт сохранённый ответ и не создаст дублей.
 */
export async function createMealsBatch(
  tripId: string | number,
  dayId: string | number,
  body: { mealType: string; recipeIds: Array<string | number>; peopleOverride?: number },
  idempotencyKey: string,
): Promise<BatchMealResponse[]> {
  return api.post<BatchMealResponse[]>(
    `/trips/${tripId}/days/${dayId}/meals:batch`,
    body,
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
}