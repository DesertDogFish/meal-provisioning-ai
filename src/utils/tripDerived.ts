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

  /**
   * k1681: оверрайд количества. Меняем ТОЛЬКО количество и пересчитываем
   * плановую стоимость по прежней цене за единицу — цена не «плывёт».
   */
  const applyAmountOverride = <T extends { ingredientId: string | number; totalAmount: number; estimatedCost?: number | null }>(
    item: T,
  ): T => {
    const raw = amountOverrides?.[String(item.ingredientId)];
    if (raw == null || !Number.isFinite(raw) || raw < 0) return item;
    const unitCost = item.totalAmount > 0 ? (item.estimatedCost ?? 0) / item.totalAmount : 0;
    return { ...item, totalAmount: raw, estimatedCost: unitCost * raw };
  };

  // Фаза 13 (п.6): фактические цены и исключения применяются поверх базового
  // расчёта — все вкладки и KPI-карточки считают из одного источника.
  // U30 + Fix-6 (п.22/25): ЕДИНЫЙ источник — серверные правки состава применяются
  // к рецептам ДО всех расчётов (меню, закупка, дни, «на человека», чек). Раньше
  // меню рисовало overlay, а закупка считала по сырому снепшоту — добавленные
  // продукты («Имбирь») не попадали в чек, а статус «введено X из Y» расходился.
  const snapshotOfMap = new Map<string, string>();
  for (const r of tripRecipes) {
    const so = (r as { snapshotOf?: string | null }).snapshotOf;
    if (so != null) snapshotOfMap.set(String(r.id), String(so));
  }
  const effectiveRecipesMap = buildEffectiveRecipesMap(recipesMap, tripEdits as unknown as Parameters<typeof buildEffectiveRecipesMap>[1], snapshotOfMap);
  const menuByDays = calculateMenuByDays(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>);
  // Fix-5 (п.11): плановая цена ручной позиции — из trip-срезов цен (снепшот
  // продукта имеет замороженную цену; если цены нет — строка честно «без цены»).
  const manualPriceOf = (ingId: string): number | undefined => {
    const rows = prices.filter(pr => String(pr.ingredientId) === String(ingId));
    return rows.length ? findPriceForDate(rows, trip.endDate)?.pricePerUnit : undefined;
  };
  // U40: ручные позиции (к дню и к походу) вливаются в закупку на весь поход.
  // Fix-2 (п.5): по-дневные исключения УМЕНЬШАЮТ количество в агрегате закупки;
  // глобально исключённые строки остаются в списке (рисуются зачёркнутыми) и
  // вычитаются из итогов ниже (includedShoppingFinal).
  const baseShoppingList = mergeManualIntoShopping(
    calculateShoppingList(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[], dayScopedExclusions(shoppingExcluded)),
    manualItems,
    manualPriceOf,
  );
  // k1681: ручные количества применяются ДО чеклиста/чеков/итога — иначе ②
  // показывал бы правку, а ③④⑤ считали бы derived (расхождение экранов).
  const baseAmountById = new Map(baseShoppingList.map(i => [String(i.ingredientId), i.totalAmount]));
  const amountAppliedList = baseShoppingList.map(applyAmountOverride);

  const shoppingList = amountAppliedList.map((item, idx) => {
    void idx;
    // Fix-8 (п.6): факт чека не сбрасывается при изменении потребности —
    // цена за единицу применяется к текущему количеству (сумма пересчитывается)
    const draft = draftOverrides[String(item.ingredientId)];
    // Защита от испорченных данных: раньше сохранение умножало цену на количество
    // повторно и в price-overrides попадали суммы вида 3 961 415 ₽/кг («Горчица
    // 427 832,87 ₽»). Такие значения игнорируем и показываем плановую цену.
    const MAX_UNIT_PRICE = 100_000;
    const actualUnit = draft?.price != null && draft.price <= MAX_UNIT_PRICE ? draft.price : undefined;
    // k1680: приоритет оценки (чек > каталог > средняя) решает одна функция;
    // каталожная цена средней не перезаписывается.
    const catalogCost = item.estimatedCost ?? undefined;
    const estimate = estimateOf(String(item.ingredientId), item.totalAmount, catalogCost, actualUnit, avgUnitPrices);
    const cost = estimate.cost ?? 0;
    return {
      ...item,
      excluded: false, // перекрывается ниже visibleShopping (shoppingExcluded)
      plannedUnitPrice: catalogCost != null && catalogCost > 0 && item.totalAmount > 0 ? catalogCost / item.totalAmount : undefined,
      actualUnitPrice: actualUnit,
      // BL-10 (01.11.2026): единица цены видна вью-модели — «₽/кг», «₽/шт».
      // Без неё `actualUnitPrice` из `trip_price_overrides` читался как сумма
      // («350») вместо цены за килограмм («350,00 ₽/кг»).
      unitLabel: unitShortLabel(item.unit),
      // Fix-7 (п.28): введённая в чеке цена делает позицию «с ценой» — даже если
      // в справочнике цены нет («нет цены» при уже введённом чеке больше не пишем)
      hasPrice: item.hasPrice || actualUnit != null,
      estimatedCost: estimate.cost,
      estimateSource: estimate.source,
      // Цена факта хранится за КГ/Л, а количество может быть в Г/МЛ —
          // без приведения к базовой единице получалось «Горчица 427 832,87 ₽».
          effectiveCost: actualUnit != null ? actualUnit * item.totalAmount : cost,
    };
  });

  const visibleShopping = shoppingList.map(i => ({ ...i, excluded: i.excluded || shoppingExcluded.has(i.ingredientId) }));
  // Список БЕЗ применения исключений — нужен «Составу», чтобы исключённые
  // строки оставались на экране (calculateShoppingList уже выкидывает их из
  // shoppingList по dayScopedExclusions, поэтому в visibleShopping их нет).
  // k1687: ручные позиции вливаются и сюда — иначе ② на мобиле показывал
  // расчётное количество («Арахис 0,08 кг») при итоге, который уже включал
  // добавленный килограмм: строка спорила с суммой и макетом (в trip2.html
  // SHOP уже содержит ручные позиции).
  const shoppingAll = mergeManualIntoShopping(
    calculateShoppingList(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[], new Set<string>()),
    manualItems,
    manualPriceOf,
  )
    .map(i => applyAmountOverride({ ...i, excluded: shoppingExcluded.has(i.ingredientId) }));
  const includedShoppingFinal = visibleShopping.filter(i => !i.excluded);
  const shoppingTotalFinal = includedShoppingFinal.reduce((a, i) => a + (i.effectiveCost || 0), 0);
  // k1644 (ревью, блокер 1): ЕДИНАЯ сумма денег похода — считается здесь одной
  // функцией (`checkMoneyTotals` через `itogTotalsFromItems`) и раздаётся в
  // sticky-полосу, «Итог», «Чеки» и печать. Серверный `estimatedTotal` в UI
  // больше не показывается, чтобы не было двух «≈» с разными числами.
  // k1679: сохранённая «общая сумма чека» главнее построчных чеков —
  // передаём её в расчёт, сами оверрайды остаются детализацией.
  const checksGrandTotal = resolveChecksGrandTotal(checksGrandOverride, trip.checksGrandTotal);
  const moneyTotals = itogTotalsFromItems(includedShoppingFinal, checksGrandTotal);

  // U40: позиции дня (dayId) добавляются к закупке этого дня; U27: алфавитная сортировка
  const dayIdByDate = new Map((trip.days ?? []).map(d => [d.dayDate, d.id]));
  const baseDayShopping = calculateDayShopping(trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[]).map(day => ({
    ...day,
    items: mergeManualIntoShopping(day.items, manualForDay(manualItems, dayIdByDate.get(day.dayDate) ?? '')),
  }));
  const dayShopping = baseDayShopping.map(day => {
    const items = day.items.map(item => {
      // k1681: день масштабируется тем же отношением «ручное / расчётное»,
      // что и закупка на поход, иначе печать/дни спорили бы с ②③④.
      const key = String(item.ingredientId);
      const ov = amountOverrides?.[key];
      const baseAmt = baseAmountById.get(key) ?? item.totalAmount;
      const ratio = ov != null && Number.isFinite(ov) && ov >= 0 && baseAmt > 0 ? ov / baseAmt : 1;
      const amount = item.totalAmount * ratio;
      // k1680: та же приоритетная оценка, что в закупке на поход, но для дня.
      const catalogCost = item.estimatedCost != null ? item.estimatedCost * ratio : undefined;
      // Fix-8 (п.6): факт-цена применяется к текущему количеству дня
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
        // Fix-2 (п.5): исключение дня — составной ключ, глобальное — по id
        excluded: isRowExcluded(shoppingExcluded, day.dayDate, item.ingredientId),
        // UX-осмотр 31.10 (п.10): факт-цена дня видна view-модели («честный
        // факт»: день без введённого чека не выдаёт план за факт)
        actualUnitPrice: actualUnit,
        // BL-10: та же единица цены, что и в закупке на поход — «₽/кг», «₽/шт»
        unitLabel: unitShortLabel(item.unit),
        // Цена факта хранится за КГ/Л, а количество может быть в Г/МЛ —
          // без приведения к базовой единице получалось «Горчица 427 832,87 ₽».
          effectiveCost: actualUnit != null ? actualUnit * amount : cost,
      };
    });
    const dayCost = items.filter(i => !i.excluded).reduce((a, i) => a + (i.effectiveCost || 0), 0);
    // k1680: «есть без цены» — после подстановки средней позиция уже оценена.
    const hasMissingPrices = items.some(i => i.estimatedCost == null);
    // U27: «Закупка по дням» — по алфавиту, чтобы можно было найти позиции
    const sorted = [...items].sort((a, b) => compareRu(a.ingredientName, b.ingredientName));
    return { ...day, items: sorted, dayCost, hasMissingPrices };
  });

  // U33: «на человека» — по реальному количеству людей (среднее по дням с учётом
  // peopleOverride), а не по defaultPeople
  const realPeople = realTripPeople(trip as unknown as GlobalTrip);
  // Fix-5 (п.7): ручные позиции входят в «на человека» — за аптечку платят все
  // bugs-trip-shopping-stage п.5: вид «На человека» удалён — из расчёта нужен
  // только tripSummary (KPI «на человека» живут в сводке)
  const { tripSummary: tripSummaryBase } = calculatePersonSummary(
    trip as unknown as GlobalTrip, effectiveRecipesMap as unknown as Map<string, GlobalRecipe>, prices as unknown as IngredientPrice[], realPeople, shoppingExcluded, manualItems as unknown as Parameters<typeof calculatePersonSummary>[5], manualPriceOf,
  );
  // Release-1.0 (UI-consistency): KPI шапки и «Итого» в закупке — ОДИН источник.
  // Раньше при отсутствии чеков/исключений KPI брал tripSummaryBase.totalCost, а с ними —
  // shoppingTotalFinal; суммы считались разными путями и спорили друг с другом
  // (скрин: KPI «494,71 ₽» против «Итого 168 ₽»). Теперь всегда shoppingTotalFinal:
  // он уже включает фактические цены (draftOverrides) и исключения (shoppingExcluded).
  const totalCostFinal = shoppingTotalFinal;
  // Fix-7 (п.28): «⚠ нет цен» — только про позиции БЕЗ плановой цены И без
  // введённого чека (раньше список игнорировал факты и пугал «нет цены»)
  const missingNow = includedShoppingFinal.filter(i => !i.hasPrice).map(i => i.ingredientName);
  const tripSummary = {
    ...tripSummaryBase,
    totalCost: totalCostFinal,
    hasMissingPrices: missingNow.length > 0,
    missingIngredients: missingNow,
    // U33: реальное число людей (без override'ов равно defaultPeople — совместимость)
    costPerDefaultPerson: totalCostFinal / Math.max(1, realPeople),
    costPerPersonMeal: totalCostFinal / Math.max(1, tripSummaryBase.totalPersonMeals || 1),
  };
  // U26: сортируемая таблица «Закупка на поход»
  const sortedShopping = sortRows(visibleShopping, sortSpec as SortSpec<(typeof visibleShopping)[number]>);

  // U38: чеклист закупки в упаковках. Информация о фасовке/категориях — из
  // справочника продуктов (best effort), фолбэк — вложенные ingredient-объекты
  // trip-рецептов (mock отдаёт их полностью; real-плоские DTO — без фасовки,
  // тогда строки идут «по потребности», backend-долг в PLAN).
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
  // U40: опции продуктов для модалки ручных позиций. Если /admin/products недоступен
  // (real-режим, не-админ) — фолбэк из ингредиентов блюд похода (ограниченный набор).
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

  // Fix-3 (п.2): сквозной статус «меню → закупка → чеки».
  // Fix-5 (п.9): отметка «взято» привязана к позиции И её количеству:
  // добавил ещё 100 г к купленному продукту — галочка слетает, позицию надо
  // переподтвердить (ключ '<id>@<нужно, граммы/шт с точностью 3 знака>').
  // Подзадача 6: ключ отметки считает общая утилита (тот же формат, что и в ChecklistTab)
  const checklistRowIds = collectChecklistKeys(checklist);
  const boughtInList = checklistRowIds.filter(k => checklistBought.has(k)).length;
  // Fix-4 (п.11): «введено 57… а должно быть?» — знаменатель = число позиций
  // закупки, по которым нужно ввести факт; числитель — сколько из них уже с фактом.
  const factsTotal = includedShoppingFinal.length;
  // Fix-8 (п.6): в счёт идут все позиции с введённой факт-ценой (смена
  // потребности факт больше не аннулирует)
  const factCount = includedShoppingFinal.filter(i => draftOverrides[String(i.ingredientId)]?.price != null).length;
  const readiness = tripReadiness({
    mealsCount: (trip.days ?? []).reduce((a, d) => a + (d.meals?.length ?? 0), 0),
    checklistTotal: checklistRowIds.length,
    boughtCount: boughtInList,
    factCount,
    checksTotal: factsTotal,
    // k1647: menuApproved сюда больше не передаётся — переход сам ставит флаг,
    // готовность этапа ① не зависит от ручного утверждения (utils/readiness).
    checksGrandTotal, // k1679: общая сумма чека закрывает этап ④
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
    /** k1644: одна сумма/признак «≈» для всей страницы похода. */
    moneyTotals,
    /** k1679: сохранённая общая сумма чека (null — считаем по позициям). */
    checksGrandTotal,
    /** k1681: применённые правки количества (для «Сбросить к расчёту» в ②). */
    amountOverrides: amountOverrides ?? {},
    /**
     * k706: серверная оценка (аддитивный контракт бэкенда). В интерфейсе НЕ
     * показывается — деньги рисуются из `moneyTotals`; поле остаётся для
     * совместимости загрузчика и тестов контракта.
     */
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
