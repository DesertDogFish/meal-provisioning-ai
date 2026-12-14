/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { buildCheckRows } from '../components/ChecksModel';
import type { Trip, Recipe, Price } from '../types/tripDetail';

import { formatRub } from './format';
import { buildItogModel, checkMoneyTotals, itogShopRowView, itogShopRows, itogTotals, itogTotalsFromItems, money, perPersonPerDay } from './itogModel';
import { deriveTripView, type TripViewInput } from './tripDerived';

/**
 * БЛОКЕР ревью 10.12.2026: «Итог» выдавал план за факт на ЧАСТИЧНОМ состоянии
 * (1 чек из 7): сумма бралась из `shoppingTotalFinal`, где `effectiveCost`
 * фолбэчится в плановую цену. Здесь три состояния суммы + инвариант с «Чеками».
 */

const trip: Trip = {
  id: 't1', userId: 'u1', name: 'Тестовый поход',
  startDate: '2026-07-01', endDate: '2026-07-01', defaultPeople: 2,
  days: [
    { id: 'd1', tripId: 't1', dayDate: '2026-07-01', meals: [
      { id: 'm1', tripDayId: 'd1', mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 1 },
      { id: 'm2', tripDayId: 'd1', mealType: 'DINNER', recipeId: 'r2', sortOrder: 2 },
    ] },
  ],
};

const recipes: Recipe[] = [
  { id: 'r1', name: 'Каша', mealType: 'BREAKFAST', baseServings: 2, ingredients: [
    { ingredientId: 'i1', amount: 1, ingredient: { id: 'i1', name: 'Гречка', unit: 'KG' } },
  ] },
  { id: 'r2', name: 'Рагу', mealType: 'DINNER', baseServings: 2, ingredients: [
    { ingredientId: 'i2', amount: 2, ingredient: { id: 'i2', name: 'Тушёнка', unit: 'PCS' } },
  ] },
];

const prices: Price[] = [
  { id: 'p1', ingredientId: 'i1', pricePerUnit: 100, currency: 'RUB', effectiveFrom: '2026-06-01' },
  { id: 'p2', ingredientId: 'i2', pricePerUnit: 50, currency: 'RUB', effectiveFrom: '2026-06-01' },
];

function viewInput(over: Partial<TripViewInput> = {}): TripViewInput {
  return {
    trip, recipes, tripRecipes: [],
    recipesMap: new Map(recipes.map(r => [r.id, r])),
    tripEdits: [], prices, manualItems: [], products: [],
    draftOverrides: {}, shoppingExcluded: new Set<string>(),
    checklistBought: new Set<string>(),
    sortSpec: { field: 'ingredientName', dir: 'asc' },
    ...over,
  };
}

/** План по справочнику: 1 кг × 100 ₽ + 2 шт × 50 ₽ = 200 ₽. */
const PLAN = 200;

describe('itogTotals — три состояния суммы (mock totalsNow, trip2.html:525)', () => {
  it('чеков нет → примерная оценка (≈ план), approx=true, все позиции «без цены»', () => {
    const view = deriveTripView(viewInput());
    const t = itogTotals(view);
    expect(t).toEqual({ total: PLAN, approx: true, priced: 0, unpriced: 2 });
  });

  it('частично (1 чек из 2) → сумма = ТОЛЬКО введённый чек, план не подмешивается', () => {
    const view = deriveTripView(viewInput({
      // 350 ₽ за позицию «Гречка» (1 кг) — как в ревью «1 чек из 7, 350 ₽»
      draftOverrides: { i1: { price: 350, total: 350 } },
    }));
    const t = itogTotals(view);
    expect(t.total).toBe(350);
    expect(t.approx).toBe(false);
    expect(t.priced).toBe(1);
    expect(t.unpriced).toBe(1);
    // план (200 ₽) в сумму не попал — именно этой ошибкой «Итог» показывал 664 ₽ вместо 350 ₽
    expect(t.total).not.toBe(PLAN);
  });

  it('все чеки введены → сумма введённых чеков, approx=false, «без цены» нет', () => {
    const view = deriveTripView(viewInput({
      draftOverrides: {
        i1: { price: 350, total: 350 },
        i2: { price: 25, total: 50 }, // 25 ₽/шт × 2 шт = 50 ₽
      },
    }));
    const t = itogTotals(view);
    expect(t).toEqual({ total: 400, approx: false, priced: 2, unpriced: 0 });
  });

  it('deriveTripView.moneyTotals — ровно та же функция/число, что itogTotals (одна точка правды)', () => {
    // БЛОКЕР ревью п.1: на одном мобильном экране «Итог» полоса брала серверный
    // estimatedTotal (≈ 2 120 ₽), а сводка — план по строкам (≈ 314 ₽). Теперь
    // и полоса, и сводка читают view.moneyTotals из этой функции.
    const view = deriveTripView(viewInput({
      draftOverrides: { i1: { price: 350, total: 350 } },
      shoppingEstimate: { estimated: true, estimatedTotal: 2120 },
    }));
    expect(view.moneyTotals).toEqual(itogTotals(view));
    expect(view.moneyTotals.total).toBe(350);
    // серверная оценка осталась в контракте, но в деньги UI больше не попадает
    expect(view.moneyTotals.total).not.toBe(view.shoppingEstimate.estimatedTotal);
  });

  it('itogTotalsFromItems — маппинг позиций view в ту же сумму', () => {
    const view = deriveTripView(viewInput());
    expect(itogTotalsFromItems(view.includedShoppingFinal)).toEqual(itogTotals(view));
  });
});

describe('buildItogModel — подписи и производные числа', () => {
  it('«на человека» = round(сумма / люди), счётчик купленного — из includedShoppingFinal', () => {
    const view = deriveTripView(viewInput({ draftOverrides: { i1: { price: 350, total: 350 } } }));
    const model = buildItogModel(trip, view);
    expect(model.people).toBe(2);
    expect(model.total).toBe(350);
    expect(model.perHead).toBe(175);
    expect(model.totalCount).toBe(2);
    expect(model.days).toBe(1);
    expect(model.meals).toBe(2);
    expect(model.dates).toBe('1 июля, ср — 1 июля, ср');
    // k2936: 350 ₽ / 2 чел / 1 день
    expect(model.perDay).toBe(175);
  });

  it('пустая закупка: сумма 0, approx=true (значения «нет данных»/«—» рисует секция)', () => {
    const emptyTrip: Trip = { ...trip, days: [] };
    const view = deriveTripView(viewInput({
      trip: emptyTrip, recipes: [], recipesMap: new Map(), prices: [],
    }));
    const model = buildItogModel(emptyTrip, view);
    expect(model.total).toBe(0);
    expect(model.totalCount).toBe(0);
    expect(model.perHead).toBe(0);
    expect(model.approx).toBe(true);
    // k2936: дней нет — цену «в день» не считаем (0 дней = деление на ноль)
    expect(model.perDay).toBeNull();
  });
});

/**
 * k2936: «на человека в день» — презентационная производная сводки.
 * Формулу денег не меняет; 0 дней — null, а не Infinity/NaN.
 */
describe('perPersonPerDay — цена на человека в день', () => {
  it('делит сумму на людей и дни с округлением до рубля', () => {
    expect(perPersonPerDay(2086, 4, 4)).toBe(130);
  });

  it('0 дней → null (делить на ноль нельзя)', () => {
    expect(perPersonPerDay(2086, 4, 0)).toBeNull();
  });

  it('нулевая сумма → null (строку не показываем)', () => {
    expect(perPersonPerDay(0, 4, 4)).toBeNull();
  });

  it('людей не меньше одного (как people в модели)', () => {
    expect(perPersonPerDay(400, 0, 2)).toBe(200);
  });
});

describe('itogShopRows — цена строки только из введённого чека', () => {
  it('позиция без чека не показывает плановую цену (price = 0)', () => {
    const view = deriveTripView(viewInput({ draftOverrides: { i1: { price: 350, total: 350 } } }));
    const rows = itogShopRows(view, new Set());
    const byName = Object.fromEntries(rows.map(r => [r.name, r.price]));
    expect(byName['Гречка']).toBe(350);
    expect(byName['Тушёнка']).toBe(0);
  });

  it('отметка «куплено» ищется общим ключом checklistRowKey', () => {
    // ключ берём из view, а не собираем руками (грабли k1239: голый id не находится)
    const base = deriveTripView(viewInput());
    const key = base.checklistRowIds[0];
    expect(key).toBeTruthy();
    const view = deriveTripView(viewInput({ checklistBought: new Set([key]) }));
    const rows = itogShopRows(view, new Set([key]));
    expect(rows.filter(r => r.bought)).toHaveLength(1);
    expect(itogShopRows(view, new Set()).filter(r => r.bought)).toHaveLength(0);
  });

  it('плановая цена идёт отдельным полем, введённого чека нет', () => {
    // у «Тушёнки» цены в справочнике нет вовсе — именно этот случай давал ложное «не куплено»
    const view = deriveTripView(viewInput({ prices: [prices[0]] }));
    const byName = Object.fromEntries(itogShopRows(view, new Set()).map(r => [r.name, r]));
    expect(byName['Гречка'].estimatedPrice).toBe(100);
    expect(byName['Тушёнка'].estimatedPrice).toBeNull();
    expect(byName['Тушёнка'].price).toBe(0);
  });
});

describe('itogShopRowView — одно правило подписи строки закупки (k1720)', () => {
  it('введённая цена: без «≈» и без статуса, даже если позиция куплена', () => {
    expect(itogShopRowView({ price: 350, estimatedPrice: 100, bought: true }))
      .toEqual({ price: formatRub(350), estimated: false });
  });

  it('расчётная цена: «≈» и признак estimated, статус отдельным полем', () => {
    expect(itogShopRowView({ price: 0, estimatedPrice: 100, bought: false }))
      .toEqual({ price: money(100, true), status: 'не куплено', estimated: true });
  });

  it('куплено без цены: статус «куплено», цена «—»', () => {
    expect(itogShopRowView({ price: 0, estimatedPrice: null, bought: true }))
      .toEqual({ price: '—', status: 'куплено', estimated: false });
  });

  it('не куплено и цены нет: статус и «—» не смешаны', () => {
    const row = itogShopRowView({ price: 0, estimatedPrice: null, bought: false });
    expect(row.price).toBe('—');
    expect(row.status).toBe('не куплено');
  });
});

describe('money — формат макета', () => {
  it('«1 234 ₽» и «≈ 1 234 ₽» (formatRub, неразрывный пробел перед ₽)', () => {
    expect(money(1234)).toBe(formatRub(1234));
    expect(money(1234)).toBe('1\u00A0234\u00A0₽');
    expect(money(1234, true)).toBe('≈ 1\u00A0234\u00A0₽');
  });
});

/**
 * k1679 (10.12.2026): «ввёл общую сумму чека — в „Итоге“ план, словно не вводил».
 * Общая сумма — сохранённый факт похода и ГЛАВНЕЕ построчных чеков: они остаются
 * детализацией и НЕ прибавляются к ней.
 */
describe('k1679: общая сумма чека главнее построчных', () => {
  it('grand 5000 → moneyTotals.total 5000, approx=false, все позиции «с фактом»', () => {
    const withGrand: Trip = { ...trip, checksGrandTotal: 5000 };
    const view = deriveTripView(viewInput({ trip: withGrand }));
    expect(view.moneyTotals).toEqual({
      total: 5000,
      approx: false,
      priced: view.includedShoppingFinal.length,
      unpriced: 0,
    });
  });

  it('perHead = 5000 / людей, а не план на человека', () => {
    const withGrand: Trip = { ...trip, checksGrandTotal: 5000 };
    const view = deriveTripView(viewInput({ trip: withGrand }));
    const model = buildItogModel(withGrand, view);
    expect(model.total).toBe(5000);
    expect(model.perHead).toBe(Math.round(5000 / model.people));
    expect(model.approx).toBe(false);
  });

  it('построчные чеки НЕ прибавляются к общей сумме (она главнее)', () => {
    const withGrand: Trip = { ...trip, checksGrandTotal: 5000 };
    // введён чек по позиции i1 на 350 ₽ — сумма всё равно 5000, не 5350
    const view = deriveTripView(viewInput({
      trip: withGrand,
      draftOverrides: { i1: { price: 350, total: 350 } },
    }));
    expect(view.moneyTotals.total).toBe(5000);
    expect(itogTotals(view, 5000).total).toBe(5000);
    // и в обратную сторону: без grand сумма считается по позициям
    expect(itogTotalsFromItems(view.includedShoppingFinal, null).total).toBe(350);
  });

  it('приёмка п.17: сумма на ⑤ совпадает с ④ (общая сумма перекрывает построчные)', () => {
    const withGrand: Trip = { ...trip, checksGrandTotal: 5000 };
    const view = deriveTripView(viewInput({
      trip: withGrand,
      draftOverrides: { i1: { price: 350, total: 350 } },
    }));
    // ④ «Чеки»: checkMoneyTotals(строки, черновики, общая сумма)
    const checks = buildCheckRows(view).filter(r => !r.excluded);
    const shopTotal = checkMoneyTotals(checks, {}, 5000).total;
    // ⑤ «Готов»: сводка модели
    const readyTotal = buildItogModel(withGrand, view).total;
    expect(shopTotal).toBe(5000);
    expect(readyTotal).toBe(shopTotal);
    // построчная цена не прибавляется ни там, ни там
    expect(shopTotal).not.toBe(5350);
  });
});

/**
 * k1680: средняя цена продукта (из `/summary/shopping`, `items[].avgUnitPrice`) —
 * ТОЛЬКО третий приоритет: введённый чек > каталожная оценка > средняя.
 * Приоритет решается в одном месте (`tripDerived`), `itogModel` только подписывает.
 */
describe('k1680: приоритет цены — чек > каталог > средняя', () => {
  const rowsByName = (view: ReturnType<typeof deriveTripView>) =>
    Object.fromEntries(itogShopRows(view, new Set()).map(r => [r.name, r]));

  it('средняя подставляется, когда нет ни чека, ни каталожной цены, и помечена «средняя»', () => {
    // у Тушёнки цены в справочнике нет; средняя по введённым чекам — 50 ₽/шт × 2 шт
    const view = deriveTripView(viewInput({ prices: [prices[0]], avgUnitPrices: { i2: 50 } }));
    const row = rowsByName(view)['Тушёнка'];
    expect(row.estimatedPrice).toBe(100);
    expect(row.estimateSource).toBe('average');
    expect(itogShopRowView(row)).toMatchObject({ price: money(100, true), estimateLabel: 'средняя' });
    // без средней та же позиция давала 0 ₽ (план 100), со средней план 200
    expect(itogTotals(deriveTripView(viewInput({ prices: [prices[0]] }))).total).toBe(100);
    expect(itogTotals(view).total).toBe(200);
    expect(view.shoppingTotalFinal).toBe(200);
  });

  it('каталожная цена главнее средней и не перезаписывается', () => {
    const view = deriveTripView(viewInput({ avgUnitPrices: { i2: 999 } }));
    const row = rowsByName(view)['Тушёнка'];
    expect(row.estimatedPrice).toBe(100); // 2 шт × 50 ₽ из каталога
    expect(row.estimateSource).toBe('catalog');
    expect(itogShopRowView(row).estimateLabel).toBeUndefined();
    expect(itogTotals(view).total).toBe(200);
  });

  it('введённый чек главнее и каталога, и средней: без «≈» и без пометки', () => {
    const view = deriveTripView(viewInput({
      prices: [prices[0]],
      avgUnitPrices: { i2: 50 },
      draftOverrides: { i2: { price: 25, total: 50 } },
    }));
    const row = rowsByName(view)['Тушёнка'];
    expect(row.price).toBe(50);
    expect(row.estimateSource).toBeNull();
    expect(itogShopRowView(row)).toEqual({ price: formatRub(50), estimated: false });
    // сумма — только введённый чек, средняя к нему не прибавляется
    expect(itogTotals(view).total).toBe(50);
  });
});
