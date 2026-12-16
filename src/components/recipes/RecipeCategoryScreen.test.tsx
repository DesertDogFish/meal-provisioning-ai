/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { RecipeCategory } from '../../types';

import type { DishCardModel } from './DishCard';
import RecipeCategoryScreen from './RecipeCategoryScreen';

/**
 * k4386: coverage-гейт (perFile 80%) краснел на RecipeCategoryScreen.tsx -
 * непокрыты строки 97 (кнопка «Очистить поиск» внутри экрана) и 133
 * (onResetSearch в rail-ветке). Здесь только эти два действия: остальные
 * ветки экрана уже держит RecipesMarketplace.test.tsx.
 */

const categories: RecipeCategory[] = [
  { id: 1, name: 'КАШИ', imageUrl: null, dishCount: 2 },
  { id: 2, name: 'СУПЫ', imageUrl: null, dishCount: 1 },
];

const dish: DishCardModel = {
  id: 'r1', name: 'Овсянка с сухофруктами', cookMinutes: 10, category: 'КАШИ', categoryName: 'КАШИ',
  imageUrl: null, ingredients: [], imageAssetId: null,
};

type Props = Parameters<typeof RecipeCategoryScreen>[0];
const base: Props = {
  category: categories[0], slug: 'kashi', dishes: [dish], query: '', onQuery: () => {}, total: 1, onBack: () => {},
};

function renderScreen(over: Partial<Props> = {}) {
  return render(
    <MemoryRouter>
      <RecipeCategoryScreen {...base} {...over} />
    </MemoryRouter>,
  );
}

beforeEach(() => cleanup());

describe('RecipeCategoryScreen', () => {
  it('кнопка «Очистить поиск» отдаёт пустой запрос', () => {
    const onQuery = vi.fn();
    renderScreen({ query: 'манн', onQuery });
    fireEvent.click(screen.getByRole('button', { name: 'Очистить поиск' }));
    expect(onQuery).toHaveBeenCalledWith('');
  });

  it('rail: сброс пустого поиска очищает запрос', () => {
    const onQuery = vi.fn();
    renderScreen({ view: 'rail', dishes: [], query: 'zzz-нет-такого', onQuery });
    fireEvent.click(screen.getByTestId('dish-grid-empty-reset'));
    expect(onQuery).toHaveBeenCalledWith('');
  });

  it('rail: сброс пустого фильтра любимых очищает запрос и снимает фильтр', () => {
    const onQuery = vi.fn();
    const onToggleFav = vi.fn();
    renderScreen({ view: 'rail', dishes: [], favOnly: true, onToggleFav, onQuery });
    expect(screen.getByTestId('dish-grid-empty-favorites')).toBeTruthy();
    fireEvent.click(screen.getByTestId('dish-grid-empty-reset'));
    expect(onQuery).toHaveBeenCalledWith('');
    expect(onToggleFav).toHaveBeenCalledTimes(1);
  });

  it('loading: состояние загрузки, а не готовой сетки', () => {
    renderScreen({ loading: true, dishes: [] });
    expect(screen.getByTestId('recipe-category-screen-kashi').getAttribute('data-state')).toBe('loading');
    expect(screen.getByTestId('dish-grid-loading')).toBeTruthy();
  });
});
