/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { deriveTripView, type TripViewInput } from '../utils/tripDerived';
import type { Trip, Recipe, Price } from '../types/tripDetail';

import { TripChecksWeb } from './TripChecksWeb';

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

/**
 * k1679 (10.12.2026): «ввёл общую сумму чека — в „Итоге“ план, словно не вводил».
 * Поле общей суммы теперь инициализируется сохранённым значением похода,
 * сохраняется на сервер (PUT) и очищается через DELETE; позиции в этом режиме
 * readOnly (как в макете).
 */

/**
 * k1644 (ревью 10.12.2026, п.4): исключённые из закупки позиции не рисуются в
 * веб-«Чеках» как вводимые и не считаются в «вписано» — как на мобильных и в
 * макете (`renderChecks` → `inShop()`). Было: «вписано 6 из 18» при 11 исключённых.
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
    { ingredientId: 'i3', amount: 1, ingredient: { id: 'i3', name: 'Соль', unit: 'KG' } },
  ] },
];

const prices: Price[] = [
  { id: 'p1', ingredientId: 'i1', pricePerUnit: 100, currency: 'RUB', effectiveFrom: '2026-06-01' },
  { id: 'p2', ingredientId: 'i2', pricePerUnit: 50, currency: 'RUB', effectiveFrom: '2026-06-01' },
  { id: 'p3', ingredientId: 'i3', pricePerUnit: 30, currency: 'RUB', effectiveFrom: '2026-06-01' },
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

afterEach(cleanup);

describe('TripChecksWeb — исключённые позиции (k1644 п.4)', () => {
  it('исключённая не рисуется и не входит в «вписано из N», но виден счётчик-пояснение', () => {
    const view = deriveTripView(viewInput({ shoppingExcluded: new Set(['i2']) }));
    render(<TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={vi.fn()} />);
    // Тушёнка исключена — строки ввода нет (у мобильных так же)
    expect(screen.queryByText('Тушёнка')).toBeNull();
    // «вписано» — по НЕисключённым: 2 позиции (Гречка, Соль), а не 3
    expect(screen.getByText(/вписано 0 из 2 позиций/)).toBeTruthy();
    // исключение не молчаливое: сколько позиций и что они не учитываются
    expect(screen.getByTestId('checks-excluded-hint').textContent)
      .toContain('Исключено из закупки: 1 позиция — в чеках не учитываются.');
  });

  it('ввод чека обновляет «вписано» по неисключённым позициям', () => {
    const view = deriveTripView(viewInput({ shoppingExcluded: new Set(['i2']) }));
    render(<TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={vi.fn()} />);
    const input = screen.getByLabelText('Сумма: Гречка');
    fireEvent.blur(input, { target: { value: '100' } });
    expect(screen.getByText(/вписано 1 из 2 позиций/)).toBeTruthy();
    expect(screen.getByText('Итого по чекам')).toBeTruthy();
  });

  it('P0 10.12.2026: сумма на исключённой позиции не учитывается, но видно, что она сохранена', () => {
    // чек ввели ДО исключения (исторические данные) — он не должен попадать ни в
    // «вписано», ни в итог; подсказка говорит об этом прямо, а не молчит
    const view = deriveTripView(viewInput({
      shoppingExcluded: new Set(['i2']),
      draftOverrides: { i2: { price: 50, total: 100 } },
    }));
    render(<TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={vi.fn()} />);
    expect(screen.getByText(/вписано 0 из 2 позиций/)).toBeTruthy();
    expect(screen.queryByText('Тушёнка')).toBeNull();
    expect(screen.getByTestId('checks-excluded-hint').textContent)
      .toContain('Исключено из закупки: 1 позиция — в чеках не учитываются. По 1 из них суммы уже сохранены — они тоже не учитываются.');
    // чеков по включённым позициям нет — в итоге ПЛАН, а не «итого по чекам»;
    // сумма сохранённого чека исключённой позиции сюда не попадает
    expect(screen.getByText('План закупки')).toBeTruthy();
  });

  it('P2-3: Enter + blur шлют ОДИН запрос (без дубля PUT/DELETE)', () => {
    const view = deriveTripView(viewInput({ shoppingExcluded: new Set(['i2']) }));
    const onCommitActualTotal = vi.fn();
    render(<TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={onCommitActualTotal} />);
    const input = screen.getByLabelText('Сумма: Гречка');
    fireEvent.change(input, { target: { value: '100' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    expect(onCommitActualTotal).toHaveBeenCalledTimes(1);
    expect(onCommitActualTotal).toHaveBeenCalledWith(expect.objectContaining({ ingredientId: 'i1' }), 100);

    // очистка тем же путём — тоже одно удаление
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    expect(onCommitActualTotal).toHaveBeenCalledTimes(2);
    expect(onCommitActualTotal).toHaveBeenLastCalledWith(expect.objectContaining({ ingredientId: 'i1' }), null);
  });

  it('k1714: 409 от сервера — поле чека и «Итого по чекам» откатываются к серверным данным', async () => {
    const view = deriveTripView(viewInput());
    // Сервер отклонил сохранение (409 EXCLUDED_FROM_SHOPPING) и уже откатил
    // свои данные: компонент обязан вернуть и поле, и итог, а не показывать 123.
    const onCommitActualTotal = vi.fn(async () => false);
    render(<TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={onCommitActualTotal} />);
    const input = screen.getByLabelText('Сумма: Гречка') as HTMLInputElement;
    const serverValue = input.value; // прежнее (серверное) значение поля

    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // оптимистично введённое видно сразу (это и было багом после 409)
    expect(input.value).toBe('123');
    expect(document.querySelector('.checks-sum')?.textContent).toMatch(/123/);

    await waitFor(() => expect(input.value).toBe(serverValue));
    // итог пересчитан из серверных данных: снова план (100+100+30), а не 123
    expect(screen.getByText('План закупки')).toBeTruthy();
    expect(document.querySelector('.checks-sum')?.textContent).toMatch(/230/);
    expect(document.querySelector('.checks-sum')?.textContent).not.toMatch(/123/);
  });
});

describe('TripChecksWeb — k1679: сохранённая общая сумма чека', () => {
  it('поле инициализируется сохранённым значением, позиции readOnly, итог = общая сумма', () => {
    const withGrand = { ...trip, checksGrandTotal: 5000 };
    const view = deriveTripView(viewInput({ trip: withGrand }));
    expect(view.moneyTotals.total).toBe(5000);
    render(
      <TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={vi.fn()}
                     grandTotal={5000} onCommitGrand={vi.fn()} />,
    );
    const grand = screen.getByLabelText('Общая сумма чека') as HTMLInputElement;
    expect(grand.value).toBe('5000');
    // позиции в режиме общей суммы — только для чтения (как в макете)
    expect((screen.getByLabelText('Сумма: Гречка') as HTMLInputElement).readOnly).toBe(true);
    // режим объяснён подписью, а не молчит
    expect(screen.getByTestId('checks-grand-hint').textContent).toContain('общая сумма чека');
    // итог — общая сумма, а не план по позициям
    expect(document.querySelector('.checks-sum')?.textContent).toMatch(/5\s*000/);
  });

  it('ввод новой общей суммы → onCommitGrand(значение); очистка → onCommitGrand(null)', () => {
    const view = deriveTripView(viewInput());
    const onCommitGrand = vi.fn();
    render(
      <TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={vi.fn()}
                     grandTotal={null} onCommitGrand={onCommitGrand} />,
    );
    const grand = screen.getByLabelText('Общая сумма чека') as HTMLInputElement;

    fireEvent.change(grand, { target: { value: '7000' } });
    fireEvent.blur(grand);
    expect(onCommitGrand).toHaveBeenCalledWith(7000);

    fireEvent.change(grand, { target: { value: '' } });
    fireEvent.blur(grand);
    expect(onCommitGrand).toHaveBeenLastCalledWith(null);
  });
});

describe('k2116: офлайн-баннер на веб-④', () => {
  it('офлайн: баннер виден, чеки на месте', async () => {
    const { useOffline } = await import('../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    const t = { id: 't1', userId: 'u1', name: 'T', startDate: '2026-07-01', endDate: '2026-07-01', defaultPeople: 2, days: [] } as unknown as Trip;
    const view = deriveTripView({
      trip: t, recipes: [], tripRecipes: [], recipesMap: new Map(), tripEdits: [], prices: [],
      manualItems: [], products: [], draftOverrides: {}, shoppingExcluded: new Set(),
      checklistBought: new Set(), sortSpec: { field: 'ingredientName', dir: 'asc' },
    });
    render(<TripChecksWeb view={view} boughtSet={new Set()} onCommitActualTotal={vi.fn()} />);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('trip-checks')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});

