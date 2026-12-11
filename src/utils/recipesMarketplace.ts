import type { DishCardModel } from '../components/recipes/DishCard';
import { sortDishes, type DishGridSort } from '../components/recipes/DishGrid';
import type { RecipeArtKind } from '../components/recipes/RecipeCategoryArt';
import { categoryArt, categorySlug } from '../components/recipes/RecipeCategoryArt';
import type { Recipe as PageRecipe } from '../pages/useRecipesPage';
import type { RecipeCategory } from '../types';

/** Минимум полей блюда для витрины: подходят и каталог (types.Recipe), и модель страницы. */
export type ShowcaseRecipe = Pick<
  PageRecipe,
  'id' | 'name' | 'cookMinutes' | 'category' | 'categoryName' | 'ingredients'
> & { imageUrl?: string | null; tripId?: unknown };

import { recipeMatchesCategory } from './recipeCategories';

/**
 * k1691 (срез 3): чистые выборки витрины «категории → сетка блюд».
 * Запросы и localStorage держит хук страницы, а фильтрация/счётчики живут здесь —
 * их видно тестам без рендера.
 */

/** Глобальные блюда: снепшоты похода (V20) и локальные офлайн-правки — не каталог. */
export function globalDishes(recipes: ShowcaseRecipe[]): ShowcaseRecipe[] {
  return recipes.filter((r) => r.tripId == null);
}

/** Поиск по названию блюда и составу — как в прежнем плоском списке. */
export function dishMatchesQuery(dish: ShowcaseRecipe, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (dish.name.toLowerCase().includes(q)) return true;
  return (dish.ingredients ?? []).some((ri) => ri.ingredient?.name?.toLowerCase().includes(q));
}

export function filterDishes(dishes: ShowcaseRecipe[], query: string): ShowcaseRecipe[] {
  const q = query.trim();
  return q ? dishes.filter((d) => dishMatchesQuery(d, q)) : dishes;
}

/** Категория по слагу URL: слаг макета/транслит или числовой id. */
export function findCategoryBySlug(
  categories: RecipeCategory[],
  slug: string | null,
): RecipeCategory | null {
  if (!slug) return null;
  return categories.find((c) => categorySlug(c) === slug)
    ?? categories.find((c) => String(c.id) === slug)
    ?? null;
}

/** Счётчик блюд категории — по живым данным, когда бэкенд его не дал (офлайн/fallback). */
export function categoryDishCount(category: RecipeCategory, dishes: ShowcaseRecipe[]): number {
  if (typeof category.dishCount === 'number') return category.dishCount;
  return dishes.filter((d) => recipeMatchesCategory(d, category)).length;
}

/** Категории витрины: счётчики дозаполнены (серверное число приоритетно). */
export function categoriesForShowcase(categories: RecipeCategory[], dishes: ShowcaseRecipe[]): RecipeCategory[] {
  return categories.map((c) => ({ ...c, dishCount: categoryDishCount(c, dishes) }));
}

/**
 * Блюда выбранной категории (до поиска).
 * Неизвестная категория (null) — пусто, а НЕ весь каталог: на экране категории
 * «весь каталог» выглядел бы как поломка фильтра (слаг устарел, категорию удалили).
 */
export function dishesOfCategory(dishes: ShowcaseRecipe[], category: RecipeCategory | null): ShowcaseRecipe[] {
  if (!category) return [];
  return dishes.filter((d) => recipeMatchesCategory(d, category));
}

/** Модель карточки: поля блюда, нужные сетке (+ картинка из каталога, если она есть). */
export function toDishCard(recipe: ShowcaseRecipe): DishCardModel {
  return {
    id: recipe.id,
    name: recipe.name,
    cookMinutes: recipe.cookMinutes,
    category: recipe.category,
    categoryName: recipe.categoryName,
    imageUrl: recipe.imageUrl ?? null,
    ingredients: recipe.ingredients ?? [],
  };
}

/** Карточки категории: поиск внутри → сортировка → модель. */
export function dishCards(dishes: ShowcaseRecipe[], query: string, sort: DishGridSort): DishCardModel[] {
  return sortDishes(filterDishes(dishes, query), sort).map(toDishCard);
}

/** Иллюстрация-заместитель для карточек категории. */
export function artForCategory(category: RecipeCategory | null): RecipeArtKind | undefined {
  return category ? categoryArt(category) : undefined;
}