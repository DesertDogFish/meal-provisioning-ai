/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

import { api, getRecipes } from '../api/client';

import AddMealModal, { mealTypeByTime } from './AddMealModal';
import { ToastProvider } from './ToastProvider';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getRecipes: vi.fn(),
}));
vi.mock('../offline/localCatalog', () => ({ readLocalRecipes: vi.fn() }));
vi.mock('../offline/tripLocalActions', () => ({ createLocalMeal: vi.fn(), isNetworkError: () => false }));

// Типизированные моки вместо (x as any): правило no-explicit-any в src.
const getRecipesMock = getRecipes as unknown as { mockResolvedValue: (v: unknown) => void };
const apiPostMock = api.post as unknown as {
  mockResolvedValue: (v: unknown) => void;
  mockRejectedValue: (e: unknown) => void;
  mock: { calls: [unknown, unknown][] };
};

/** matchMedia-заглушка: happy-dom по умолчанию отдаёт matches=true на любой запрос. */
const mediaMatch = (matches: boolean) => (query: string) => ({
  matches,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
});

const DAY = { dayId: 'd1', dayDate: '2026-05-01', dayIndex: 1 };
const RECIPES = [
  { id: 'r1', name: 'Гречка с тушёнкой', mealType: 'LUNCH', category: 'второе', cookMinutes: 25, ingredients: [] },
  { id: 'r2', name: 'Овсянка', mealType: 'BREAKFAST', category: 'каши', cookMinutes: 10, ingredients: [] },
];

function renderModal() {
  return render(
    <ToastProvider>
      <AddMealModal tripId="t1" defaultPeople={4} day={DAY} onClose={vi.fn()} onAdded={vi.fn()} />
    </ToastProvider>,
  );
}

describe('AddMealModal — макет trip-web.html (k1139)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('matchMedia', mediaMatch(false));
    getRecipesMock.mockResolvedValue(RECIPES);
    apiPostMock.mockResolvedValue({ id: 'm1' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('заголовок, подзаголовок дня, поиск и дропдаун категорий', async () => {
    renderModal();
    expect(screen.getByText('Добавить блюдо')).toBeTruthy();
    expect(screen.getByText(/День 1/)).toBeTruthy();
    expect(screen.getByLabelText('Найти блюдо')).toBeTruthy();
    const trigger = screen.getByLabelText('Все категории');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('listbox', { name: 'Категории блюд' })).toBeNull();
    await screen.findByText('Гречка с тушёнкой');
    expect(screen.queryByText('Количество человек')).toBeNull();
    expect(screen.queryByText(/настроить состав/)).toBeNull();
  });

  it('категории: панель открывается по клику и закрывается выбором', async () => {
    renderModal();
    const trigger = screen.getByLabelText('Все категории');
    fireEvent.click(trigger);
    expect(await screen.findByRole('listbox', { name: 'Категории блюд' })).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'каши' }));
    expect(screen.queryByRole('listbox', { name: 'Категории блюд' })).toBeNull();
    expect(trigger.textContent).toContain('каши');
  });

  it('радио-строка выбирается и «Добавить» отправляет приём', async () => {
    const onAdded = vi.fn();
    render(<ToastProvider><AddMealModal tripId="t1" defaultPeople={4} day={DAY} onClose={vi.fn()} onAdded={onAdded} /></ToastProvider>);
    const row = await screen.findByText('Гречка с тушёнкой');
    fireEvent.click(row);
    const option = screen.getByRole('option', { name: /Гречка с тушёнкой/ });
    expect(option.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Обед' }));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [url, body] = apiPostMock.mock.calls[0];
    expect(String(url)).toContain('/trips/t1/days/d1/meals');
    expect(body).toEqual({ mealType: 'LUNCH', recipeId: 'r1' });
  });

  it('фильтр по категории оставляет только блюда этой категории', async () => {
    renderModal();
    await screen.findByText('Гречка с тушёнкой');
    fireEvent.click(screen.getByLabelText('Все категории'));
    fireEvent.click(await screen.findByRole('option', { name: 'каши' }));
    expect(screen.getByText('Овсянка')).toBeTruthy();
    expect(screen.queryByText('Гречка с тушёнкой')).toBeNull();
  });

  it('лимит выдачи: 20 строк, «Показать ещё» добавляет остаток', async () => {
    const many = Array.from({ length: 61 }, (_, i) => ({
      id: `r${i}`, name: `Блюдо ${i}`, mealType: 'LUNCH', category: 'второе', cookMinutes: 5, ingredients: [],
    }));
    getRecipesMock.mockResolvedValue(many);
    renderModal();
    await screen.findByText('Блюдо 0');
    expect(screen.getAllByRole('option')).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: /Показать ещё 41/ }));
    expect(screen.getAllByRole('option')).toHaveLength(40);
  });

  it('пустой список: «Ничего не найдено» и подсказка, что изменить', async () => {
    getRecipesMock.mockResolvedValue([]);
    renderModal();
    expect(await screen.findByText('Ничего не найдено')).toBeTruthy();
    expect(screen.getByText('Измените категорию или запрос')).toBeTruthy();
  });

  it('ошибка отправки: текст под списком, модалка и выбор не теряются', async () => {
    apiPostMock.mockRejectedValue(new Error('boom'));
    renderModal();
    fireEvent.click(await screen.findByText('Гречка с тушёнкой'));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('option', { name: /Гречка с тушёнкой/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('mealTypeByTime: приём по времени суток', () => {
    const at = (h: number) => mealTypeByTime(new Date(2026, 11, 12, h, 0, 0));
    expect(at(8)).toBe('BREAKFAST');
    expect(at(12)).toBe('LUNCH');
    expect(at(18)).toBe('DINNER');
    expect(at(23)).toBe('SNACK');
  });

  it('на телефоне категории открываются шторкой: поиск, выбор, закрытие', async () => {
    vi.stubGlobal('matchMedia', mediaMatch(true));
    renderModal();
    await screen.findByText('Гречка с тушёнкой');

    fireEvent.click(screen.getByLabelText('Все категории'));
    const sheet = await screen.findByTestId('add-meal-categories');
    expect(within(sheet).getByText('Категории')).toBeTruthy();

    fireEvent.change(within(sheet).getByLabelText('Найти категорию'), { target: { value: 'каш' } });
    expect(within(sheet).queryByRole('option', { name: 'второе' })).toBeNull();
    fireEvent.click(within(sheet).getByRole('option', { name: 'каши' }));

    expect(screen.queryByTestId('add-meal-categories')).toBeNull();
    expect(screen.getByLabelText('Все категории').textContent).toContain('каши');
    expect(screen.getByText('Овсянка')).toBeTruthy();
    expect(screen.queryByText('Гречка с тушёнкой')).toBeNull();
  });

  it('k3452: поиск сужает список и не теряет совпадения по ингредиенту', async () => {
    getRecipesMock.mockResolvedValue([
      { id: 'r1', name: 'Гречка с тушёнкой', mealType: 'LUNCH', category: 'второе', cookMinutes: 25, ingredients: [] },
      { id: 'r2', name: 'Овсянка', mealType: 'BREAKFAST', category: 'каши', cookMinutes: 10, ingredients: [] },
      { id: 'r3', name: 'Суп', mealType: 'LUNCH', category: 'второе', cookMinutes: 30, ingredients: [{ ingredient: { name: 'Соль' } }] },
    ]);
    renderModal();
    await screen.findByText('Гречка с тушёнкой');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    const search = screen.getByLabelText('Найти блюдо');
    fireEvent.change(search, { target: { value: 'Греч' } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    // сервер ищет и по ингредиенту - совпадение по «Соль» обязано остаться в списке
    fireEvent.change(search, { target: { value: 'Соль' } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    expect(screen.getByText('Суп')).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));
  });
});
