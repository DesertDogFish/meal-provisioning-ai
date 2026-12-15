/**
 * Подзадача 26 аудита (2026-10-29): производные данные страницы похода,
 * вынесенные из `TripDetailPage.tsx` (R8/R9) в чистый модуль.
 *
 * Здесь НЕТ состояния и побочных эффектов: функция `deriveTripView` принимает
 * снимок состояния (поход, рецепты, цены, правки, стейдж чека/исключений) и
 * возвращает готовые view-модели для вкладок — тот же самый код и порядок
 * вычислений, что раньше исполнялся в теле страницы при каждом рендере.
 *
 * Инвариант Release-1.0 (UI-consistency) сохранён: KPI шапки и «Итого»
 * в закупке считаются из ОДНОГО источника (`shoppingTotalFinal`), фактические
 * цены чека (draftOverrides) и исключения (shoppingExcluded) применяются
 * одинаково к «Закупка / По дням / На человека / Чеклист».
 */
import type { ManualProductOption } from '../components/ManualItemsModal';
import type { TripIngredientEdit } from '../api/tripEdits';
import type { TripManualItem } from '../api/tripManualItems';
import type { Trip, Recipe, Price, ShoppingSortField, RecipeIngredientProduct } from '../types/tripDetail';
import type { Trip as GlobalTrip, Recipe as GlobalRecipe, IngredientPrice, Ingredient } from '../types';
import type { UnitOfMeasure } from '../types';

import {
  calculateMenuByDays, calculateShoppingList, calculateDayShopping,
  calculatePersonSummary, findPriceForDate, isRowExcluded, dayScopedExclusions,
  realTripPeople,
} from './calculations';
import { mergeManualIntoShopping, manualForDay } from './manualItems';
import { buildEffectiveRecipesMap } from './recipeEdits';
import { buildChecklist, collectChecklistKeys, type ChecklistProductInfo } from './checklist';
import { sortRows, compareRu, type SortDir, type SortSpec } from './rowSort';
import { tripReadiness } from './readiness';
import { categoryName, unitShortLabel } from './format';
// k1644 (ревью, блокер 1): одна сумма денег на весь UI — та же функция, что
// «Итог», «Чеки» и печать. Раньше полоса сводки брала серверный `estimatedTotal`,
// а сводка — план по строкам: на одном экране стояли два разных «≈».
import { itogTotalsFromItems } from './itogModel'; // единая сумма денег похода (k1644)
import type { ActualPriceDraft } from './tripStaging';

export interface TripViewInput {
  trip: Trip;
  recipes: Recipe[];
  /** V20: trip-scoped копии блюд (снепшоты) — меню ссылается на них */
  tripRecipes: Recipe[];
  recipesMap: Map<string, Recipe>;
  /** U30: серверные правки состава (overlay на рецепты ДО всех расчётов) */
  tripEdits: TripIngredientEdit[];
  /** V20: цены конкретного похода (замороженный план) */
  prices: Price[];
  /** U40: ручные позиции (к дню и к походу) */
  manualItems: TripManualItem[];
  /** U38/U40: справочник продуктов (фасовка/категории), best effort */
  /** Задача «убрать any»: справочник продуктов — Ingredient, не произвольный Record. */
  products: Ingredient[];
  /** Фаза 13: черновики фактических цен из чека (общий стейдж tripStaging) */
  draftOverrides: Record<string, ActualPriceDraft>;
  /** Fix-2 (п.5): soft-disable — глобальные и по-дневные ключи */
  shoppingExcluded: Set<string>;
  /** Fix-2: отметки «взято» чеклиста */
  checklistBought: Set<string>;
  /** U26: сортировка таблицы «Закупка на поход» */
  sortSpec: { field: ShoppingSortField; dir: SortDir };
  /** k706: серверная оценка, если часть цен не введена (estimatedTotal). */
  shoppingEstimate?: { estimated: boolean; estimatedTotal: number };
  /**
   * k1680: средняя цена продукта за единицу из `/summary/shopping`
   * (`items[].avgUnitPrice`) — третий приоритет оценки: чек > каталог > средняя.
   */
  avgUnitPrices?: Record<string, number>;
  /**
   * k1681: ручные правки количества («нужно») — `{ingredientId: amount}` в
   * единицах продукта. Применяются ПОВЕРХ derived-расчёта до чеклиста/чеков/итога,
   * поэтому ②③④⑤ видят одно и то же число (одна точка правды).
   */
  amountOverrides?: Record<string, number>;
  /**
   * k1679/offline-trip-edits: ещё не отправленная (или офлайн) общая сумма чека.
   * `undefined` — брать из похода, `null` — сумма снята локально.
   */
  checksGrandTotal?: number | null;
}

/**
 * k599: продукт строки состава — вложенный `ingredient` (mock и нормализованный
 * GET /recipes отдают его целиком) или сама строка (состав похода приходит
 * плоско: id/name/unit/categoryName/фасовка лежат рядом с amount). Раньше обе
 * ветки читались через каст в Record<string, unknown>; здесь формы сведены к
 * RecipeIngredientProduct, чтобы поля фасовки/категории были описаны типом.
 * Проверка в рантайме прежняя: нужен обязательный id (для плоской строки —
 * ingredientId в id), остальное необязательно.
 */
function productOfRow(ri: Recipe['ingredients'][number]): RecipeIngredientProduct | null {
  const flat = ri as RecipeIngredientProduct & { ingredientId?: string | number };
  const product: RecipeIngredientProduct | null = ri.ingredient ?? { ...flat, id: flat.id ?? flat.ingredientId };
  return product?.id != null ? product : null;
}

/** Источник расчётной цены позиции (k1680): каталог или средняя цена продукта. */
export type EstimateSource = 'catalog' | 'average';

/**
 * k1680: ЕДИНСТВЕННОЕ место приоритета оценки цены позиции:
 * введённый чек > каталожная цена > средняя цена продукта.
 * Суммы не пересчитываются: возвращается цена, которую уже использует расчёт.
 */
function estimateOf(
  ingredientId: string,
  totalAmount: number,
  catalogCost: number | undefined,
  actualUnit: number | undefined,
  avgUnitPrices?: Record<string, number>,
): { cost: number | undefined; source?: EstimateSource } {
  if (actualUnit != null) return { cost: catalogCost };
  if (catalogCost != null) return { cost: catalogCost, source: 'catalog' };
  const average = avgUnitPrices?.[ingredientId];
  if (average == null || average <= 0) return { cost: undefined };
  return { cost: average * totalAmount, source: 'average' };
}

/** k1679: сохранённая общая сумма чека главнее построчных чеков; 0/пусто - считаем по позициям. */
function resolveChecksGrandTotal(
  override: number | null | undefined,
  fromTrip: number | null | undefined,
): number | null {
  if (override !== undefined) return override != null && override > 0 ? Number(override) : null;
  return fromTrip != null && fromTrip > 0 ? Number(fromTrip) : null;
}

/**
 * Полный набор view-моделей страницы похода. Компоненты вкладок получают
 * отсюда готовые данные (props-driven, без дублирования state — критерий
 * подзадачи 26).
 */
export function deriveTripView(input: TripViewInput) {
  const {
    trip, recipes, tripRecipes, recipesMap, tripEdits, prices, manualItems,
    products, draftOverrides, shoppingExcluded, checklistBought, sortSpec,
    shoppingEstimate, amountOverrides, checksGrandTotal: checksGrandOverride,
    avgUnitPrices,
  } = input;

  const applyAmountOverride = <T extends { ingredientId: string | number; totalAmount: number; estimatedCost?: number | null }>(
    item: T,
  ): T => {
    const raw = amountOverrides?.[String(item.ingredientId)];
    if (raw == null || !Number.isFinite(raw) || raw < 0) return item;
    const unitCost = item.totalAmount > 0 ? (item.estimatedCost ?? 0) / item.totalAmount : 0;
    return { ...item, totalAmount: raw, estimatedCost: unitCost * raw };
  };

  const snapshotOfMap = new Map<string, string>();
  for (const r of tripRecipes) {
    const so = (r as { snapshotOf?: string | null }).snapshotOf;
    if (so != null) snapshotOfMap.set(String(r.id), String(so));
  }
  const effectiveRecipesMap = buildEffectiveRecipesMap(recipesMap, tripEdits as unknown as Parameters<typeof buildEffectiveRecipesMap>[1], snapshotOfMap);
  const menuByDays = calculateMenuByDays(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>);
  const manualPriceOf = (ingId: string): number | undefined => {
    const rows = prices.filter(pr => String(pr.ingredientId) === String(ingId));
    return rows.length ? findPriceForDate(rows, trip.endDate)?.pricePerUnit : undefined;
  };
  const baseShoppingList = mergeManualIntoShopping(
    calculateShoppingList(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[], dayScopedExclusions(shoppingExcluded)),
    manualItems,
    manualPriceOf,
  );
  const baseAmountById = new Map(baseShoppingList.map(i => [String(i.ingredientId), i.totalAmount]));
  const amountAppliedList = baseShoppingList.map(applyAmountOverride);

  const shoppingList = amountAppliedList.map((item, idx) => {
    void idx;
    const draft = draftOverrides[String(item.ingredientId)];
    const MAX_UNIT_PRICE = 100_000;
    const actualUnit = draft?.price != null && draft.price <= MAX_UNIT_PRICE ? draft.price : undefined;
    const catalogCost = item.estimatedCost ?? undefined;
    const estimate = estimateOf(String(item.ingredientId), item.totalAmount, catalogCost, actualUnit, avgUnitPrices);
    const cost = estimate.cost ?? 0;
    return {
      ...item,
      excluded: false,
      plannedUnitPrice: catalogCost != null && catalogCost > 0 && item.totalAmount > 0 ? catalogCost / item.totalAmount : undefined,
      actualUnitPrice: actualUnit,
      unitLabel: unitShortLabel(item.unit),
      hasPrice: item.hasPrice || actualUnit != null,
      estimatedCost: estimate.cost,
      estimateSource: estimate.source,
          effectiveCost: actualUnit != null ? actualUnit * item.totalAmount : cost,
    };
  });

  const visibleShopping = shoppingList.map(i => ({ ...i, excluded: i.excluded || shoppingExcluded.has(i.ingredientId) }));
  const shoppingAll = mergeManualIntoShopping(
    calculateShoppingList(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[], new Set<string>()),
    manualItems,
    manualPriceOf,
  )
    .map(i => applyAmountOverride({ ...i, excluded: shoppingExcluded.has(i.ingredientId) }));
  const includedShoppingFinal = visibleShopping.filter(i => !i.excluded);
  const shoppingTotalFinal = includedShoppingFinal.reduce((a, i) => a + (i.effectiveCost || 0), 0);
  const checksGrandTotal = resolveChecksGrandTotal(checksGrandOverride, trip.checksGrandTotal);
  const moneyTotals = itogTotalsFromItems(includedShoppingFinal, checksGrandTotal);

  const dayIdByDate = new Map((trip.days ?? []).map(d => [d.dayDate, d.id]));
  const baseDayShopping = calculateDayShopping(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[]).map(day => ({
    ...day,
    items: mergeManualIntoShopping(day.items, manualForDay(manualItems, dayIdByDate.get(day.dayDate) ?? '')),
  }));
  const dayShopping = baseDayShopping.map(day => {
    const items = day.items.map(item => {
      const key = String(item.ingredientId);
      const ov = amountOverrides?.[key];
      const baseAmt = baseAmountById.get(key) ?? item.totalAmount;
      const ratio = ov != null && Number.isFinite(ov) && ov >= 0 && baseAmt > 0 ? ov / baseAmt : 1;
      const amount = item.totalAmount * ratio;
      const catalogCost = item.estimatedCost != null ? item.estimatedCost * ratio : undefined;
      const draftDay = draftOverrides[key];
      const MAX_UNIT_PRICE_DAY = 100_000;
    const actualUnit = draftDay?.price != null && draftDay.price <= MAX_UNIT_PRICE_DAY ? draftDay.price : undefined;
      const estimate = estimateOf(key, amount, catalogCost, actualUnit, avgUnitPrices);
      const cost = estimate.cost ?? 0;
      return {
        ...item,
        totalAmount: amount,
        estimatedCost: estimate.cost,
        estimateSource: estimate.source,
        excluded: isRowExcluded(shoppingExcluded, day.dayDate, item.ingredientId),
        actualUnitPrice: actualUnit,
        unitLabel: unitShortLabel(item.unit),
          effectiveCost: actualUnit != null ? actualUnit * amount : cost,
      };
    });
    const dayCost = items.filter(i => !i.excluded).reduce((a, i) => a + (i.effectiveCost || 0), 0);
    const hasMissingPrices = items.some(i => i.estimatedCost == null);
    const sorted = [...items].sort((a, b) => compareRu(a.ingredientName, b.ingredientName));
    return { ...day, items: sorted, dayCost, hasMissingPrices };
  });

  const realPeople = realTripPeople(trip as unknown as GlobalTrip);
  const { tripSummary: tripSummaryBase } = calculatePersonSummary(
    trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[], realPeople, shoppingExcluded, manualItems as unknown as Parameters<typeof calculatePersonSummary>[5], manualPriceOf,
  );
  const totalCostFinal = shoppingTotalFinal;
  const missingNow = includedShoppingFinal.filter(i => !i.hasPrice).map(i => i.ingredientName);
  const tripSummary = {
    ...tripSummaryBase,
    totalCost: totalCostFinal,
    hasMissingPrices: missingNow.length > 0,
    missingIngredients: missingNow,
    costPerDefaultPerson: totalCostFinal / Math.max(1, realPeople),
    costPerPersonMeal: totalCostFinal / Math.max(1, tripSummaryBase.totalPersonMeals || 1),
  };
  const sortedShopping = sortRows(visibleShopping, sortSpec as SortSpec<(typeof visibleShopping)[number]>);

  const productInfo = new Map<string, ChecklistProductInfo>();
  for (const r of [...recipes, ...tripRecipes]) {
    for (const ri of r.ingredients ?? []) {
      const ing = productOfRow(ri);
      if (ing && !productInfo.has(String(ing.id))) {
        productInfo.set(String(ing.id), { packSize: ing.packSize, roundToPacks: ing.roundToPacks, category: categoryName(ing), pieceWeightG: ing.pieceWeightG });
      }
    }
  }
  for (const p of products) {
    productInfo.set(String(p.id), { packSize: p.packSize as number | undefined, roundToPacks: p.roundToPacks as boolean | undefined, category: categoryName(p as { category?: unknown }), pieceWeightG: p.pieceWeightG as number | undefined });
  }
  const manualProductOptions = (() => {
    if (products.length > 0) return products as unknown as ManualProductOption[];
    const seen = new Map<string, ManualProductOption>();
    for (const r of [...recipes, ...tripRecipes]) {
      for (const ri of r.ingredients ?? []) {
        const ing = productOfRow(ri);
        if (ing && ing.name && !seen.has(String(ing.id))) {
          seen.set(String(ing.id), {
            id: String(ing.id), name: String(ing.name),
            unit: (ing.unit ?? 'PCS') as UnitOfMeasure, category: categoryName(ing), enabled: ing.enabled,
          });
        }
      }
    }
    return [...seen.values()];
  })();

  const checklist = buildChecklist(
    includedShoppingFinal.map(i => ({
      ingredientId: String(i.ingredientId),
      ingredientName: i.ingredientName,
      unit: i.unit,
      totalAmount: i.totalAmount,
    })),
    productInfo,
  );

  const checklistRowIds = collectChecklistKeys(checklist);
  const boughtInList = checklistRowIds.filter(k => checklistBought.has(k)).length;
  const factsTotal = includedShoppingFinal.length;
  const factCount = includedShoppingFinal.filter(i => draftOverrides[String(i.ingredientId)]?.price != null).length;
  const readiness = tripReadiness({
    mealsCount: (trip.days ?? []).reduce((a, d) => a + (d.meals?.length ?? 0), 0),
    checklistTotal: checklistRowIds.length,
    boughtCount: boughtInList,
    factCount,
    checksTotal: factsTotal,
    checksGrandTotal,
  });

  return {
    effectiveRecipesMap,
    menuByDays,
    manualPriceOf,
    visibleShopping,
    shoppingAll,
    includedShoppingFinal,
    shoppingTotalFinal,
    totalCostFinal,
    dayShopping,
    realPeople,
    tripSummary,
    moneyTotals,
    checksGrandTotal,
    amountOverrides: amountOverrides ?? {},
    shoppingEstimate: shoppingEstimate ?? { estimated: false, estimatedTotal: totalCostFinal },
    sortedShopping,
    productInfo,
    manualProductOptions,
    checklist,
    checklistRowIds,
    boughtInList,
    factsTotal,
    factCount,
    readiness,
  };
}

export type TripView = ReturnType<typeof deriveTripView>;
