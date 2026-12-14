/**
 * k3172: доступ к api блюд - в hooks, а не в components.
 */
import { api, getRecipes, getTripRecipes } from '../api/client';
import type { Recipe } from '../types';

/** Каталог блюд с нормализацией; поиск - по подстроке. */
export async function searchRecipes(search?: string): Promise<Recipe[]> {
  return getRecipes(search);
}

/** Trip-scoped копии блюд (V20) с той же нормализацией. */
export async function fetchTripRecipes(tripId: string | number): Promise<Recipe[]> {
  return getTripRecipes(tripId);
}

/** Импорт блюда по URL: черновик в тамбуре + отчёт сопоставления. */
export async function importRecipeFromUrl<T>(url: string): Promise<T> {
  return api.post<T>('/admin/recipes/import', { url });
}
