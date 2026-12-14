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
  const { confirm, dialog: confirmDialog } = useConfirm(); // Fix-6 (п.7)
  // U37 (список 26.10): переход из похода «Изменить блюдо в справочнике» ведёт на
  // /recipes?edit=<id> — редактор должен открыться СРАЗУ, а не искать блюдо руками.
  const [searchParams, setSearchParams] = useSearchParams();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  // k837: справочник категорий (GET /recipe-categories); офлайн — fallback из рецептов.
  const [categoryOptions, setCategoryOptions] = useState<RecipeCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMealType, setFilterMealType] = useState<MealType | ''>('');
  const [filterCategory, setFilterCategory] = useState('');
  // navigation-п.6: фильтр по ингредиенту — deep-link /recipes?ingredient=<id>
  // из таблицы продуктов («В рецептах: N»). Параметр ЖИВЁТ в URL (shareable),
  // чистится только явным сбросом (✕ на чипе / «Сбросить фильтры»).
  const [filterIngredient, setFilterIngredient] = useState<string | null>(() => searchParams.get('ingredient'));
  const [noFireOnly, setNoFireOnly] = useState(false);
  const [selectedRecipe, setSelectedRecipe] = useState<string | null>(null);
  // подзадача 10 (30.10.2026): «В меню» — sheet с выбором похода и дня
  const [menuSheet, setMenuSheet] = useState<Recipe | null>(null);
  const [menuTrips, setMenuTrips] = useState<TripSummary[] | null>(null);
  const [menuTrip, setMenuTrip] = useState<any | null>(null);
  const navigate = useNavigate();
  const [visibleCount, setVisibleCount] = useState(24);
  // cleanup-п.7: роль для админ-действий каталога — из AuthContext
  // (ошибка /auth/me означает «не админ», а не поломку страницы — как раньше).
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
    // U16 (список багов 25.10) + Fix-6 (п.7): блюда — сущность верхнего уровня.
    // Походы с V20 живут на снапшотах рецептов, клиентская блокировка устарела —
    // сервер гарантирует изоляцию. Подтверждение — брендовым диалогом.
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
      // k2926: серверный ответ — правда для офлайн-фильтра «любимые», кроме
      // отметок, которые ещё лежат в очереди синка (их не перетираем).
      void reconcileFavorites(data).catch(() => undefined);
    } catch (err) {
      console.error('Failed to load recipes:', err);
      // k314 (k307 «офлайн на всех экранах»): сеть недоступна — экран живёт на
      // локальном каталоге из IndexedDB (его наполняет catalogSync). Ошибку не
      // показываем и тост не поднимаем: пользователь видит данные, а не тупик.
      const local = await readLocalRecipes();
      if (local.length > 0) {
        console.warn('Каталог блюд загружен из локального кэша:', local.length);
        setRecipes(local);
        setError(null);
      } else {
        // ЗАДАЧА 3: тост + сброс устаревшего каталога (кэша нет — прежнее поведение)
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

  // U37: авто-открытие редактора по ?edit=<recipeId> после загрузки каталога.
  // Параметр чистим сразу (replace), чтобы повторный рендер не открывал модалку вновь.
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

  // navigation-п.5: ?view=<id> — открыть карточку блюда (deep-link из меню похода:
  // sheet снепшота → «В справочнике»). Резолв тот же, что у ?edit= (U37): прямой id,
  // mock-суффикс '::t…', snapshotOf-копия. Параметр чистим сразу (replace).
  useEffect(() => {
    const viewId = searchParams.get('view');
    if (!viewId || loading || recipes.length === 0) return;
    // k1736 (S3): с того же имени ?view= живёт режим витрины (tiles|rail|list).
    // Режим — не id блюда: его не резолвим и не вычищаем (иначе возврат из детали
    // терял режим и показывал «плитки» вместо рейки).
    if (isMarketViewMode(viewId)) return;
    const base = viewId.includes('::t') ? viewId.split('::t')[0] : viewId;
    const target = recipes.find(r => String(r.id) === viewId)
      ?? recipes.find(r => String(r.id) === base)
      ?? recipes.find(r => String((r as { snapshotOf?: string }).snapshotOf ?? '') === viewId);
    // Чистим только СВОЙ id, не трогая остальные параметры адреса.
    dropParam('view');
    if (target) setSelectedRecipe(target.id);
    else showError('Блюдо не найдено в каталоге');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, recipes, loading]);

  // navigation-п.6: ?ingredient= — единственный «липкий» параметр фильтра; при
  // навигации внутри страницы (переход по ссылке «В рецептах» без размонтирования)
  // синхронизируем состояние с URL.
  useEffect(() => {
    const ing = searchParams.get('ingredient');
    setFilterIngredient(prev => (prev === ing ? prev : ing));
  }, [searchParams]);

  /** Убрать свой параметр из URL, НЕ затирая остальные (ingredient/edit/view). */
  const dropParam = useCallback((name: string) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete(name);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // k837: категории — из справочника; fallback (офлайн) — из рецептов.
  // Одинаковые имена без учёта регистра не дублируются.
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

  // Фильтрация
  const filtered = useMemo(() => {
    return recipes.filter(r => {
      // Поиск по названию или ингредиентам
      if (search) {
        const searchLower = search.toLowerCase();
        const nameMatch = r.name.toLowerCase().includes(searchLower);
        const ingredientMatch = r.ingredients.some(ri => 
          ri.ingredient?.name.toLowerCase().includes(searchLower)
        );
        if (!nameMatch && !ingredientMatch) return false;
      }
      
      // Фильтр по типу приёма
      if (filterMealType && r.mealType !== filterMealType) return false;
      
      // Фильтр по категории: id из справочника, для legacy/mock без id — имя.
      if (filterCategory) {
        const cat = categories.find(c => String(c.id) === filterCategory) ?? null;
        if (!recipeMatchesCategory(r, cat)) return false;
      }

      // navigation-п.6: фильтр по ингредиенту (id продукта)
      if (filterIngredient) {
        const hit = (r.ingredients ?? []).some((ri) =>
          String(ri.ingredientId ?? ri.ingredient?.id ?? '') === String(filterIngredient));
        if (!hit) return false;
      }
      
      // Без огня (bugs-recipes-catalog п.2: прежде «Только без огня»)
      if (noFireOnly && r.cookMinutes !== 0) return false;
      
      return true;
    });
  }, [recipes, search, filterMealType, filterCategory, filterIngredient, noFireOnly, categories]);

  // navigation-п.6: имя продукта для чипа — из состава любого подходящего рецепта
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

  // Подсчёт для чипов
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
      dropParam('ingredient'); // navigation-п.6: сброс убирает параметр из URL
    }
  };

  const selected = recipes.find(r => r.id === selectedRecipe);

  /**
   * k2926: пометить/снять «любимое». Сначала экран (сердце краснеет сразу),
   * затем слой синхронизации; его сбой откатывает оптимистичную правку и
   * говорит об этом тостом, а не оставляет ложное сердце.
   */
  const toggleFavorite = useCallback(async (recipe: Recipe) => {
    const id = String(recipe.id);
    const next = !(recipe.favorite ?? false);
    setRecipes(prev => prev.map(r => String(r.id) === id ? { ...r, favorite: next } : r));
    try {
      await toggleLocalFavorite(id, next);
    } catch (err) {
      setRecipes(prev => prev.map(r => String(r.id) === id ? { ...r, favorite: !next } : r));
      showError(errorDetail(err) ?? 'Не удалось сохранить отметку «любимое»');
    }
  }, [showError]);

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
