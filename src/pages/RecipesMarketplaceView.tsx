import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';

import { api } from '../api/client';
import RecipeBasket from '../components/recipes/RecipeBasket';
import RecipeTargetSheet, { type TargetChoice } from '../components/recipes/RecipeTargetSheet';
import { useToast } from '../components/ToastProvider';
import { useRecipeSelection } from '../components/recipes/useRecipeSelection';
import {
  sendRecipesToMeal,
  type SendResult,
  type SendTarget,
} from '../components/recipes/sendRecipesToMeal';
import { cacheTrips, readCachedTrips } from '../offline/tripCache';
import type { Trip } from '../types/tripDetail';
import { errorDetail } from '../utils/apiError';
import type { RecipeCategory } from '../types';
import {
  categoriesForShowcase, dishCards, dishesOfCategory, filterDishes, findCategoryBySlug,
  globalDishes, toDishCard,
} from '../utils/recipesMarketplace';
import type { DishGridSort } from '../components/recipes/DishGrid';
import RecipeCategoriesScreen from '../components/recipes/RecipeCategoriesScreen';
import RecipeCategoryRail from '../components/recipes/RecipeCategoryRail';
import RecipeCategoryScreen from '../components/recipes/RecipeCategoryScreen';
import DishGrid, { DISH_SORT_OPTIONS } from '../components/recipes/DishGrid';
import FavoriteFilterButton from '../components/recipes/FavoriteFilterButton';
import MarketViewSwitch from '../components/recipes/MarketViewSwitch';
import {
  isCategoryView, marketReturnHref, parseMarketView, viewPatch, type MarketView,
} from '../utils/recipesMarketView';

import type { Recipe as PageRecipe } from './useRecipesPage';

import '../styles/recipes-market.css';
import '../styles/recipe-favorites.css';

/**
 * k1691: витрина «категории → сетка блюд → отправка в поход».
 *
 * Срез 3 (шаги 4–5): URL — источник правды по экрану: ?category=<slug> открывает
 * категорию, ?q=<поиск> держит запрос, ?sort= — сортировку.
 *
 * Срез 4 (шаги 6–8): поверх экрана живёт корзина. Выбор — состояние компонента
 * (useRecipeSelection), а не URL: переход «категория → категория» и возврат из
 * детали блюда его не теряют. Корзина открывает лист «Куда положить?»
 * (поход → день → приём) и отправляет пачку одним POST meals:batch; без сети —
 * createLocalMeal на каждое блюдо, в штатную очередь.
 *
 * Хук useRecipesPage по-прежнему владеет данными (загрузка, офлайн-кэш, ошибка);
 * здесь — только вид, выбор и отправка.
 */
export default function RecipesMarketplaceView({
  recipes, categories, loading, error, onRetry, headSub, headerView = false, onCreate, mobile = false,
  onToggleFavorite,
}: {
  recipes: PageRecipe[];
  categories: RecipeCategory[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /**
   * k1736 (S2): подпись «N категорий · M блюд» уходит в шапку страницы (head-sub) —
   * в макете она стоит под заголовком «Блюда» (recipes-market.css: .rm-sub внутри
   * .rm-head), а не отдельной строкой над поиском. Витрина отдаёт подпись наверх
   * через onSub, чтобы не держать два источника счётчика.
   */
  headSub?: (sub: ReactNode | null) => void;
  /**
   * k1736 (S3): переключатель вида «плитки / рейка / список» рисует шапка
   * (RecipesPage, .head-actions / PageHero). Без шапки (тесты, изолированный
   * рендер) срез рисует тот же переключатель первой строкой экрана.
   */
  headerView?: boolean;
  /** «Создать блюдо» из пустого каталога — открывает редактор (владеет страница). */
  onCreate?: () => void;
  /** k1736 (S3): мобильная раскладка — веб-тулбар макета (.toolbar) не рисуем. */
  mobile?: boolean;
  /** k2926: пометить/снять «любимое» (состояние и синк ведёт страница). */
  onToggleFavorite?: (recipe: PageRecipe) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { showSuccess, showInfo } = useToast();
  const slugParam = searchParams.get('category');
  const query = searchParams.get('q') ?? '';
  const sortParam = searchParams.get('sort');
  const view = parseMarketView(searchParams.get('view'));
  const categoryMode = isCategoryView(view);
  const sort: DishGridSort = sortParam === 'name' || sortParam === 'time' || sortParam === 'products'
    ? sortParam
    : 'default';
  const favOnly = searchParams.get('fav') === '1';

  const dishes = useMemo(() => globalDishes(recipes), [recipes]);
  const visibleDishes = useMemo(
    () => (favOnly ? dishes.filter((d) => d.favorite === true) : dishes),
    [dishes, favOnly],
  );
  const favoriteCount = useMemo(() => dishes.filter((d) => d.favorite === true).length, [dishes]);
  const toggleFavoriteById = useCallback((id: string) => {
    const target = recipes.find((r) => String(r.id) === String(id));
    if (target) onToggleFavorite?.(target);
  }, [recipes, onToggleFavorite]);
  const toggleFavFilter = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (next.get('fav') === '1') next.delete('fav');
      else next.set('fav', '1');
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const selection = useRecipeSelection(dishes);

  const returnHref = useMemo(() => {
    const base = marketReturnHref(view === 'list' ? 'tiles' : view, slugParam, query, sort);
    if (!favOnly) return base;
    return `${base}${base.includes('?') ? '&' : '?'}fav=1`;
  }, [view, slugParam, query, sort, favOnly]);


  const [targetOpen, setTargetOpen] = useState(false);
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [tripsLoading, setTripsLoading] = useState(false);
  const [tripsOffline, setTripsOffline] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    const cached = readCachedTrips();
    if (cached.length > 0) setTrips(cached);
    setTripsOffline(false);
    setTripsLoading(true);
    try {
      const fresh = await api.get<Trip[]>('/trips');
      setTrips(fresh);
      cacheTrips(fresh);
    } catch {
      if (cached.length > 0) setTrips(cached);
      else { setTrips(null); setTripsOffline(true); }
    } finally {
      setTripsLoading(false);
    }
  }, []);

  const openTarget = useCallback(() => {
    if (selection.count === 0) return;
    setSendError(null);
    setTripsOffline(false);
    setTargetOpen(true);
    void loadTrips();
  }, [selection.count, loadTrips]);

  const closeTarget = useCallback(() => {
    setTargetOpen(false);
    setSendError(null);
  }, []);

  const submit = useCallback(async (choice: TargetChoice) => {
    if (sending) return;
    const chosen = dishes
      .filter((d) => selection.ids.includes(String(d.id)))
      .sort((a, b) => selection.ids.indexOf(String(a.id)) - selection.ids.indexOf(String(b.id)));
    if (chosen.length === 0) return;

    const target: SendTarget = {
      tripId: String(choice.trip.id),
      dayId: choice.dayId,
      mealType: choice.mealType,
    };

    setSending(true);
    setSendError(null);
    let result: SendResult;
    try {
      result = await sendRecipesToMeal(
        chosen.map((d) => ({ id: String(d.id) })),
        target,
      );
    } catch (err) {
      setSendError(errorDetail(err) ?? 'Не удалось добавить блюда в поход');
      return;
    } finally {
      setSending(false);
    }

    const dayText = `день ${choice.dayIndex}`;
    if (result.mode === 'offline') {
      showInfo(
        `Нет сети: ${result.sent} — в ${dayText} похода «${choice.trip.name}», уйдут при синхронизации`,
      );
    } else {
      showSuccess(
        `Добавлено ${result.sent} — ${dayText} похода «${choice.trip.name}»`,
      );
    }
    selection.clear();
    setTargetOpen(false);
  }, [dishes, selection, sending, showInfo, showSuccess]);

  useEffect(() => {
    if (!targetOpen && sendError) setSendError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetOpen]);

  const basket = (
    <RecipeBasket
      selected={dishes.filter((d) => selection.isSelected(String(d.id))).map(toDishCard)}
      onClear={selection.clear}
      onOpen={openTarget}
      disabled={sending}
      liveText={selection.liveText}
    />
  );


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
  const onView = useCallback(
    (next: MarketView) => patchParams(viewPatch(next)),
    [patchParams],
  );

  const selectionProps = {
    isSelected: selection.isSelected,
    onToggle: selection.toggle,
    selecting: sending,
  };

  const localSwitch = headerView ? null : <MarketViewSwitch view={view} onChange={onView} />;

  if (categoryMode && slugParam) {
    const categoryDishes = dishesOfCategory(visibleDishes, activeCategory);
    return (
      <div className="rm-page" data-recipe-favorites={mobile ? 'mobile' : 'web'}>
        {localSwitch && <div className="rm-head-side rm-head-side--local">{localSwitch}</div>}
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
          view={view === 'rail' ? 'rail' : 'tiles'}
          categories={showcaseCategories}
          totalDishes={dishes.length}
          returnTo={returnHref}
          onCreate={onCreate}
          favOnly={favOnly}
          onToggleFav={toggleFavFilter}
          favoriteCount={favoriteCount}
          onToggleFavorite={toggleFavoriteById}
          {...selectionProps}
        />
        {basket}
        {targetOpen && (
          <RecipeTargetSheet
            trips={trips}
            loading={tripsLoading}
            offline={tripsOffline}
            count={selection.count}
            submitting={sending}
            error={sendError}
            onSubmit={submit}
            onClose={closeTarget}
            onRetry={loadTrips}
          />
        )}
      </div>
    );
  }

  if (view === 'rail') {
    return (
      <div className="rm-page" data-recipe-favorites={mobile ? 'mobile' : 'web'}>
        {localSwitch && <div className="rm-head-side rm-head-side--local">{localSwitch}</div>}
        <div className="rm-search">
          <Search size={18} aria-hidden />
          <input
            className="rm-search-input"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Найти блюдо…"
            aria-label="Найти блюдо"
            type="search"
            data-testid="dish-search"
          />
          {query && (
            <button type="button" className="rm-search-clear" onClick={() => onQuery('')} aria-label="Очистить поиск">
              <X size={16} aria-hidden />
            </button>
          )}
          <FavoriteFilterButton active={favOnly} count={favoriteCount} onToggle={toggleFavFilter} />
        </div>
        <div className="rm-label rm-label-row">
          <span>Блюда</span>
          <label className="rm-sort">
            <span className="rm-sr-only">Сортировка блюд</span>
            <select
              value={sort}
              onChange={(e) => onSort(e.target.value as DishGridSort)}
              data-testid="dish-sort"
            >
              {DISH_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="rm-layout" data-testid="market-rail-layout">
          <RecipeCategoryRail categories={showcaseCategories} activeSlug={null} totalDishes={dishes.length} />
          <div className="rm-rail-body">
            <div className="rm-label">{favOnly ? 'Любимые' : 'Все'} · {visibleDishes.length}</div>
            <DishGrid
              dishes={dishCards(visibleDishes, query, sort)}
              loading={loading}
              error={error}
              onRetry={onRetry}
              returnTo={returnHref}
              onToggleFavorite={toggleFavoriteById}
              emptyFavorites={favOnly && !query.trim()}
              onResetSearch={favOnly ? () => { onQuery(''); toggleFavFilter(); } : undefined}
              {...selectionProps}
            />
          </div>
        </div>
        {basket}
        {targetOpen && (
          <RecipeTargetSheet
            trips={trips}
            loading={tripsLoading}
            offline={tripsOffline}
            count={selection.count}
            submitting={sending}
            error={sendError}
            onSubmit={submit}
            onClose={closeTarget}
            onRetry={loadTrips}
          />
        )}
      </div>
    );
  }

  return (
    <div className={`rm-page${view === 'list' ? ' rm-page--list' : ''}`} data-recipe-favorites={mobile ? 'mobile' : 'web'}>
      {localSwitch && <div className="rm-head-side rm-head-side--local">{localSwitch}</div>}
      <RecipeCategoriesScreen
        categories={showcaseCategories}
        query={query}
        onQuery={onQuery}
        matches={filterDishes(visibleDishes, query).map(toDishCard)}
        totalDishes={dishes.length}
        loading={loading}
        error={error}
        onRetry={onRetry}
        onHome={() => patchParams({ q: null })}
        headSub={headSub}
        view={view === 'list' ? 'list' : 'tiles'}
        onCreate={onCreate}
        toolbar={!mobile}
        activeSlug={slugParam}
        onCategory={(slug) => patchParams({ category: slug })}
        onReset={() => patchParams({ q: null, category: null })}
        favOnly={favOnly}
        onToggleFav={toggleFavFilter}
        favoriteCount={favoriteCount}
        onToggleFavorite={toggleFavoriteById}
        {...selectionProps}
      />
      {basket}
      {targetOpen && (
        <RecipeTargetSheet
          trips={trips}
          loading={tripsLoading}
          offline={tripsOffline}
          count={selection.count}
          submitting={sending}
          error={sendError}
          onSubmit={submit}
          onClose={closeTarget}
          onRetry={loadTrips}
        />
      )}
    </div>
  );
}
