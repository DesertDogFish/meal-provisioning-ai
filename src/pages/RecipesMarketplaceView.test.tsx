import 'fake-indexeddb/auto';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ToastProvider } from '../components/ToastProvider';
import { AuthProvider } from '../components/AuthProvider';
import { clearTokens } from '../db/authStorage';
import { db } from '../db/indexedDb';
import { api, getRecipes } from '../api/client';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
  getRecipes: vi.fn(),
  normalizeRecipe: (r: unknown) => r,
  humanize: (n: number, u: string) => `${n} ${u}`,
  formatMoney: (v: number) => String(v),
  UNIT_LABELS: { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' },
}));

import RecipesPage from './RecipesPage';

/** Мок getRecipes: формат — как в useRecipesPage.offline.test.tsx (модуль замокан целиком). */
const mockGetRecipes = getRecipes as unknown as {
  mockResolvedValue: (v: unknown) => void;
  mockRejectedValue: (e: Error) => void;
};

const recipe = (id: string, name: string, category: string, categoryId: number, cookMinutes: number) => ({
  id, name, mealType: 'DINNER', category, categoryId, categoryName: category,
  cookMinutes, baseServings: 2, source: 'MANUAL',
  ingredients: [{ ingredientId: 'p1', amount: 1 }],
  createdAt: '2026-12-04T01:00:00.000Z', updatedAt: '2026-12-04T01:00:00.000Z', syncStatus: 'synced' as const,
});

const categories = [
  { id: 1, name: 'КАШИ', imageUrl: null, dishCount: 2 },
  { id: 2, name: 'СУПЫ', imageUrl: null, dishCount: 1 },
  { id: 3, name: 'ДЕСЕРТЫ', imageUrl: null, dishCount: 0 },
];
const recipes = [
  recipe('r1', 'Овсянка с сухофруктами', 'КАШИ', 1, 10),
  recipe('r2', 'Манная каша с джемом', 'КАШИ', 1, 12),
  recipe('r3', 'Суп борщ походный', 'СУПЫ', 2, 40),
];

const renderPage = (entry = '/recipes') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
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
  mockGetRecipes.mockResolvedValue(recipes);
  (api.get as unknown as { mockImplementation: (f: (path: string) => unknown) => void })
    .mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ role: 'USER' });
      if (path === '/recipe-categories') return Promise.resolve(categories);
      if (path === '/trips') return Promise.resolve([]);
      return Promise.resolve({ content: [], totalElements: 0 });
    });
});

/** k1691 срез 3: витрина через настоящий хук страницы — категории → категория → карточка. */
describe('витрина «Блюда»: категории → сетка блюд', () => {
  it('главная витрина: плитки категорий со счётчиками и пустая категория', async () => {
    renderPage();
    await screen.findByTestId('recipe-category-kashi');
    expect(screen.getByTestId('recipe-category-kashi').textContent).toContain('Каши');
    expect(screen.getByTestId('recipe-category-count-kashi').textContent).toBe('2 блюда');
    expect(screen.getByTestId('recipe-category-count-deserty').textContent).toBe('Пока пусто');
    expect(screen.getByTestId('recipe-categories-summary').textContent).toBe('3 категории · 3 блюда');
  });

  it('deep-link ?category=kashi открывает сетку категории с карточками', async () => {
    renderPage('/recipes?category=kashi');
    await screen.findByTestId('dish-card-r1');
    expect(screen.getAllByTestId(/^dish-card-r/)).toHaveLength(2);
    expect(screen.queryByTestId('dish-card-r3')).toBeNull();
    expect(screen.getByTestId('dish-card-r1').textContent).toContain('каши · 10 мин · 1 продукт');
  });

  it('поиск на витрине находит блюдо по названию', async () => {
    renderPage();
    await screen.findByTestId('recipe-category-kashi');
    fireEvent.change(screen.getByLabelText('Найти блюдо'), { target: { value: 'борщ' } });
    await screen.findByTestId('dish-card-r3');
    expect(screen.queryByTestId('dish-card-r1')).toBeNull();
  });

  it('сортировка внутри категории переставляет карточки', async () => {
    renderPage('/recipes?category=kashi&sort=name');
    await screen.findByTestId('dish-grid');
    const ids = screen.getAllByTestId(/^dish-card-r/).map((el) => el.getAttribute('data-testid'));
    expect(ids).toEqual(['dish-card-r2', 'dish-card-r1']);
  });

  it('пустая категория: «Пока пусто», а не поломанная сетка', async () => {
    renderPage('/recipes?category=deserty');
    await screen.findByTestId('dish-grid-empty');
    expect(screen.getByTestId('dish-grid-empty').textContent).toContain('Пока пусто');
  });

  it('ошибка каталога без кэша: шапка и «Повторить», повтор перезагружает', async () => {
    mockGetRecipes.mockRejectedValue(new Error('Сеть недоступна'));
    renderPage();
    await screen.findByTestId('recipes-error');
    expect(screen.getByTestId('recipes-error').textContent).toContain('Не удалось загрузить рецепты');
    mockGetRecipes.mockResolvedValue(recipes);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(screen.queryByTestId('recipes-error')).toBeNull());
    await screen.findByTestId('recipe-category-kashi');
  });
});