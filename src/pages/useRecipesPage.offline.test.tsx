import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ToastProvider } from '../components/ToastProvider';
import { AuthProvider } from '../components/AuthProvider';
import { clearTokens } from '../db/authStorage';
import { db } from '../db/indexedDb';
import { api, getRecipes } from '../api/client';
import { readLocalRecipes } from '../offline/localCatalog';

/**
 * Задача k314 (k307 «офлайн на всех экранах»): экран «Блюда» открывается без
 * сети на данных из IndexedDB, а не показывает «Не удалось загрузить рецепты».
 *
 * Проверяем ровно поведение хука через страницу: сеть упала — рецепты из
 * локального кэша отрисованы и ошибки нет; кэш пуст — прежняя ошибка (регресс).
 */

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
  getRecipes: vi.fn(),
  normalizeRecipe: (r: unknown) => r,
  humanize: (n: number, u: string) => `${n} ${u}`,
  formatMoney: (v: number) => String(v),
  UNIT_LABELS: { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' },
}));

import RecipesPage from './RecipesPage';

/** Мок getRecipes: в тестах он настраивается разными способами, тип размыт намеренно. */
const mockGetRecipes = getRecipes as unknown as { mockRejectedValue: (e: Error) => void };

const localRecipe = (id: string, name: string) => ({
  id,
  name,
  mealType: 'DINNER',
  category: 'Гарниры',
  baseServings: 2,
  source: 'MANUAL',
  ingredients: [{ ingredientId: 'p1', amount: 0.2 }],
  createdAt: '2026-12-04T01:00:00.000Z',
  updatedAt: '2026-12-04T01:00:00.000Z',
  syncStatus: 'synced' as const,
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/recipes']}>
      <AuthProvider>
        <ToastProvider>
          <RecipesPage />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  await clearTokens();
  await db.recipes.clear();
  await db.products.clear();
  localStorage.setItem('accessToken', 'mock-access-token-1');
  mockGetRecipes.mockRejectedValue(new Error('Нет сети'));
  (api.get as unknown as { mockImplementation: (f: (path: string) => unknown) => void })
    .mockImplementation((path: string) => {
    if (path === '/auth/me') return Promise.resolve({ role: 'ADMIN' });
    if (path === '/trips') return Promise.resolve([]);
    return Promise.resolve({ content: [], totalElements: 0 });
  });
});

describe('useRecipesPage — офлайн (k314)', () => {
  it('сеть упала, но локальный кэш не пуст: рецепты отрисованы, ошибки нет', async () => {
    await db.recipes.bulkPut([localRecipe('r1', 'Офлайн-гречка'), localRecipe('r2', 'Офлайн-суп')]);
    // кэш реально читается модулем-владельцем
    const local = await readLocalRecipes();
    expect(local).toHaveLength(2);

    renderPage();

    // k1691 (срез 3): офлайн-данные видит витрина — плитка категории из локального кэша
    // («Гарниры» обеих записей) со счётчиком 2; приёмка k314 та же: ошибки нет ни в шапке, ни тостом.
    await screen.findByTestId('recipe-category-garniry');
    expect(screen.getByTestId('recipe-category-count-garniry').textContent).toBe('2 блюда');
    // счётчик витрины считает именно локальные записи — их 2
    expect(screen.getByTestId('recipe-categories-summary').textContent).toContain('2 блюда');
    await waitFor(() => expect(screen.queryByText('Не удалось загрузить рецепты')).toBeNull());

    // переход в категорию: обе офлайн-записи — карточками
    fireEvent.click(screen.getByTestId('recipe-category-garniry'));
    await screen.findByTestId('dish-card-r1');
    expect(screen.getByTestId('dish-card-r1').textContent).toContain('Офлайн-гречка');
    expect(screen.getByTestId('dish-card-r2').textContent).toContain('Офлайн-суп');
  });

  it('сеть упала и локальный кэш пуст: прежняя ошибка (регресс)', async () => {
    renderPage();

    expect(await screen.findByText('Не удалось загрузить рецепты')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeTruthy();
  });
});