import { recipeCategoryKey } from '../utils/recipeCategoryKey';
import type { RecipeCategory } from '../types';

import { mockRecipes } from './mockRecipes';

/**
 * k1691: число блюд категории — паритет backend {@code COUNT(r) ... WHERE category_id = c
 * AND trip_id IS NULL} (один GROUP BY на бэкенде, здесь — та же формула по фикстурам мока:
 * глобальные блюда, сравнение имён без учёта регистра как в V51-бэкфилле).
 */
function countDishes(name: string): number {
  // k1734: тот же ключ, что у бэкенда и схемы БД (одно определение — recipeCategoryKey).
  const key = recipeCategoryKey(name);
  return mockRecipes.filter(
    r => r.tripId == null && recipeCategoryKey(String(r.category ?? '')) === key,
  ).length;
}

/**
 * k1691: справочник категорий блюд (паритет backend GET /recipe-categories).
 * k837: имена уникальны без учёта регистра.
 *
 * {@code imageUrl: null} — картинки нет, клиент рисует fallback (иконка/подпись),
 * а не битую картинку. В моке картинок категорий нет, как и в сиде V51.
 */
export const mockRecipeCategories: RecipeCategory[] = [
  { id: 1, name: 'КАШИ', imageUrl: null, dishCount: countDishes('КАШИ') },
  { id: 2, name: 'СУПЫ', imageUrl: null, dishCount: countDishes('СУПЫ') },
  { id: 3, name: 'ВТОРОЕ', imageUrl: null, dishCount: countDishes('ВТОРОЕ') },
  { id: 4, name: 'ВЫПЕЧКА', imageUrl: null, dishCount: countDishes('ВЫПЕЧКА') },
  { id: 5, name: 'ПЕРЕКУСЫ', imageUrl: null, dishCount: countDishes('ПЕРЕКУСЫ') },
  { id: 6, name: 'НАПИТКИ', imageUrl: null, dishCount: countDishes('НАПИТКИ') },
  { id: 7, name: 'БУТЕРБРОДЫ', imageUrl: null, dishCount: countDishes('БУТЕРБРОДЫ') },
];
