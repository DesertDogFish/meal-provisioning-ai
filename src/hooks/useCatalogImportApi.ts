/**
 * k3172: доступ к api тамбура импорта каталога - в hooks, а не в components.
 */
import { api } from '../api/client';

/** Черновики импорта в тамбуре (GET /admin/staging). */
export async function fetchStagingRecipes<T>(): Promise<T[]> {
  const data = await api.get<T[]>('/admin/staging');
  return Array.isArray(data) ? data : [];
}

/** Одобрить черновик: блюдо уходит в каталог. */
export async function approveStagingRecipe(id: string | number, payload: unknown): Promise<void> {
  await api.post(`/admin/staging/${id}/approve`, payload);
}

/** Отклонить черновик с причиной. */
export async function rejectStagingRecipe(id: string | number, reason: string): Promise<void> {
  await api.post(`/admin/staging/${id}/reject`, { reason });
}
