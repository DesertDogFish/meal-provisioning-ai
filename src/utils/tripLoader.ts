/**
 * План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.6): ЕДИНЫЙ загрузчик
 * данных похода. Раньше свой Promise.all из 6–7 запросов был у страницы похода
 * (useTripDetail), у отчёта (TripReportPage), у печати (TripPrintPage) и у
 * этапа ④ (PriceOverridesTab) — четыре параллельных пайплайна с расходящимися
 * деталями (печать считала сырыми калькуляторами, отчёт не знал серверных
 * оверрайдов). Теперь один модуль, три потребителя:
 *
 *   loadTripBundle(tripId, { withProducts }) — сырой набор (запросы);
 *   loadTripView(tripId, opts)               — набор + deriveTripView
 *                                              (стейдж фактов/исключений/отметок
 *                                              поверх серверных оверрайдов).
 *
 * Расхождения print-расчётов и deriveTripView устранены в пользу deriveTripView
 * (критерий п.6; печать больше не считает сырыми calculateMenuByDays/…).
 */
import { api, getRecipes, getTripRecipes } from '../api/client';
import { getManualItems, type TripManualItem } from '../api/tripManualItems';
import { getTripEdits, type TripIngredientEdit } from '../api/tripEdits';
import { getServerExclusions } from '../api/shoppingExclusions';
import { getAmountOverrides } from '../api/amountOverrides';
import type { Trip, Recipe, Price } from '../types/tripDetail';
import type { Ingredient } from '../types';
import { cacheTripDetail, readCachedTripDetail } from '../offline/tripDetailCache';
import { hydrateAmountOverrides, hydrateChecksGrand } from '../offline/tripEditStaging';

import { loadActualPrices, loadExcluded, loadBought, refreshBoughtFromServer, withSoftTimeout, BOUGHT_SYNC_SOFT_TIMEOUT_MS, type ActualPriceDraft } from './tripStaging';
import { categoryName } from './format';
import { deriveTripView, type TripView, type TripViewInput } from './tripDerived';
import { sortTripMeals } from './mealOrder';

export interface TripBundle {
  trip: Trip;
  recipes: Recipe[];
  /** V20: trip-scoped копии блюд (снепшоты) */
  tripRecipes: Recipe[];
  /** V20: цены конкретного похода (замороженный план) */
  prices: Price[];
  /** U30: серверные правки состава */
  tripEdits: TripIngredientEdit[];
  /** U40: ручные позиции (к дню и к походу) */
  manualItems: TripManualItem[];
  /** U38/U40: справочник продуктов (фасовка/категории); пусто без withProducts */
  products: Ingredient[];
  /** серверные факт-цены (чек, введённый в другой сессии) — фолбэк стейджа */
  serverOverrides: Record<string, ActualPriceDraft>;
  /** k1681: серверные правки количества («нужно») — оверрайды закупки */
  amountOverrides?: Record<string, number>;
  /** k332: бандл поднят из локального кэша (сервер не ответил) — UI не показывает
   * ошибку. undefined — данные свежие с сервера. */
  fromCache?: boolean;
  /** k706: серверная оценка итога, если часть цен не введена. */
  shoppingEstimate?: { estimated: boolean; estimatedTotal: number };
  /** k1680: средняя цена продукта за единицу (`items[].avgUnitPrice` из summary). */
  avgUnitPrices?: Record<string, number>;
}

export interface LoadTripOptions {
  /** нужен ли справочник /admin/products (фасовка/категории чеклиста).
   * Страница похода и печать — да; in-app отчёт — нет (не-админ не имеет доступа). */
  withProducts?: boolean;
}

/**
 * k332: сколько максимум ждём запросы бандла. Без этого GET /trips/{id} при
 * офлайне/плохой сети не резолвится никогда — страница похода висит в спиннере.
 * Главный запрос по таймауту уходит в локальный кэш (see tripDetailCache),
 * опциональные — отдаются пустыми (best effort, как и при ошибке).
 */
export const TRIP_LOAD_TIMEOUT_MS = 8000;

/** Все запросы данных похода — одним пакетом (best effort для опциональных). */
export async function loadTripBundle(tripId: string, opts: LoadTripOptions = {}): Promise<TripBundle> {
  const mainReq = api.get<Trip>(`/trips/${tripId}`);
  const rawTrip = await withSoftTimeout(mainReq, TRIP_LOAD_TIMEOUT_MS);
  // Приёмы в одном порядке везде: завтрак → перекус → обед → ужин.
  const trip = rawTrip ? sortTripMeals(rawTrip) : rawTrip;
  if (!trip) {
    // Сервер не ответил (ошибка/таймаут): последний успешный бандл из кэша.
    const cached = readCachedTripDetail(String(tripId));
    if (cached) return { ...cached.bundle, fromCache: true };
    // Кэша нет — ошибку отдаём как раньше (она содержательнее ошибки таймаута);
    // само ожидание mainReq не висит: ограничитель уже отвалился, значит запрос
    // либо отклонён, либо его таймаут где-то дальше (fetch-таймаут клиента) —
    // исход мы не ждём, но и бандл из ничего собрать нельзя.
    await mainReq;
    throw new Error(`Не удалось загрузить данные похода ${tripId}`);
  }
  // k332: опциональные запросы — тоже по таймауту (withSoftTimeout гасит и
  // ошибку, и повисание → пусто/дефолт, как раньше делал .catch).
  const [recipes, prices, tripRecipes, tripEdits, manualItems, productsData, serverOvs, shoppingSummary, amountOvs] = await Promise.all([
    withSoftTimeout(getRecipes(), TRIP_LOAD_TIMEOUT_MS).then(v => v ?? [] as Recipe[]),
    // V20: цены КОНКРЕТНОГО похода (trip-scoped копии продуктов)
    withSoftTimeout(api.get<Price[]>(`/trips/${tripId}/prices`), TRIP_LOAD_TIMEOUT_MS).then(v => v ?? [] as Price[]),
    // V20 + Release-1.0: копии блюд через getTripRecipes (нормализация плоских DTO)
    withSoftTimeout(getTripRecipes(String(tripId)), TRIP_LOAD_TIMEOUT_MS).then(v => v ?? [] as Recipe[]),
    withSoftTimeout(getTripEdits(String(tripId)), TRIP_LOAD_TIMEOUT_MS).then(v => v ?? [] as TripIngredientEdit[]),
    withSoftTimeout(getManualItems(String(tripId)), TRIP_LOAD_TIMEOUT_MS).then(v => v ?? [] as TripManualItem[]),
    opts.withProducts
      // Задача «убрать any»: бэкенд отдаёт Spring Page, mock — массив.
      ? withSoftTimeout(
          api.get<Ingredient[] | { content?: Ingredient[] }>('/admin/products', { params: { size: '1000' } }),
          TRIP_LOAD_TIMEOUT_MS,
        ).then(v => v ?? null)
      : Promise.resolve(null),
    // cleanup-п.5/п.6: серверные оверрайды факт-цен — часть единого пайплайна
    withSoftTimeout(
      api.get<Array<{ ingredientId: string; actualPrice: number }>>(`/trips/${tripId}/price-overrides`),
      TRIP_LOAD_TIMEOUT_MS,
    ).then(v => v ?? [] as Array<{ ingredientId: string; actualPrice: number }>),
    // k706: estimated/estimatedTotal — только для «≈», точные суммы не меняются.
    // k1680: items[].avgUnitPrice — средняя цена продукта для позиций без цены.
    withSoftTimeout(
      api.get<{
        estimated?: boolean;
        estimatedTotal?: number;
        items?: Array<{ ingredientId?: string | number; avgUnitPrice?: number | null }>;
      }>(`/trips/${tripId}/summary/shopping`),
      TRIP_LOAD_TIMEOUT_MS,
    ).then(v => v ?? null),
    // k1681: правки количества — best effort, без них экран работает по расчёту.
    withSoftTimeout(getAmountOverrides(String(tripId)), TRIP_LOAD_TIMEOUT_MS).then(v => v ?? []),
  ]);

  const prodList: Ingredient[] = Array.isArray(productsData)
    ? productsData
    : (productsData?.content ?? []);
  let products = prodList.map((p) => ({ ...p, category: categoryName(p) }));

  // /admin/products доступен только админу: у владельца похода он пуст, и
  // чеклист «Магазин» строился из нуля продуктов — «В закупке нет позиций».
  // Фолбэк — ингредиенты блюд самого похода (trip-scoped снепшоты с фасовкой).
  if (products.length === 0) {
    const byId = new Map<string, Ingredient>();
    for (const r of [...recipes, ...tripRecipes]) {
      for (const ing of r.ingredients ?? []) {
        // Бэкенд отдаёт состав плоско: unit/categoryName/packSize прямо в элементе.
        const flat = ing as unknown as {
          ingredientId?: string | number; ingredientName?: string; unit?: string;
          categoryName?: string; packSize?: number | null; roundToPacks?: boolean | null;
          pieceWeightG?: number | null; kcalPer100g?: number | null;
        };
        const raw = ing.ingredient ?? null;
        const id = String(flat.ingredientId ?? raw?.id ?? '');
        const name = String(flat.ingredientName ?? raw?.name ?? '');
        if (!id || !name || byId.has(id)) continue;
        byId.set(id, {
          id,
          name,
          unit: (flat.unit ?? raw?.unit ?? 'PCS') as Ingredient['unit'],
          category: (flat.categoryName ?? categoryName((raw ?? {}) as Ingredient)) as Ingredient['category'],
          packSize: flat.packSize ?? raw?.packSize ?? null,
          roundToPacks: flat.roundToPacks ?? raw?.roundToPacks ?? null,
          pieceWeightG: flat.pieceWeightG ?? raw?.pieceWeightG ?? null,
          kcalPer100g: flat.kcalPer100g ?? raw?.kcalPer100g ?? null,
          enabled: true,
        } as unknown as Ingredient);
      }
    }
    products = [...byId.values()];
  }
  const serverOverrides: Record<string, ActualPriceDraft> = Object.fromEntries(
    (serverOvs || []).map(o => [String(o.ingredientId), { price: o.actualPrice, total: 0 } as ActualPriceDraft]),
  );
  const amountOverrides: Record<string, number> = Object.fromEntries(
    (amountOvs || [])
      .filter(o => o && o.ingredientId != null && Number.isFinite(Number(o.amount)))
      .map(o => [String(o.ingredientId), Number(o.amount)]),
  );

  const shoppingEstimate = shoppingSummary && shoppingSummary.estimated === true
    ? { estimated: true, estimatedTotal: Number(shoppingSummary.estimatedTotal ?? 0) }
    : undefined;
  // k1680: средняя цена продукта по позициям — третий приоритет оценки (чек > каталог > средняя).
  const avgUnitPrices: Record<string, number> = Object.fromEntries(
    (shoppingSummary?.items ?? [])
      .filter(i => i.ingredientId != null && i.avgUnitPrice != null && Number(i.avgUnitPrice) > 0)
      .map(i => [String(i.ingredientId), Number(i.avgUnitPrice)]),
  );
  const bundle: TripBundle = { trip, recipes, tripRecipes, prices, tripEdits, manualItems, products, serverOverrides, amountOverrides, shoppingEstimate, avgUnitPrices };
  // k332: последний успешный бандл — фолбэк для офлайна (никогда не бросает).
  cacheTripDetail(String(tripId), bundle);
  return bundle;
}

export interface BundleToViewOptions {
  /** Гидрацию отметок «взято» уже сделал вызывающий (например, печать — параллельно
   * с загрузкой бандла): не дублировать GET /checklist-bought. */
  skipBoughtRefresh?: boolean;
}

/** Вход deriveTripView из бандла + клиентский стейдж (факты/исключения/отметки). */
export async function bundleToViewInput(
  b: TripBundle,
  tripId: string,
  opts: BundleToViewOptions = {},
): Promise<TripViewInput> {
  const key = String(tripId);
  const recipesMap = new Map<string, Recipe>(
    [...b.recipes, ...b.tripRecipes].map(r => [String(r.id), r]),
  );
  // Исключения: локальный стейдж + серверный набор (union — как на странице похода,
  // Fix-3/R2: сервер — источник истины для глобальных ключей).
  const excluded = new Set<string>(loadExcluded(key));
  try {
    for (const k of await getServerExclusions(key)) excluded.add(k);
  } catch { /* best effort: локальный стейдж остаётся источником */ }
  // KB-15: отметки «взято» — сервер источник истины, LS — кэш. Гидрация до
  // чтения loadBought: иначе на новом устройстве/в новой сессии чеклист и
  // печать показывали 0 отметок. Ждём не больше BOUGHT_SYNC_SOFT_TIMEOUT_MS:
  // без сети дорисовываем на локальном кэше (ошибки/таймаут гасятся внутри).
  if (!opts.skipBoughtRefresh) {
    await refreshBoughtFromServer(key, { timeoutMs: BOUGHT_SYNC_SOFT_TIMEOUT_MS });
  }
  // Факт-цены: локальные черновики поверх серверных оверрайдов (единый источник ②/④/отчёт).
  const draftOverrides = { ...b.serverOverrides, ...loadActualPrices(key) };
  // k1681/offline-trip-edits: правки количества и общая сумма чека — серверные
  // значения + ещё не досланные локальные (очередь), одна точка правды для ②③④⑤.
  const amounts = await hydrateAmountOverrides(key, b.amountOverrides ?? {});
  const grand = await hydrateChecksGrand(key, b.trip.checksGrandTotal ?? null);
  return {
    trip: b.trip,
    recipes: b.recipes,
    tripRecipes: b.tripRecipes,
    recipesMap,
    tripEdits: b.tripEdits,
    prices: b.prices,
    manualItems: b.manualItems,
    products: b.products,
    draftOverrides,
    shoppingExcluded: excluded,
    checklistBought: loadBought(key),
    sortSpec: { field: 'ingredientName', dir: 'asc' },
    shoppingEstimate: b.shoppingEstimate,
    avgUnitPrices: b.avgUnitPrices,
    amountOverrides: amounts.values,
    checksGrandTotal: grand.pending ? grand.value : undefined,
  };
}

/** Бандл + готовая view-модель — для отчёта и печати (одинаковые суммы с ②/④). */
export async function loadTripView(
  tripId: string,
  opts: LoadTripOptions = {},
): Promise<{ trip: Trip; view: TripView }> {
  const bundle = await loadTripBundle(tripId, opts);
  const input = await bundleToViewInput(bundle, tripId); // гидрация отметок — внутри
  return { trip: bundle.trip, view: deriveTripView(input) };
}
