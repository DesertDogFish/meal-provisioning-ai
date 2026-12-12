/// <reference types="vitest/globals" />
/**
 * k1720: блок «Закупка» на веб-«Итоге» (TripItogWeb).
 *
 * RED до фикса: строка купленной позиции без цены выводилась как «не куплено»,
 * потому что статус брался из цены (`price > 0 ? … : 'не куплено'`), а отметка
 * не читалась. GREEN после: «куплено · …», цена отдельно, расчётная с «≈».
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import type { Price, Recipe, Trip } from '../types/tripDetail';
import { checklistRowKey } from '../utils/checklist';
import { deriveTripView, type TripViewInput } from '../utils/tripDerived';

import TripItogWeb from './TripItogWeb';

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

const TRIP_ID = 't1';
const GREETS = 'Гречка';
const STEW = 'Тушёнка';

function tripFixture(over: Partial<Trip> = {}): Trip {
  return {
    id: TRIP_ID, userId: 'u1', name: 'Тестовый поход',
    startDate: '2026-07-01', endDate: '2026-07-01', defaultPeople: 2,
    days: [
      { id: 'd1', tripId: TRIP_ID, dayDate: '2026-07-01', meals: [
        { id: 'm1', tripDayId: 'd1', mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 1 },
        { id: 'm2', tripDayId: 'd1', mealType: 'DINNER', recipeId: 'r2', sortOrder: 2 },
      ] },
    ],
    ...over,
  };
}

const recipes: Recipe[] = [
  { id: 'r1', name: 'Каша', mealType: 'BREAKFAST', baseServings: 2, ingredients: [
    { ingredientId: 'i1', amount: 1, ingredient: { id: 'i1', name: GREETS, unit: 'KG' } },
  ] },
  { id: 'r2', name: 'Рагу', mealType: 'DINNER', baseServings: 2, ingredients: [
    { ingredientId: 'i2', amount: 2, ingredient: { id: 'i2', name: STEW, unit: 'PCS' } },
  ] },
];

/** У «Тушёнки» цены нет вовсе — именно этот случай давал ложное «не куплено». */
const prices: Price[] = [
  { id: 'p1', ingredientId: 'i1', pricePerUnit: 100, currency: 'RUB', effectiveFrom: '2026-06-01' },
];

function viewInput(over: Partial<TripViewInput> = {}): TripViewInput {
  return {
    trip: tripFixture(), recipes, tripRecipes: [],
    recipesMap: new Map(recipes.map(r => [r.id, r])),
    tripEdits: [], prices, manualItems: [], products: [],
    draftOverrides: {}, shoppingExcluded: new Set<string>(),
    checklistBought: new Set<string>(),
    sortSpec: { field: 'ingredientName', dir: 'asc' },
    ...over,
  };
}

/** Ключ отметки берём из view (общая утилита), а не собираем руками. */
function boughtKeyFor(view: ReturnType<typeof deriveTripView>, name: string): string {
  const row = view.checklist.flatMap(g => g.rows).find(r => r.name === name);
  if (!row) throw new Error(`нет строки чеклиста: ${name}`);
  return checklistRowKey(row);
}

function renderShop(view: ReturnType<typeof deriveTripView>, boughtSet: ReadonlySet<string>, trip = tripFixture()) {
  const { container } = render(
    <TripItogWeb trip={trip} view={view} boughtSet={boughtSet} onOpenComposition={() => {}} />,
  );
  fireEvent.click(screen.getByRole('tab', { name: 'Закупка' }));
  const rowText = (name: string) => {
    const row = [...container.querySelectorAll('.rowitem')].find(el => el.textContent?.includes(name));
    return (row?.textContent ?? '').replace(/\s+/g, ' ').trim();
  };
  const headerText = () => (container.querySelector('.panel-head .panel-sub')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return { rowText, headerText };
}

describe('TripItogWeb → «Закупка» (k1720)', () => {
  it('куплено в магазине, цены нет → «куплено · —», а не «не куплено»', () => {
    const base = deriveTripView(viewInput());
    const key = boughtKeyFor(base, STEW);
    const view = deriveTripView(viewInput({ checklistBought: new Set([key]) }));
    const { rowText } = renderShop(view, new Set([key]));

    const row = rowText(STEW);
    expect(row).toContain('куплено');
    expect(row).not.toContain('не куплено');
    expect(row).toContain('—');
  });

  it('куплено, есть только расчётная цена → статус и «≈»', () => {
    const base = deriveTripView(viewInput());
    const key = boughtKeyFor(base, GREETS);
    const view = deriveTripView(viewInput({ checklistBought: new Set([key]) }));
    const { rowText } = renderShop(view, new Set([key]));

    const row = rowText(GREETS);
    expect(row).toContain('куплено · ≈');
    expect(row).not.toContain('не куплено');
  });

  it('введённая цена → без «≈» и без статуса (как в макете)', () => {
    const view = deriveTripView(viewInput({ draftOverrides: { i1: { price: 350, total: 350 } } }));
    const { rowText } = renderShop(view, new Set());

    const row = rowText(GREETS);
    expect(row).toContain('350 ₽');
    expect(row).not.toContain('≈');
    expect(row).not.toMatch(/куплено/);
  });

  it('общая сумма чека без деталей: шапка без «≈», строки остаются расчётными', () => {
    const trip = tripFixture({ checksGrandTotal: 5000 } as Partial<Trip>);
    const view = deriveTripView(viewInput({ trip }));
    const { rowText, headerText } = renderShop(view, new Set(), trip);

    expect(headerText()).toContain('5 000 ₽');
    expect(headerText()).not.toContain('≈');
    expect(rowText(GREETS)).toContain('≈');
  });
});

describe('k2116: офлайн-баннер на веб-⑤', () => {
  it('офлайн: баннер виден, итог на месте', async () => {
    const { useOffline } = await import('../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    const t = tripFixture();
    const view = deriveTripView({
      trip: t, recipes, tripRecipes: [], recipesMap: new Map(recipes.map((r) => [r.id, r])), tripEdits: [], prices: [],
      manualItems: [], products: [], draftOverrides: {}, shoppingExcluded: new Set(),
      checklistBought: new Set(), sortSpec: { field: 'ingredientName', dir: 'asc' },
    });
    render(<TripItogWeb trip={t} view={view} boughtSet={new Set()} onOpenComposition={vi.fn()} />);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('trip-itog')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});

