import type { RecipeCategory } from '../types';

import { api } from './client';

/**
 * k837: справочник категорий блюд. Имена уникальны без учёта регистра:
 * дубли из бэкенда/мока схлопываются, чтобы селект не показывал две «Каши».
 */
export async function getRecipeCategories(): Promise<RecipeCategory[]> {
  const data = await api.get<Array<{ id: number | string; name: string }>>('/recipe-categories');
  const seen = new Set<string>();
  const out: RecipeCategory[] = [];
  for (const c of Array.isArray(data) ? data : []) {
    const name = String(c.name ?? '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: Number(c.id), name });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
