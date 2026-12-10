/**
 * План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.8, вариант A, R3
 * mock-паритет): GET /trips в моке отдаёт ПРОГРЕСС карточки в каждом элементе
 * списка — паритет с backend `TripProgressService` (Java). Цифры прогресса
 * строятся тем же клиентским конвейером `deriveTripView` из серверных данных
 * мока (снепшоты цен/блюд, правки состава, ручные позиции, price-overrides,
 * shopping-exclusions) — юнит-тест паритета сверяет их с deriveTripView напрямую.
 *
 * Чего серверная сторона НЕ знает (и в прогресс не включает): локальный стейдж
 * браузера — отметки «взято» (loadBought), не закоммиченные черновики факт-цен.
 * Клиент (TripsPage) уточняет ими stage (shopping → store) и счётчик «взято».
 *
 * Хелперы tripPricesFor/ingredientEditsFor вынесены сюда из маршрутов mockTrips
 * (GET /trips/:id/prices, GET /trips/:id/ingredient-edits), чтобы прогресс и
 * соответствующие роуты гарантированно отдавали ОДИНАКОВЫЕ данные (без дубля
 * логики, cleanup-п.9).
 */
import { deriveTripView } from '../utils/tripDerived';
import type { Trip as TripViewTrip, Recipe as TripViewRecipe } from '../types/tripDetail';
import type { TripProgressDto } from '../types/tripDetail';
import type { IngredientPrice, Recipe, Trip } from '../types';

import { products, recipes, prices, priceOverrides, shoppingExcluded, manualItems, allTripEdits, editRecipeKey, editIngredientKey, visibleTrips } from './mockState';
import type { TripIngredientEdit } from './tripEdits';
import type { TripManualItem } from './tripManualItems';

// cleanup-п.9: форма прогресса — общий контракт types/tripDetail (TripProgressDto)
export type MockTripProgress = TripProgressDto;

/**
 * Ответ GET /trips/:id/prices и GET /trips — плоский список походов с прогрессом
 * карточки (паритет `TripResponse` с `progress`).
 */
export type TripPriceRow = IngredientPrice;
export type TripWithProgress = Trip & { progress: MockTripProgress | null };

/**
 * CONTRACT-P1: PUT price-overrides нормализует ключ ('ing1'→'1'), а клиентский
 * пайплайн (deriveTripView) ищет override по ТОЧНОМУ id позиции ('ing1').
 * Денормализуем ключ обратно в id каталога, чтобы серверные чеки в mock-режиме
 * реально матчили позиции (в real-режиме id числовые — helper прозрачен).
 */
export function denormalizeOverrideKey(key: string): string {
  const k = String(key);
  if (products.some(p => p.id === k)) return k;
  const withPrefix = `ing${k}`;
  if (products.some(p => p.id === withPrefix)) return withPrefix;
  return k;
}

/** Trip-scoped срез цен (V20): снепшоты продуктов похода, фолбэк — глобальный срез. */
export function tripPricesFor(tripId: string): TripPriceRow[] {
  const snapIds = new Set(products.filter(p => p.tripId === tripId).map(p => p.id));
  const rows = snapIds.size === 0
    ? prices.filter(pr => products.find(p => p.id === pr.ingredientId && !p.tripId))
    : prices.filter(pr => snapIds.has(pr.ingredientId));
  const latestByIng = new Map<string, TripPriceRow>();
  for (const pr of rows) {
    const cur = latestByIng.get(pr.ingredientId);
    if (!cur || pr.effectiveFrom >= cur.effectiveFrom) latestByIng.set(pr.ingredientId, pr);
  }
  return [...latestByIng.values()];
}

/** Паритет backend TripIngredientEditResponse: правки состава с именами/единицами. */
export function ingredientEditsFor(tripId: string): TripIngredientEdit[] {
  const nameOf = (id: string | null): { name: string | null; unit: string | null } => {
    if (id == null) return { name: null, unit: null };
    const pr = products.find(x => x.id === String(id))
      ?? products.find(x => x.id === editIngredientKey(id));
    return { name: pr?.name ?? null, unit: pr?.unit ?? null };
  };
  return allTripEdits(tripId).map((sub) => {
    const from = nameOf(sub.fromIngredientId);
    const to = nameOf(sub.toIngredientId);
    const rec = recipes.find(r => editRecipeKey(r.id) === editRecipeKey(sub.recipeId));
    return {
      ...sub,
      recipeName: rec?.name ?? null,
      fromIngredientName: from.name,
      toIngredientName: to.name,
      fromUnit: from.unit,
      toUnit: to.unit,
    };
  });
}

/** Прогресс карточки похода — из серверных данных мока (best effort, как backend). */
export function buildTripProgress(trip: Trip): MockTripProgress | null {
  try {
    const tripRecipes = recipes.filter(r => r.tripId === trip.id);
    const globalRecipes = recipes.filter(r => !r.tripId);
    const recipesMap = new Map<string, Recipe>(
      [...globalRecipes, ...tripRecipes].map(r => [String(r.id), r]),
    );
    const draftOverrides: Record<string, { price: number; total: number }> = {};
    for (const [ingId, ov] of Object.entries(priceOverrides[trip.id] ?? {})) {
      draftOverrides[denormalizeOverrideKey(String(ingId))] = { price: ov.actualPrice, total: 0 };
    }
    const view = deriveTripView({
      trip: trip as unknown as TripViewTrip,
      recipes: globalRecipes as unknown as TripViewRecipe[],
      tripRecipes: tripRecipes as unknown as TripViewRecipe[],
      recipesMap: recipesMap as unknown as Map<string, TripViewRecipe>,
      tripEdits: ingredientEditsFor(trip.id),
      prices: tripPricesFor(trip.id),
      manualItems: (manualItems[trip.id] ?? []) as unknown as TripManualItem[],
      products: [],
      draftOverrides,
      shoppingExcluded: new Set<string>(shoppingExcluded[trip.id] ?? []),
      // «взято» живёт в localStorage клиента — серверная сторона его не видит
      checklistBought: new Set<string>(),
      sortSpec: { field: 'ingredientName', dir: 'asc' },
    });
    const meals = (trip.days ?? []).reduce((a: number, d) => a + (d.meals?.length ?? 0), 0);
    const checklistTotal = view.checklistRowIds.length;
    // k1679: сохранённая общая сумма чека главнее построчных — как backend
    // TripProgressService: факт = все чеки, сумма = общая сумма.
    const grand = (trip as { checksGrandTotal?: number | null }).checksGrandTotal ?? null;
    const hasGrand = grand != null && Number.isFinite(grand) && grand > 0;
    const facts = hasGrand ? checklistTotal : view.factCount;
    return {
      stage: facts > 0 ? 'checks' : checklistTotal > 0 ? 'shopping' : 'menu',
      meals,
      checklistTotal,
      facts,
      factsTotal: view.factsTotal,
      totalCost: hasGrand ? grand : view.tripSummary.totalCost,
      costPerPerson: hasGrand
        ? grand / Math.max(1, view.realPeople)
        : view.tripSummary.costPerDefaultPerson,
    };
  } catch (e) {
    // best effort: карточка без строки этапа лучше, чем упавший список (паритет backend)
    console.warn('mock trip progress failed:', e);
    return null;
  }
}

/** GET /trips — список с прогрессом (один запрос вместо N+1 на клиенте). */
export function tripsWithProgress(): TripWithProgress[] {
  // KB-34 (UX-осмотр 31.10, п.11): только свои походы — паритет
  // TripService.getUserTrips → tripRepository.findByUserId(userId).
  return visibleTrips().map(t => ({ ...t, progress: buildTripProgress(t) }));
}
