import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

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
import RecipeCategoryScreen from '../components/recipes/RecipeCategoryScreen';
import MarketViewSwitch from '../components/recipes/MarketViewSwitch';
import { isCategoryView, parseMarketView, viewPatch, type MarketView } from '../utils/recipesMarketView';

import type { Recipe as PageRecipe } from './useRecipesPage';

import '../styles/recipes-market.css';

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
  recipes, categories, loading, error, onRetry, headSub, headerView = false, onCreate,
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

  const dishes = useMemo(() => globalDishes(recipes), [recipes]);
  const selection = useRecipeSelection(dishes);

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
    const categoryDishes = dishesOfCategory(dishes, activeCategory);
    return (
      <div className="rm-page">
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

  return (
    <div className="rm-page">
      {localSwitch && <div className="rm-head-side rm-head-side--local">{localSwitch}</div>}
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
        headSub={headSub}
        view={view === 'list' ? 'list' : 'tiles'}
        onCreate={onCreate}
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
