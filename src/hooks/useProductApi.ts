/**
 * k3172: доступ к каталогу продуктов - в hooks, а не в components.
 *
 * `components` - нижний слой и не знает про сеть; компоненты получают готовые
 * функции отсюда (тот же приём, что в useRecipeApi).
 */
import { api } from '../api/client';
import type { ProductNameCheck } from '../api/productTypes';

/** Категория продукта для селектов создания. */
export interface CategoryOption {
  id: string;
  name: string;
}

interface CategoryRow {
  id: string | number;
  name?: string | null;
}

/** Справочник категорий (Page или массив - форма ответа у бэкенда и мока разная). */
export async function fetchProductCategories(): Promise<CategoryOption[]> {
  const res = await api.get<CategoryRow[] | { content?: CategoryRow[] }>('/product-categories');
  const list = Array.isArray(res) ? res : (res?.content ?? []);
  return list.map((c) => ({ id: String(c.id), name: String(c.name ?? '') }));
}

/** Проверка дубля имени продукта: {duplicate, existingId, sameUnit, existingName}. */
export async function checkProductName(name: string, unit: string): Promise<ProductNameCheck> {
  return api.get<ProductNameCheck>(
    `/admin/products/check-name?name=${encodeURIComponent(name)}&unit=${encodeURIComponent(unit)}`,
  );
}

/** Создать продукт в справочнике; сервер возвращает его id. */
export async function createProduct<T extends { id?: string | number }>(body: unknown): Promise<T> {
  return api.post<T>('/admin/products', body);
}

/** Обновить продукт по id. */
export async function updateProduct(id: string | number, body: unknown): Promise<void> {
  await api.put(`/admin/products/${id}`, body);
}

/** Справочник ЕМИСС по запросу (контекст продукта - params). */
export async function fetchEmisProducts<T>(params: Record<string, string>): Promise<T[]> {
  const data = await api.get<T[]>('/admin/emis/products', { params });
  return Array.isArray(data) ? data : [];
}

/** Ценовые ряды ЕМИСС по коду позиции. */
export async function fetchEmisPrices<T>(code: string): Promise<T[]> {
  const data = await api.get<unknown>(`/admin/emis/products/${encodeURIComponent(code)}/prices`);
  return Array.isArray(data) ? (data as T[]) : [];
}

/** Установить цену ингредиента (с датой действия). */
export async function setIngredientPrice(body: {
  ingredientId: string | number;
  pricePerUnit: number;
  currency: string;
  effectiveFrom: string;
}): Promise<void> {
  await api.post('/admin/ingredient-prices', body);
}

/** Шаблон импорта товаров (CSV-файл бэкенда). */
export async function fetchProductImportTemplate(): Promise<Blob> {
  return api.getBlob('/admin/products/import-template');
}

/** Импорт товаров файлом (XLSX заранее превращён в CSV). */
export async function importProducts<T>(csv: File): Promise<T> {
  return api.postFile<T>('/admin/products/import', csv);
}
