import type { DishCardModel } from '../components/recipes/DishCard';
import { sortDishes, type DishGridSort } from '../components/recipes/DishGrid';
import type { RecipeArtKind } from '../components/recipes/RecipeCategoryArt';
import { categoryArt, categorySlug } from '../components/recipes/RecipeCategoryArt';
import type { Recipe as PageRecipe } from '../pages/useRecipesPage';
import type { RecipeCategory } from '../types';

/** Минимум полей блюда для витрины: подходят и каталог (types.Recipe), и модель страницы. */
export type ShowcaseRecipe = Pick<
  PageRecipe,
  'id' | 'name' | 'cookMinutes' | 'category' | 'categoryName' | 'ingredients' | 'favorite'
> & {
  /** k694: ссылка-источник (бэкенд отдаёт только админу, ADR 17). */
  imageUrl?: string | null;
  /** k1693 (ADR 17): id байтов картинки в media_assets — её видят все. */
  imageAssetId?: number | null;
  tripId?: unknown;
};

import { recipeMatchesCategory } from './recipeCategories';
import { dishesWord } from './text';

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

/**
 * Модель карточки: поля блюда, нужные сетке (+ картинка из каталога, если она есть).
 * k1693: источник картинки — прежде всего ассет в БД (`imageAssetId`), иначе
 * ссылка `imageUrl` (её отдаёт только админ, поэтому у не-админа картинка
 * рисуется через ассет).
 */
export function toDishCard(recipe: ShowcaseRecipe): DishCardModel {
  return {
    id: recipe.id,
    name: recipe.name,
    cookMinutes: recipe.cookMinutes,
    category: recipe.category,
    categoryName: recipe.categoryName,
    imageUrl: recipe.imageUrl ?? null,
    imageAssetId: recipe.imageAssetId ?? null,
    ingredients: recipe.ingredients ?? [],
    // k2926: сердце карточки рисуется по этому полю (истина — из каталога/очереди).
    favorite: recipe.favorite === true,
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

/* ------------------------------------------------------------------ *
 * k1691 (срез 4, шаги 6–7): выбор блюд и отправка в поход.
 * Состояние — список id в порядке выбора, а не множество: порядок отметки
 * становится порядком засылки (sortOrder в :batch). Переходы между
 * категориями его не трогают, поэтому функции здесь чистые — их видно
 * тестам без рендера.
 * ------------------------------------------------------------------ */

/** Отметить/снять блюдо; порядок первого выбора сохраняется. */
export function toggleSelection(selection: string[], id: string): string[] {
  const key = String(id);
  return selection.includes(key)
    ? selection.filter((s) => s !== key)
    : [...selection, key];
}

/** Убрать из выбора блюда, которых больше нет в каталоге (удалили/сменился ответ). */
export function pruneSelection(selection: string[], available: Array<{ id: string }>): string[] {
  const known = new Set(available.map((d) => String(d.id)));
  const next = selection.filter((id) => known.has(id));
  return next.length === selection.length ? selection : next;
}

/** Выбранные блюда в порядке выбора (для отправки и подписи в листе). */
export function selectedDishes<T extends { id: string }>(dishes: T[], selection: string[]): T[] {
  const byId = new Map<string, T>(dishes.map((d) => [String(d.id), d]));
  return selection.map((id) => byId.get(id)).filter((d): d is T => d != null);
}

/** Подпись корзины: «Выбрано 2 блюда». */
export function selectionLabel(count: number): string {
  return `Выбрано ${count} ${dishesWord(count)}`;
}

/** Что человек увидит при пустом выборе (aria-live панели). */
export const EMPTY_SELECTION_HINT = 'Выберите хотя бы одно блюдо — кнопка «Выбрано» на карточке.';