/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { deriveTripView, type TripViewInput } from '../../utils/tripDerived';
import { checklistRowKey } from '../../utils/checklist';
import type { Trip, Recipe, Price } from '../../types/tripDetail';

import TripChecksMobile from './TripChecksMobile';

/**
 * k1714 (11.12.2026): «после 409 EXCLUDED_FROM_SHOPPING видимое значение чека
 * не откатывается». Поле строки uncontrolled: после отказа сервера оно обязано
 * вернуться к серверному значению, а не показывать отклонённый ввод.
 */

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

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

const boughtAll = (view: ReturnType<typeof deriveTripView>) => new Set(view.visibleShopping.map(i =>
  checklistRowKey({ ingredientId: String(i.ingredientId), needed: i.totalAmount })));

describe('TripChecksMobile — k1676 п.15: два режима ввода', () => {
  it('ввод позиции в режиме общей суммы: подтверждение возврата, сумма сбрасывается', async () => {
    const view = deriveTripView(viewInput());
    const onCommitGrand = vi.fn(async () => {});
    render(
      <TripChecksMobile view={view} boughtSet={boughtAll(view)}
                         onCommitActualTotal={vi.fn(async () => true)} grandTotal={1000}
                         onCommitGrand={onCommitGrand} onStage={vi.fn()} />,
    );
    expect((screen.getByLabelText('Сумма: Гречка') as HTMLInputElement).readOnly).toBe(true);

    fireEvent.focus(screen.getByLabelText('Сумма: Гречка'));
    await screen.findByRole('alertdialog', { name: /Вернуться к ценам по позициям/ });
    fireEvent.click(screen.getByRole('button', { name: 'Вернуться к позициям' }));

    await waitFor(() => expect((screen.getByLabelText('Сумма чека целиком') as HTMLInputElement).value).toBe(''));
    expect((screen.getByLabelText('Сумма: Гречка') as HTMLInputElement).readOnly).toBe(false);
    expect(onCommitGrand).toHaveBeenCalledWith(null);
  });
});

describe('k2116: офлайн-баннер на ④', () => {
  it('офлайн: баннер виден, экран продолжает работать', async () => {
    const { useOffline } = await import('../../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    const view = deriveTripView(viewInput());
    render(
      <TripChecksMobile view={view} boughtSet={boughtAll(view)}
                         onCommitActualTotal={vi.fn(async () => true)} onCommitGrand={vi.fn()} onStage={vi.fn()} />,
    );
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('m-trip-checks')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});

describe('TripChecksMobile — k1699: пустые чеки', () => {
  it('все позиции исключены — пусто с действием «К магазину»', () => {
    const base = deriveTripView(viewInput());
    const empty = deriveTripView(viewInput({
      shoppingExcluded: new Set(base.includedShoppingFinal.map(i => String(i.ingredientId))),
    }));
    const onStage = vi.fn();
    render(<TripChecksMobile view={empty} boughtSet={new Set()} onCommitActualTotal={vi.fn(async () => true)} onStage={onStage} />);
    expect(screen.getByText('Нет позиций для чека.')).toBeTruthy();
    // при закрытых чеках рядом есть ещё «К магазину» в ноте блокировки — жмём последнюю
    const buttons = screen.getAllByRole('button', { name: 'К магазину' });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onStage).toHaveBeenCalledWith('store');
  });
});

describe('TripChecksMobile — k1676 п.16: нота блокировки', () => {
  it('неполная закупка: поля disabled, текст и «К магазину»; полная — открыты', () => {
    const view = deriveTripView(viewInput());
    const onStage = vi.fn();
    const first = render(
      <TripChecksMobile view={view} boughtSet={new Set()}
                         onCommitActualTotal={vi.fn(async () => true)} onStage={onStage} />,
    );
    expect(screen.getByTestId('checks-lock').textContent).toMatch(/Чеки пока закрыты/);
    expect(screen.getByTestId('checks-lock').textContent).toMatch(/в магазине ещё ничего не отмечено/);
    expect((screen.getByLabelText('Сумма: Гречка') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'К магазину' }));
    expect(onStage).toHaveBeenCalledWith('store');
    first.unmount();

    // частично отмечено: «отмечено N из M, осталось K»
    const all = [...boughtAll(view)];
    const partial = render(
      <TripChecksMobile view={view} boughtSet={new Set(all.slice(0, 1))}
                         onCommitActualTotal={vi.fn(async () => true)} onStage={vi.fn()} />,
    );
    expect(screen.getByTestId('checks-lock').textContent)
      .toMatch(new RegExp('отмечено 1 из ' + all.length + ', осталось ' + (all.length - 1)));
    partial.unmount();

    render(
      <TripChecksMobile view={view} boughtSet={boughtAll(view)}
                         onCommitActualTotal={vi.fn(async () => true)} onStage={vi.fn()} />,
    );
    expect(screen.queryByTestId('checks-lock')).toBeNull();
    expect((screen.getByLabelText('Сумма: Гречка') as HTMLInputElement).disabled).toBe(false);
  });
});

describe('TripChecksMobile — k1714: откат поля после 409', () => {
  it('отклонённый сервером ввод не остаётся в поле и не попадает в «Итого по чекам»', async () => {
    const view = deriveTripView(viewInput());
    // закупка закрыта: все строки отмечены «куплено», поля ввода активны
    const bought = new Set(view.visibleShopping.map(i =>
      checklistRowKey({ ingredientId: String(i.ingredientId), needed: i.totalAmount })));
    const onCommitActualTotal = vi.fn(async () => false);
    render(
      <TripChecksMobile view={view} boughtSet={bought}
                         onCommitActualTotal={onCommitActualTotal} onStage={vi.fn()} />,
    );

    const input = screen.getByLabelText('Сумма: Гречка') as HTMLInputElement;
    const serverValue = input.value; // прежнее серверное значение
    fireEvent.input(input, { target: { value: '123' } });
    // живой черновик виден до сохранения
    expect(screen.getByTestId('checks-total').textContent).toMatch(/123/);

    fireEvent.blur(input);
    expect(onCommitActualTotal).toHaveBeenCalledWith(expect.objectContaining({ ingredientId: 'i1' }), 123);

    // после 409 поле пересоздано с серверным значением, итог снова план
    await waitFor(() =>
      expect((screen.getByLabelText('Сумма: Гречка') as HTMLInputElement).value).toBe(serverValue));
    expect(screen.getByTestId('checks-total').textContent).not.toMatch(/123/);
  });
});
