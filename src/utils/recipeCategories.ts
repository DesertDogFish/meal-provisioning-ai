import type { Recipe, RecipeCategory } from '../types';

/**
 * k837: рецепт принадлежит категории. Основной путь — categoryId; для
 * legacy/mock без id — сравнение имён без учёта регистра.
 */
export function recipeMatchesCategory(
  recipe: Pick<Recipe, 'categoryId' | 'category' | 'categoryName'>,
  category: RecipeCategory | null,
): boolean {
  if (!category) return true;
  if (recipe.categoryId != null) return String(recipe.categoryId) === String(category.id);
  const name = String(recipe.categoryName ?? recipe.category ?? '').trim().toLowerCase();
  return name !== '' && name === category.name.trim().toLowerCase();
}
