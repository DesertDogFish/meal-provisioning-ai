/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import AddMealModal from './AddMealModal';
import { ToastProvider } from './ToastProvider';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getRecipes: vi.fn(),
  humanize: (n: number, u: string) => `${n} ${u}`,
}));

import { getRecipes } from '../api/client';

const DAY = { dayId: 'd1', dayDate: '2026-07-10', dayIndex: 2 };

/**
 * C1 (#1): «В „Добавить приём пищи" слайдер „Тип приёма" с кнопками переместить
 * вниз под поиск. Вместо него — дропдаун выбора категории, в которой ищем
 * (мультивыбор как в фильтрах)».
 *
 * Контракт:
 *  1) категории блюд выводятся pill-кнопками из каталога;
 *  2) выбор категории фильтрует список блюд (ИЛИ между выбранными);
 *  3) повторный клик снимает фильтр; «Сбросить» очищает все;
 *  4) тип приёма остаётся доступным (он уходит в payload при сохранении).
 */
describe('AddMealModal — C1: фильтр по категориям вместо слайдера типа приёма', () => {
  const catalog = [
    { id: 'r1', name: 'Гречка', mealType: 'LUNCH', category: 'ВТОРОЕ', ingredients: [] },
    { id: 'r2', name: 'Овсянка', mealType: 'BREAKFAST', category: 'КАШИ', ingredients: [] },
    { id: 'r3', name: 'Чай', mealType: 'BREAKFAST', category: 'НАПИТКИ', ingredients: [] },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRecipes).mockResolvedValue(catalog as never);
  });

  function renderModal() {
    return render(
      <ToastProvider>
        <AddMealModal
          tripId="t1"
          tripName="Алтай"
          defaultPeople={4}
          day={DAY}
          onClose={vi.fn()}
          onAdded={vi.fn()}
        />
      </ToastProvider>
    );
  }

  it('строит pills категорий из каталога', async () => {
    renderModal();

    expect(await screen.findByTestId('add-meal-categories')).toBeTruthy();
    expect(screen.getByTestId('add-meal-category-ВТОРОЕ')).toBeTruthy();
    expect(screen.getByTestId('add-meal-category-КАШИ')).toBeTruthy();
    expect(screen.getByTestId('add-meal-category-НАПИТКИ')).toBeTruthy();
  });

  it('выбранная категория скрывает блюда других категорий', async () => {
    renderModal();
    await screen.findByTestId('add-meal-categories');

    fireEvent.click(screen.getByTestId('add-meal-category-КАШИ'));

    await waitFor(() => {
      expect(screen.queryAllByText('Гречка').length).toBe(0);
    });
    expect(screen.queryAllByText('Овсянка').length).toBeGreaterThan(0);
  });

  it('мультивыбор: две категории показывают блюда обеих', async () => {
    renderModal();
    await screen.findByTestId('add-meal-categories');

    fireEvent.click(screen.getByTestId('add-meal-category-КАШИ'));
    fireEvent.click(screen.getByTestId('add-meal-category-НАПИТКИ'));

    await waitFor(() => {
      expect(screen.queryAllByText('Овсянка').length).toBeGreaterThan(0);
    });
    expect(screen.queryAllByText('Чай').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Гречка').length).toBe(0);
  });

  it('«Сбросить» возвращает полный список', async () => {
    renderModal();
    await screen.findByTestId('add-meal-categories');

    fireEvent.click(screen.getByTestId('add-meal-category-КАШИ'));
    await waitFor(() => {
      expect(screen.queryAllByText('Гречка').length).toBe(0);
    });

    fireEvent.click(screen.getByTestId('add-meal-categories-reset'));

    await waitFor(() => {
      expect(screen.queryAllByText('Гречка').length).toBeGreaterThan(0);
    });
  });

  it('тип приёма остался на экране (уходит в payload сохранения)', async () => {
    renderModal();
    await screen.findByTestId('add-meal-categories');

    expect(screen.getByRole('group', { name: 'Тип приёма' })).toBeTruthy();
  });
});
