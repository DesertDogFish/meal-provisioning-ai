import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { RecipeCategory } from '../types';
import {
  categoriesForShowcase, dishCards, dishesOfCategory, filterDishes, findCategoryBySlug,
  globalDishes, toDishCard,
} from '../utils/recipesMarketplace';
import type { DishGridSort } from '../components/recipes/DishGrid';
import RecipeCategoriesScreen from '../components/recipes/RecipeCategoriesScreen';
import RecipeCategoryScreen from '../components/recipes/RecipeCategoryScreen';

import type { Recipe as PageRecipe } from './useRecipesPage';

import '../styles/recipes-market.css';

/**
 * k1691 (срез 3): витрина «категории → сетка блюд» (шаги 4–5).
 * URL — источник правды по экрану: ?category=<slug> открывает категорию, ?q=<поиск>
 * держит запрос (переживает перезагрузку и возврат из детали блюда), ?sort= — сортировку.
 * Хук useRecipesPage по-прежнему владеет данными (загрузка, офлайн-кэш, ошибка);
 * здесь — только вид и навигация между двумя экранами.
 */
export default function RecipesMarketplaceView({
  recipes, categories, loading, error, onRetry,
}: {
  recipes: PageRecipe[];
  categories: RecipeCategory[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const slugParam = searchParams.get('category');
  const query = searchParams.get('q') ?? '';
  const sortParam = searchParams.get('sort');
  const sort: DishGridSort = sortParam === 'name' || sortParam === 'time' || sortParam === 'products'
    ? sortParam
    : 'default';

  const dishes = useMemo(() => globalDishes(recipes), [recipes]);

  /**
   * Плитки: справочник со счётчиками. Если счётчик пришёл с сервера — он и показывается;
   * офлайн/fallback — считаем по каталогу. Категории, которые есть у блюд, но не пришли
   * справочником, добавляем из данных (иначе их блюда пропали бы с витрины).
   */
  const showcaseCategories = useMemo(() => {
    const list = categoriesForShowcase(categories, dishes);
    const names = new Set(list.map((c) => c.name.trim().toLowerCase()));
    const extra: RecipeCategory[] = [];
    for (const dish of dishes) {
      const name = dish.categoryName ?? dish.category;
      if (!name) continue;
      const key = name.trim().toLowerCase();
      if (names.has(key)) continue;
      names.add(key);
      extra.push({ id: -extra.length - 1, name });
    }
    return [...list, ...extra];
  }, [categories, dishes]);

  const activeCategory = useMemo(
    () => findCategoryBySlug(showcaseCategories, slugParam),
    [showcaseCategories, slugParam],
  );

  const patchParams = useCallback((patch: Record<string, string | null>) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const onQuery = useCallback((value: string) => patchParams({ q: value }), [patchParams]);
  const onSort = useCallback(
    (value: DishGridSort) => patchParams({ sort: value === 'default' ? null : value }),
    [patchParams],
  );
  const onBack = useCallback(() => patchParams({ category: null, q: null }), [patchParams]);

  if (slugParam) {
    // Категория из URL: пока данные не пришли — скелетон или пустая сетка без имени;
    // неизвестный слаг после загрузки честно показывает «Пока пусто», а не ошибку.
    const categoryDishes = dishesOfCategory(dishes, activeCategory);
    return (
      <RecipeCategoryScreen
        category={activeCategory}
        slug={slugParam}
        dishes={dishCards(categoryDishes, query, sort)}
        query={query}
        onQuery={onQuery}
        sort={sort}
        onSort={onSort}
        total={categoryDishes.length}
        loading={loading}
        error={error}
        onRetry={onRetry}
        onBack={onBack}
      />
    );
  }

  return (
    <RecipeCategoriesScreen
      categories={showcaseCategories}
      query={query}
      onQuery={onQuery}
      matches={filterDishes(dishes, query).map(toDishCard)}
      totalDishes={dishes.length}
      loading={loading}
      error={error}
      onRetry={onRetry}
      onHome={() => patchParams({ q: null })}
    />
  );
}