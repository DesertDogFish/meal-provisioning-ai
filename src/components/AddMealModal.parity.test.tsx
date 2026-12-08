/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { api, getRecipes } from '../api/client';
import AddMealModal from './AddMealModal';
import { ToastProvider } from './ToastProvider';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getRecipes: vi.fn(),
}));
vi.mock('../offline/localCatalog', () => ({ readLocalRecipes: vi.fn() }));
vi.mock('../offline/tripLocalActions', () => ({ createLocalMeal: vi.fn(), isNetworkError: () => false }));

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
    (getRecipes as any).mockResolvedValue(RECIPES);
    (api.post as any).mockResolvedValue({ id: 'm1' });
  });

  it('заголовок, подзаголовок дня, поиск и дропдаун категорий', async () => {
    renderModal();
    expect(screen.getByText('Добавить блюдо')).toBeTruthy();
    expect(screen.getByText(/День 1/)).toBeTruthy();
    expect(screen.getByLabelText('Найти блюдо')).toBeTruthy();
    const trigger = screen.getByLabelText('Все категории');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    // список категорий НЕ рендерится до клика — только триггер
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
    const [url, body] = (api.post as any).mock.calls[0];
    expect(String(url)).toContain('/trips/t1/days/d1/meals');
    expect(body).toEqual({ mealType: 'LUNCH', recipeId: 'r1' });
  });
});
