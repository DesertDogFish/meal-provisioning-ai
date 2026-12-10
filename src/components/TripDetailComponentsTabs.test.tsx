/// <reference types="vitest/globals" />
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { deriveTripView, type TripViewInput } from '../utils/tripDerived';
import type { MealType } from '../types';
import type { Trip, Recipe, Price } from '../types/tripDetail';
import type { TripManualItem } from '../api/tripManualItems';

import TripMealCard from './TripMealCard';
import TripDayShoppingTab from './TripDayShoppingTab';

/**
 * Подзадача 26 аудита (2026-10-29): компоненты, вынесенные из TripDetailPage.
 * Все презентационные (props-driven) — тесты проверяют рендер и колбэки.
 * Данные — реальные view-модели `deriveTripView` (интеграция с расчётами).
 */

const trip: Trip = {
  id: 't1', userId: 'u1', name: 'Тестовый поход',
  startDate: '2026-07-01', endDate: '2026-07-02', defaultPeople: 2,
  days: [
    { id: 'd1', tripId: 't1', dayDate: '2026-07-01', peopleOverride: 3, meals: [
      { id: 'm1', tripDayId: 'd1', mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 1 },
    ] },
    { id: 'd2', tripId: 't1', dayDate: '2026-07-02', meals: [
      { id: 'm2', tripDayId: 'd2', mealType: 'DINNER', recipeId: 'r2', sortOrder: 1 },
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

const manualTrip: TripManualItem[] = [
  { id: 'mm1', tripId: 't1', dayId: null, ingredientId: 'i9', ingredientName: 'Аптечка', unit: 'PCS', amount: 1, note: 'малая' },
];
const manualDay: TripManualItem[] = [
  { id: 'mm2', tripId: 't1', dayId: 'd1', ingredientId: 'i8', ingredientName: 'Антисептик', unit: 'PCS', amount: 2 },
];

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false } as MediaQueryList));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('TripDayShoppingTab', () => {
  function setup(manualItems: TripManualItem[] = [], pricesExtra: Price[] = prices) {
    const view = deriveTripView(viewInput({ manualItems, prices: pricesExtra }));
    const props = {
      dayShopping: view.dayShopping,
      manualItems,
      priceOf: view.manualPriceOf,
      excluded: new Set<string>(),
      onToggleExcluded: vi.fn(),
    };
    render(<TripDayShoppingTab {...props} />);
    return { props, view };
  }

  it('карточки дней: суммы, количество, «есть без цены», чекбоксы дня', () => {
    const noPriceRecipes: Recipe[] = [{ id: 'r1', name: 'Каша', mealType: 'BREAKFAST', baseServings: 2, ingredients: [
      { ingredientId: 'i1', amount: 1, ingredient: { id: 'i1', name: 'Гречка', unit: 'KG' } },
      { ingredientId: 'i3', amount: 1, ingredient: { id: 'i3', name: 'Без цены', unit: 'PCS' } },
    ] }];
    const view = deriveTripView(viewInput({
      recipes: noPriceRecipes,
      recipesMap: new Map(noPriceRecipes.map(r => [r.id, r])),
      trip: { ...trip, days: [trip.days![0]] },
    }));
    render(
      <TripDayShoppingTab dayShopping={view.dayShopping} manualItems={[]} priceOf={view.manualPriceOf}
        excluded={new Set()} onToggleExcluded={vi.fn()} />
    );
    // Решение владельца 04.12.2026: заголовок «Закупка: исключить лишнее — по дням»,
  // «Итого за поход» из шапки убрано (итог живёт в сводке).
  expect(screen.getByText('Закупка: исключить лишнее — по дням')).toBeTruthy();
    expect(screen.getByLabelText('Про исключение позиций')).toBeTruthy();
    expect(screen.queryByText(/Итого за поход/)).toBeNull();
    expect(screen.getByText('есть без цены')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy(); // без цены — прочерк
    expect(screen.getAllByLabelText('Исключить из этого дня')).toHaveLength(2);
  });

  it('позиции «На весь поход поровну»: сумма по trip-ценам, прочерк без цены', () => {
    const { props } = setup([...manualTrip, ...manualDay], [
      ...prices,
      { id: 'p9', ingredientId: 'i9', pricePerUnit: 200, currency: 'RUB', effectiveFrom: '2026-06-01' },
    ]);
    // bugs-trip-shopping-stage п.6: лейбл карточки ручных позиций — «На весь поход поровну»
    expect(screen.getByText('На весь поход поровну')).toBeTruthy();
    expect(screen.getByText(/Аптечка · малая/)).toBeTruthy();
    expect(screen.getAllByText(/200/).length).toBeGreaterThan(0);
    // дневная позиция в карточке дня
    expect(screen.getByText('Антисептик')).toBeTruthy();
    expect(props.priceOf('i9')).toBe(200);
  });
});

/** Navigation-п.3: пустые состояния этапов ②/③ с CTA «К меню ①» */
describe('Empty-state этапов (navigation-п.3)', () => {
  it('② «По дням»: нет дней и ручных позиций → empty-state + CTA', () => {
    const onGoToMenu = vi.fn();
    render(
      <TripDayShoppingTab dayShopping={[]} manualItems={[]} priceOf={() => undefined}
        excluded={new Set()} onToggleExcluded={vi.fn()} onGoToMenu={onGoToMenu} />
    );
    expect(screen.getByTestId('day-shopping-empty')).toBeTruthy();
    fireEvent.click(screen.getByTestId('day-shopping-empty-cta'));
    expect(onGoToMenu).toHaveBeenCalledTimes(1);
  });

});

/** Navigation-п.5: название блюда в карточке приёма — ссылка на просмотр рецепта */
describe('TripMealCard — ссылка на рецепт (navigation-п.5)', () => {
  const meal = {
    mealType: 'LUNCH' as MealType, recipeName: 'Уха', servings: 2, recipeId: 'r9',
    ingredients: [],
  };

  it('клик по строке .meal → onOpenComposition(tripMeal.id)', () => {
    const onOpenComposition = vi.fn();
    render(
      <TripMealCard meal={meal}
        tripMeal={{ id: 'm9', tripDayId: 'd1', mealType: 'LUNCH', recipeId: 'r9', sortOrder: 1 }}
        onOpenComposition={onOpenComposition} onDelete={vi.fn()} />
    );
    fireEvent.click(screen.getByText('Уха'));
    expect(onOpenComposition).toHaveBeenCalledWith('m9');
  });

  it('без tripMeal — обычный текст без действий', () => {
    render(
      <TripMealCard meal={meal} tripMeal={null}
        onOpenComposition={vi.fn()} onDelete={vi.fn()} />
    );
    expect(screen.getByText('Уха')).toBeTruthy();
  });
});
