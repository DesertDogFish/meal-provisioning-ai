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

/**
 * k1679: «общая сумма чека» — сохранённый факт похода (главнее построчных
 * чеков). PUT отдаёт 204; null не отправляем — для очистки есть DELETE.
 * k1722: PUT 0 бэкенд тоже трактует как очистку (паритет с DELETE), но UI
 * по-прежнему шлёт DELETE — это канонический способ снять сумму.
 */
export async function setChecksGrandTotal(tripId: string | number, amount: number): Promise<void> {
  await api.put(`/trips/${tripId}/checks-grand`, { amount });
}

/** k1679: снять общую сумму чека — расчёт снова по позициям (DELETE 204). */
export async function deleteChecksGrandTotal(tripId: string | number): Promise<void> {
  await api.del(`/trips/${tripId}/checks-grand`);
}