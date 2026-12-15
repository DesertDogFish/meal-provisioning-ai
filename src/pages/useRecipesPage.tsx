import { useState, useMemo, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

import { errorDetail } from '../utils/apiError';
import { isMarketViewMode } from '../utils/recipesMarketView';
import type { RecipeCategory, RecipeIngredient, TripSummary } from '../types';
import { MealType } from '../types';
import { api, getRecipes } from '../api/client';
import { getRecipeCategories } from '../api/recipeCategories';
import { recipeMatchesCategory } from '../utils/recipeCategories';
import { readLocalRecipes } from '../offline/localCatalog'; // k314: каталог блюд без сети
import { reconcileFavorites, toggleLocalFavorite } from '../offline/recipeFavorites'; // k2926
import { useToast } from '../components/ToastProvider';
import { useConfirm } from '../components/ConfirmDialog'; // Fix-6 (п.7)
import { useAuth } from '../components/AuthProvider'; // cleanup-п.7: роль — из контекста
export interface Recipe {
  id: string;
  name: string;
  mealType: MealType;
  category?: string;
  categoryId?: number | null;
  categoryName?: string | null;
  cookMinutes?: number;
  baseServings: number;
  caloriesPerServing?: number;
  source?: string;
  ingredients: RecipeIngredient[];
  /** k694: ссылка-источник картинки (только админ). ADR 17. */
  imageUrl?: string | null;
  /** k1693: id байтов картинки в media_assets; экран рисует `mediaUrl(imageAssetId)`. */
  imageAssetId?: number | null;
  imageReady?: boolean | null;
  /** k2926: блюдо в любимых у текущего пользователя (см. offline/recipeFavorites). */
  favorite?: boolean;
}

// cleanup-п.9: mealTypeLabels — из utils/text (единый источник)
/**
 * Задача «убрать any». Тип возвращаемого значения ВЫВОДИТСЯ из самого объекта
 * (ReturnType), а не описывается руками: ручной интерфейс разъехался бы с
 * реализацией при первой правке, и вью молча читала бы несуществующее поле.
 */
export function useRecipesPage() {
  const { showError, showSuccess } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<RecipeCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMealType, setFilterMealType] = useState<MealType | ''>('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterIngredient, setFilterIngredient] = useState<string | null>(() => searchParams.get('ingredient'));
  const [noFireOnly, setNoFireOnly] = useState(false);
  const [selectedRecipe, setSelectedRecipe] = useState<string | null>(null);
  const [menuSheet, setMenuSheet] = useState<Recipe | null>(null);
  const [menuTrips, setMenuTrips] = useState<TripSummary[] | null>(null);
  const [menuTrip, setMenuTrip] = useState<any | null>(null);
  const navigate = useNavigate();
  const [visibleCount, setVisibleCount] = useState(24);
  const { isAdmin } = useAuth();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);

  const openCreate = () => {
    setEditingRecipe(null);
    setEditorOpen(true);
  };

  const openEdit = (recipe: Recipe) => {
    setEditingRecipe(recipe);
    setSelectedRecipe(null);
    setEditorOpen(true);
  };

  const handleDelete = async (recipe: Recipe) => {
    const ok = await confirm({
      title: `Удалить блюдо «${recipe.name}»?`,
      confirmLabel: 'Удалить блюдо',
      message: (
        <>
          Блюдо удалится из справочника вместе с составом ({recipe.ingredients?.length ?? 0} позиций).
          Действие необратимо. Походы, уже спланированные с этим блюдом, не пострадают —
          они живут на копиях (снепшотах). Если блюдо стоит в меню похода, сервер его
          не удалит и вернёт ошибку.
        </>
      ),
    });
    if (!ok) return;
    try {
      await api.del(`/admin/recipes/${recipe.id}`);
      showSuccess('Рецепт удалён');
      setSelectedRecipe(null);
      await loadRecipes();
    } catch (err) {
      showError(errorDetail(err) ?? 'Не удалось удалить рецепт');
    }
  };

  const loadRecipes = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getRecipes();
      setRecipes(data);
      void reconcileFavorites(data).catch(() => undefined);
    } catch (err) {
      console.error('Failed to load recipes:', err);
      const local = await readLocalRecipes();
      if (local.length > 0) {
        console.warn('Каталог блюд загружен из локального кэша:', local.length);
        setRecipes(local);
        setError(null);
      } else {
        setRecipes([]);
        setError('Не удалось загрузить рецепты');
        showError(errorDetail(err) ?? 'Не удалось загрузить рецепты');
      }
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadRecipes();
  }, [loadRecipes]);

  useEffect(() => {
    let alive = true;
    void getRecipeCategories()
      .then((list) => { if (alive) setCategoryOptions(list); })
      .catch(() => { /* офлайн: категории соберём из рецептов */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!editId || loading || recipes.length === 0) return;
    const base = editId.includes('::t') ? editId.split('::t')[0] : editId;
    const target = recipes.find(r => String(r.id) === editId)
      ?? recipes.find(r => String(r.id) === base)
      ?? recipes.find(r => String((r as { snapshotOf?: string }).snapshotOf ?? '') === editId);
    dropParam('edit');
    if (target) openEdit(target);
    else showError('Блюдо для редактирования не найдено в каталоге');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, recipes, loading]);

  useEffect(() => {
    const viewId = searchParams.get('view');
    if (!viewId || loading || recipes.length === 0) return;
    if (isMarketViewMode(viewId)) return;
    const base = viewId.includes('::t') ? viewId.split('::t')[0] : viewId;
    const target = recipes.find(r => String(r.id) === viewId)
      ?? recipes.find(r => String(r.id) === base)
      ?? recipes.find(r => String((r as { snapshotOf?: string }).snapshotOf ?? '') === viewId);
    dropParam('view');
    if (target) setSelectedRecipe(target.id);
    else showError('Блюдо не найдено в каталоге');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, recipes, loading]);

  useEffect(() => {
    const ing = searchParams.get('ingredient');
    setFilterIngredient(prev => (prev === ing ? prev : ing));
  }, [searchParams]);

  const dropParam = useCallback((name: string) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete(name);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const categories = useMemo<RecipeCategory[]>(() => {
    if (categoryOptions.length > 0) return categoryOptions;
    const seen = new Set<string>();
    const fallback: RecipeCategory[] = [];
    for (const r of recipes) {
      const name = r.categoryName ?? r.category;
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      fallback.push({ id: -fallback.length - 1, name });
    }
    return fallback.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [categoryOptions, recipes]);

  const filtered = useMemo(() => {
    return recipes.filter(r => {
      if (search) {
        const searchLower = search.toLowerCase();
        const nameMatch = r.name.toLowerCase().includes(searchLower);
        const ingredientMatch = r.ingredients.some(ri => 
          ri.ingredient?.name.toLowerCase().includes(searchLower)
        );
        if (!nameMatch && !ingredientMatch) return false;
      }
      
      if (filterMealType && r.mealType !== filterMealType) return false;
      
      if (filterCategory) {
        const cat = categories.find(c => String(c.id) === filterCategory) ?? null;
        if (!recipeMatchesCategory(r, cat)) return false;
      }

      if (filterIngredient) {
        const hit = (r.ingredients ?? []).some((ri) =>
          String(ri.ingredientId ?? ri.ingredient?.id ?? '') === String(filterIngredient));
        if (!hit) return false;
      }
      
      if (noFireOnly && r.cookMinutes !== 0) return false;
      
      return true;
    });
  }, [recipes, search, filterMealType, filterCategory, filterIngredient, noFireOnly, categories]);

  const filterIngredientName = useMemo(() => {
    if (!filterIngredient) return null;
    for (const r of recipes) {
      for (const ri of (r.ingredients ?? [])) {
        if (String(ri.ingredientId ?? ri.ingredient?.id ?? '') === String(filterIngredient)) {
          return ri.ingredient?.name ?? ri.ingredientName ?? 'продукт';
        }
      }
    }
    return 'продукт';
  }, [recipes, filterIngredient]);

  const counts = useMemo(() => {
    const all = recipes.length;
    const breakfast = recipes.filter(r => r.mealType === 'BREAKFAST').length;
    const lunch = recipes.filter(r => r.mealType === 'LUNCH').length;
    const dinner = recipes.filter(r => r.mealType === 'DINNER').length;
    const snack = recipes.filter(r => r.mealType === 'SNACK').length;
    const noFire = recipes.filter(r => r.cookMinutes === 0).length;
    return { all, breakfast, lunch, dinner, snack, noFire };
  }, [recipes]);

  const resetFilters = () => {
    setSearch('');
    setFilterMealType('');
    setFilterCategory('');
    setNoFireOnly(false);
    if (filterIngredient) {
      setFilterIngredient(null);
      dropParam('ingredient');
    }
  };

  const selected = recipes.find(r => r.id === selectedRecipe);

  const toggleFavorite = useCallback(async (recipe: Recipe) => {
    const id = String(recipe.id);
    const next = !(recipe.favorite ?? false);
    setRecipes(prev => prev.map(r => String(r.id) === id ? { ...r, favorite: next } : r));
    try {
      await toggleLocalFavorite(id, next);
      showSuccess(next ? 'Блюдо в любимых' : 'Убрали из любимых');
    } catch (err) {
      setRecipes(prev => prev.map(r => String(r.id) === id ? { ...r, favorite: !next } : r));
      showError(errorDetail(err) ?? 'Не удалось сохранить отметку «любимое»');
    }
  }, [showError, showSuccess]);

  return {
    categories,
    counts,
    dropParam,
    editingRecipe,
    editorOpen,
    error,
    filterCategory,
    filterIngredient,
    filterIngredientName,
    filterMealType,
    filtered,
    handleDelete,
    loadRecipes,
    loading,
    menuSheet,
    menuTrip,
    menuTrips,
    navigate,
    noFireOnly,
    openCreate,
    openEdit,
    recipes,
    resetFilters,
    search,
    searchParams,
    selected,
    selectedRecipe,
    setEditingRecipe,
    setEditorOpen,
    setError,
    setFilterCategory,
    setFilterIngredient,
    setFilterMealType,
    setLoading,
    setMenuSheet,
    setMenuTrip,
    setMenuTrips,
    setNoFireOnly,
    setRecipes,
    setSearch,
    setSearchParams,
    setSelectedRecipe,
    setVisibleCount,
    visibleCount,
    showError,
    showSuccess,
    confirm,
    confirmDialog,
    isAdmin,
    toggleFavorite,
  };
}
