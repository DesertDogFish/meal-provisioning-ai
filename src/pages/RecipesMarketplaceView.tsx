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
  /** k1736 (S3): режим витрины — ?view=tiles|rail|list, умолчание «плитки». */
  const view = parseMarketView(searchParams.get('view'));
  // Режим меняется: категория из адреса больше не делит экран (макет сбрасывает её).
  const categoryMode = isCategoryView(view);
  const sort: DishGridSort = sortParam === 'name' || sortParam === 'time' || sortParam === 'products'
    ? sortParam
    : 'default';
  /** k2926: ?fav=1 — «только любимые». В адресе, а не в useState: фильтр переживает возврат из детали. */
  const favOnly = searchParams.get('fav') === '1';

  const dishes = useMemo(() => globalDishes(recipes), [recipes]);
  /** Сердце-фильтр сужает ВСЁ, что витрина показывает (категории, рейку, список). */
  const visibleDishes = useMemo(
    () => (favOnly ? dishes.filter((d) => d.favorite === true) : dishes),
    [dishes, favOnly],
  );
  const favoriteCount = useMemo(() => dishes.filter((d) => d.favorite === true).length, [dishes]);
  /** Клик по сердцу карточки: id → блюдо страницы (у неё состояние и слой синка). */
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

  /**
   * k1736 (S3): адрес витрины, куда вернуться из детали блюда.
   *
   * ?view= занят id блюда (k1691/k1693), поэтому «куда вернуться» едет отдельным
   * ?return=. Без параметра собираем адрес текущего экрана; категория берётся из
   * слага, а режим — из ?view= (он ещё не перезаписан хуком к моменту рендера
   * сетки: ссылку строим до перехода).
   */
  const returnHref = useMemo(() => {
    const base = marketReturnHref(view === 'list' ? 'tiles' : view, slugParam, query, sort);
    // k2926: фильтр живёт в адресе и должен пережить возврат из детали блюда.
    if (!favOnly) return base;
    return `${base}${base.includes('?') ? '&' : '?'}fav=1`;
  }, [view, slugParam, query, sort, favOnly]);

  /* ---------------- выбор → корзина → лист → отправка ---------------- */

  const [targetOpen, setTargetOpen] = useState(false);
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [tripsLoading, setTripsLoading] = useState(false);
  /** k1691 (срез 5, шаг 9): список походов не пришёл и кэша нет — лист говорит об этом. */
  const [tripsOffline, setTripsOffline] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  /**
   * Походы для листа: кэш сразу (офлайн тоже), свежий ответ — поверх.
   *
   * Офлайн решается честно: упавший запрос при непустом кэше — работаем по копии
   * (лист открывается и отправка уходит в очередь); упавший запрос с ПУСТЫМ кэшем —
   * это не «нет походов», а «не смогли узнать», и лист не должен предлагать
   * «Сначала создайте поход» человеку, у которого походы есть.
   */
  const loadTrips = useCallback(async () => {
    const cached = readCachedTrips();
    if (cached.length > 0) setTrips(cached);
    setTripsOffline(false);
    setTripsLoading(true);
    try {
      const fresh = await api.get<Trip[]>('/trips');
      setTrips(fresh);
      // Свежий ответ — новая локальная копия: следующий офлайн-заход увидит её.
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
      // Пачка атомарна: показываем причину и остаёмся в листе — выбор на месте.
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
    // Отправлено — корзина пуста и лист закрыт; выбор сбрасывается.
    selection.clear();
    setTargetOpen(false);
  }, [dishes, selection, sending, showInfo, showSuccess]);

  // Лист закрыт (в том числе Esc/кликом вне) — ошибка сервера уже не актуальна.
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

  /* ---------------- экраны ---------------- */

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
  const onView = useCallback(
    (next: MarketView) => patchParams(viewPatch(next)),
    [patchParams],
  );

  const selectionProps = {
    isSelected: selection.isSelected,
    onToggle: selection.toggle,
    selecting: sending,
  };

  /**
   * k1736 (S3): переключатель вида отдаём в шапку после монтирования (как подпись
   * витрины, см. headSub). Без слота (тесты, изолированный рендер) он стоит
   * первой строкой экрана — тот же узел и тот же data-testid.
   */
  // Переключатель рисуется здесь только без шапки (headerView=false).
  const localSwitch = headerView ? null : <MarketViewSwitch view={view} onChange={onView} />;

  // k1736 (S2): колонка витрины — .rm-page макета (max-width 900px на десктопе).
  // Без неё .rm-screen тянулся на всю ширину main, и плитка категории выходила
  // 302 px вместо макетных 292 (замер 1280×800).
  if (categoryMode && slugParam) {
    // Категория из URL: пока данные не пришли — скелетон или пустая сетка без имени;
    // неизвестный слаг после загрузки честно показывает «Пока пусто», а не ошибку.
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

  /**
   * k1736 (S3): режим «рейка» БЕЗ категории в адресе.
   *
   * Макет recipes-market.js renderContent(): ветка `else if (rail)` стоит до
   * `else if (category)` и всегда рисует .rm-layout = .rm-rail + сетка; без
   * выбранной категории catName(category || 'all') и dishesOf(category) дают
   * «Все» и весь каталог. Ссылки рейки сами несут категорию (режим в адресе
   * сохраняется), поэтому пустой слаг — это «Все», а не «плитки».
   * Без этой ветки ?view=rail без категории молча показывал каталог плитками
   * (регрессия S3 части 2: рейку рисовал только RecipeCategoryScreen).
   */
  if (view === 'rail') {
    return (
      <div className="rm-page" data-recipe-favorites={mobile ? 'mobile' : 'web'}>
        {localSwitch && <div className="rm-head-side rm-head-side--local">{localSwitch}</div>}
        {/* k1736 (S5): порядок как в макете recipes-market.js:182-184 — СНАЧАЛА
            .rm-search, затем .rm-label и .rm-layout (было наоборот: подпись «Блюда»
            стояла над поиском, из-за чего блоки съезжали на 9-15 px). */}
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
          {/* activeSlug=null — «Все»: категория не выбрана, как в макете (category || 'all'). */}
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
        /* k1736 (S3): веб-тулбар макета recipes-web.html — «Категория: все ⌄»,
           «Сбросить», поиск. Только на вебе и не в «списке» (list-режим не трогаем:
           у него свой сегмент категорий и своя строка «Все блюда · N»). */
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
