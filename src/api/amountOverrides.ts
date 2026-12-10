import { api } from './client';

/**
 * k1681 (10.12.2026): «правка количества» в ② — оверрайд рассчитанного количества
 * продукта в закупке. Расчёт остаётся на клиенте (`deriveTripView`), сервер хранит
 * только ручные правки; сброс — DELETE строки («Сбросить к расчёту» в макете).
 */
export interface TripAmountOverrideDto {
  ingredientId: string | number;
  amount: number;
}

export async function getAmountOverrides(tripId: string | number): Promise<TripAmountOverrideDto[]> {
  const data = await api.get<TripAmountOverrideDto[]>(`/trips/${tripId}/amount-overrides`);
  return Array.isArray(data) ? data : [];
}

export async function putAmountOverride(
  tripId: string | number,
  ingredientId: string | number,
  amount: number,
): Promise<void> {
  await api.put(`/trips/${tripId}/amount-overrides/${ingredientId}`, { amount });
}

export async function deleteAmountOverride(
  tripId: string | number,
  ingredientId: string | number,
): Promise<void> {
  await api.del(`/trips/${tripId}/amount-overrides/${ingredientId}`);
}
