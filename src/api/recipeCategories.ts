import type { RecipeCategory } from '../types';

import { recipeCategoryKey } from '../utils/recipeCategoryKey';

import { api } from './client';

// k2841: ключ переехал в utils (его импортируют mock-данные и mock-роуты),
// реэкспорт сохранён для прежних импортов из api/recipeCategories.
export { recipeCategoryKey };

/*
 * k837: справочник категорий блюд. Имена уникальны без учёта регистра:
 * дубли из бэкенда/мока схлопываются, чтобы селект не показывал две «Каши».
 * k1692/k1734: ключ схлопывания - одно определение на три слоя (см. utils/recipeCategoryKey).
 */

/** k1734: подпись селекта — имя без краевых U+0020; таб/NBSP не трогаем (это часть имени). */
function categoryLabel(name: string): string {
  return name.replace(/^ +/, '').replace(/ +$/, '');
}

export async function getRecipeCategories(): Promise<RecipeCategory[]> {
  const data = await api.get<Array<{ id: number | string; name: string }>>('/recipe-categories');
  const seen = new Set<string>();
  const out: RecipeCategory[] = [];
  for (const c of Array.isArray(data) ? data : []) {
    const name = String(c.name ?? '');
    const key = recipeCategoryKey(name);
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: Number(c.id), name: categoryLabel(name) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
