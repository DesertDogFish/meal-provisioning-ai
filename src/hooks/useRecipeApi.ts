/**
 * k2841: api-вызовы формы блюда - в hooks, а не в components.
 *
 * `components` - нижний слой: он не знает про сеть. Форме блюда нужны
 * справочник продуктов и сохранение рецепта, поэтому доступ к `api` живёт
 * здесь, а компонент получает готовые функции.
 */
import { api } from '../api/client';
import type { EditorProduct } from '../components/recipeEditorHelpers';

/** Справочник продуктов для селектов формы (админский список, до 1000). */
export async function fetchAdminProducts(): Promise<EditorProduct[]> {
  const res = await api.get<unknown>('/admin/products', { params: { size: '1000' } });
  return Array.isArray(res) ? (res as EditorProduct[]) : ((res as { content?: EditorProduct[] })?.content ?? []);
}

/** Создать рецепт (id нет) или обновить существующий. */
export async function saveRecipe(recipeId: number | string | null, payload: unknown): Promise<void> {
  if (recipeId != null) {
    await api.put(`/admin/recipes/${recipeId}`, payload);
  } else {
    await api.post('/admin/recipes', payload);
  }
}
