/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { getRecipes } from '../api/client';

import AddMealModal from './AddMealModal';
import { ToastProvider } from './ToastProvider';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getRecipes: vi.fn(),
}));
vi.mock('../offline/localCatalog', () => ({ readLocalRecipes: vi.fn() }));
vi.mock('../offline/tripLocalActions', () => ({ createLocalMeal: vi.fn(), isNetworkError: () => false }));

const getRecipesMock = getRecipes as unknown as { mockResolvedValue: (v: unknown) => void };

/** matchMedia-заглушка: веб-ветка (дропдаун категорий), как в parity-тесте. */
const mediaMatch = (matches: boolean) => (query: string) => ({
  matches, media: query, onchange: null,
  addEventListener: () => {}, removeEventListener: () => {},
  addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
});

const DAY = { dayId: 'd1', dayDate: '2026-05-01', dayIndex: 1 };
/** Сервер уже сказал, какие блюда любимые: фильтр обязан читать это поле. */
const RECIPES = [
  { id: 'r1', name: 'Гречка с тушёнкой', mealType: 'LUNCH', category: 'второе', cookMinutes: 25, ingredients: [], favorite: true },
  { id: 'r2', name: 'Овсянка', mealType: 'BREAKFAST', category: 'каши', cookMinutes: 10, ingredients: [], favorite: false },
];

function renderModal() {
  return render(
    <ToastProvider>
      <AddMealModal tripId="t1" defaultPeople={4} day={DAY} onClose={vi.fn()} onAdded={vi.fn()} />
    </ToastProvider>,
  );
}

describe('AddMealModal — сердце-фильтр «только любимые» (k2926)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('matchMedia', mediaMatch(false));
    getRecipesMock.mockResolvedValue(RECIPES);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('кнопка у поиска фильтрует список по favorite, повтор возвращает все', async () => {
    renderModal();
    await screen.findByText('Гречка с тушёнкой');
    expect(screen.getByText('Овсянка')).toBeTruthy();

    const filter = screen.getByLabelText('Только любимые');
    fireEvent.click(filter);

    expect(filter.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Гречка с тушёнкой')).toBeTruthy();
    expect(screen.queryByText('Овсянка')).toBeNull();

    fireEvent.click(filter);
    expect(screen.getByText('Овсянка')).toBeTruthy();
  });

  it('пустое состояние при включённом фильтре объясняет, что любимых нет', async () => {
    getRecipesMock.mockResolvedValue(RECIPES.map((recipe) => ({ ...recipe, favorite: false })));
    renderModal();
    await screen.findByText('Гречка с тушёнкой');

    fireEvent.click(screen.getByLabelText('Только любимые'));

    expect(screen.getByText('Нет любимых блюд')).toBeTruthy();
    expect(screen.getByText('Отметьте блюдо сердцем в каталоге')).toBeTruthy();
  });
});
