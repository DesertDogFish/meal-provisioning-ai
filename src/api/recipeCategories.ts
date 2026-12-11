import type { RecipeCategory } from '../types';

import { api } from './client';

/**
 * k837: справочник категорий блюд. Имена уникальны без учёта регистра:
 * дубли из бэкенда/мока схлопываются, чтобы селект не показывал две «Каши».
 *
 * k1692: ключ схлопывания — тот же, что у схемы БД
 * ({@code UNIQUE (lower(btrim(name)))} в V59) и у бэкфилла V51: trim + lower.
 * Бэкенд дублей уже не отдаёт, но офлайн-кэш/старый ответ не должны показать
 * «ВЫПЕЧКА» и «выпечка » двумя строками.
 */
export function recipeCategoryKey(name: string): string {
  return name.trim().toLowerCase();
}

export async function getRecipeCategories(): Promise<RecipeCategory[]> {
  const data = await api.get<Array<{ id: number | string; name: string }>>('/recipe-categories');
  const seen = new Set<string>();
  const out: RecipeCategory[] = [];
  for (const c of Array.isArray(data) ? data : []) {
    const name = String(c.name ?? '').trim();
    if (!name) continue;
    const key = recipeCategoryKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: Number(c.id), name });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
