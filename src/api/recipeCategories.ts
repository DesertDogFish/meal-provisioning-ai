import type { RecipeCategory } from '../types';

import { api } from './client';

/**
 * k837: справочник категорий блюд. Имена уникальны без учёта регистра:
 * дубли из бэкенда/мока схлопываются, чтобы селект не показывал две «Каши».
 *
 * k1692/k1734: ключ схлопывания — ОДНО определение на три слоя: здесь, в
 * {@code RecipeCategoryService.normalizeKey} и в схеме БД ({@code UNIQUE (lower(btrim(name)))}).
 * Бэкенд дублей уже не отдаёт, но офлайн-кэш/старый ответ не должны показать
 * «ВЫПЕЧКА» и «выпечка » двумя строками.
 *
 * Граница ключа (как в Java и БД): срезаются только обычные пробелы U+0020 — не табы и
 * не NBSP. {@code String.prototype.trim()} здесь НЕ годится: он срезает шире, чем
 * {@code btrim()} в PostgreSQL, и клиент склеил бы «\u00A0A» с «A».
 * Сравнение регистра — {@code toLowerCase()}: он же сворачивает кириллицу на любой локали.
 */
export function recipeCategoryKey(name: string): string {
  return name.replace(/^ +/, '').replace(/ +$/, '').toLowerCase();
}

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
