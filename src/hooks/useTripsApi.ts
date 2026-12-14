/**
 * k3172: доступ к api походов - в hooks, а не в components.
 */
import { api } from '../api/client';

/** Список походов пользователя; не-массив (ошибка формы ответа) - пустой список. */
export async function fetchTrips<T>(): Promise<T[]> {
  const list = await api.get<T[]>('/trips');
  return Array.isArray(list) ? list : [];
}

/** Удалить поход по id. */
export async function deleteTrip(id: string | number): Promise<void> {
  await api.del(`/trips/${id}`);
}
