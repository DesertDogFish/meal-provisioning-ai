import { api } from './client';

export async function deleteMeal(tripId: string | number, dayId: string | number, mealId: string | number): Promise<void> {
  await api.del(`/trips/${tripId}/days/${dayId}/meals/${mealId}`);
}

export async function updateDay(tripId: string | number, dayId: string | number, body: any): Promise<void> {
  await api.put(`/trips/${tripId}/days/${dayId}`, body);
}

export async function updatePriceOverride(tripId: string | number, ingredientId: string | number, body: any): Promise<void> {
  await api.put(`/trips/${tripId}/price-overrides/${ingredientId}`, body);
}

/**
 * k1644 (ревью п.3): очистка чека = УДАЛЕНИЕ оверрайда, а не `PUT {actualPrice:null}`.
 * Бэкенд отвечает на `PUT null` 409/400 (валидация), строка оставалась в БД и
 * после reload чек возвращался. Штатный `DELETE` отдаёт 204 — строки нет.
 */
export async function deletePriceOverride(tripId: string | number, ingredientId: string | number): Promise<void> {
  await api.del(`/trips/${tripId}/price-overrides/${ingredientId}`);
}