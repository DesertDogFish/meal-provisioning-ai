/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import type { Trip, Recipe, Price } from '../types/tripDetail';

import { deriveTripView, type TripViewInput } from './tripDerived';

/**
 * k1681 (offline-trip-edits): «правка количества» в ② — оверрайд «нужно».
 * Применяется ДО чеклиста/чеков/итога, поэтому ②③④⑤ видят одно число.
 * k1679: локально-ожидающая общая сумма чека главнее расчёта и серверного поля.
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

function input(over: Partial<TripViewInput> = {}): TripViewInput {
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

const rowOf = (v: ReturnType<typeof deriveTripView>, id: string) =>
  v.includedShoppingFinal.find(i => String(i.ingredientId) === id);

describe('k1681: оверрайд количества в закупке', () => {
  it('меняет «нужно» и плановую стоимость по прежней цене за единицу', () => {
    const view = deriveTripView(input({ amountOverrides: { i1: 3 } }));
    const row = rowOf(view, 'i1');
    expect(row?.totalAmount).toBe(3); // было 1 кг, стало 3 кг
    expect(row?.estimatedCost).toBe(300); // 100 ₽/кг × 3
    // вторая позиция не тронута
    expect(rowOf(view, 'i2')?.totalAmount).toBe(2);
  });

  it('итог и «на человека» считаются по правке (одна точка правды)', () => {
    const view = deriveTripView(input({ amountOverrides: { i1: 3 } }));
    expect(view.moneyTotals.total).toBe(400); // 300 (3 кг) + 100 (2 шт) вместо 200
    expect(view.tripSummary.totalCost).toBe(400);
    expect(view.includedShoppingFinal).toHaveLength(2);
  });

  it('чеклист берёт то же количество — ③ не расходится с ②', () => {
    const view = deriveTripView(input({ amountOverrides: { i1: 3 } }));
    const checklist = view.checklist.flatMap(g => g.rows);
    const row = checklist.find(r => String(r.ingredientId) === 'i1');
    expect(row?.needed).toBe(3);
  });

  it('невалидная/отрицательная правка игнорируется (расчёт остаётся)', () => {
    const view = deriveTripView(input({ amountOverrides: { i1: -5 } }));
    expect(rowOf(view, 'i1')?.totalAmount).toBe(1);
    expect(view.moneyTotals.total).toBe(200);
  });

  it('правки видны view-модели (для «Сбросить к расчёту»)', () => {
    const view = deriveTripView(input({ amountOverrides: { i1: 3 } }));
    expect(view.amountOverrides).toEqual({ i1: 3 });
  });

  it('приёмка п.13: правка 1,8 → 1,5 видна в чеклисте, сброс возвращает расчётное', () => {
    const edited = deriveTripView(input({ amountOverrides: { i1: 1.5 } }));
    expect(rowOf(edited, 'i1')?.totalAmount).toBe(1.5);
    expect(edited.checklist.flatMap(g => g.rows).find(r => String(r.ingredientId) === 'i1')?.needed).toBe(1.5);

    // «Сбросить к расчёту» = оверрайд снят: возвращается расчётное значение рецепта.
    const reset = deriveTripView(input({ amountOverrides: {} }));
    expect(rowOf(reset, 'i1')?.totalAmount).toBe(1);
    expect(reset.checklist.flatMap(g => g.rows).find(r => String(r.ingredientId) === 'i1')?.needed).toBe(1);
  });
});

describe('k1679/offline: локальная общая сумма чека главнее расчёта', () => {
  it('неподтверждённая сумма перебивает план', () => {
    const view = deriveTripView(input({ checksGrandTotal: 5000 }));
    expect(view.moneyTotals.total).toBe(5000);
    expect(view.amountOverrides).toEqual({});
  });

  it('null (снята локально) перебивает серверное поле похода', () => {
    const withServer: Trip = { ...trip, checksGrandTotal: 7000 };
    const view = deriveTripView(input({ trip: withServer, checksGrandTotal: null }));
    expect(view.moneyTotals.total).toBe(200); // снова план по позициям
  });

  it('undefined — берём серверное поле похода', () => {
    const withServer: Trip = { ...trip, checksGrandTotal: 7000 };
    const view = deriveTripView(input({ trip: withServer }));
    expect(view.moneyTotals.total).toBe(7000);
  });
});
