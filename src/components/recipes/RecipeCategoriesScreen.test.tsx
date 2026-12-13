/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { RecipeCategory } from '../../types';

import { categorySlug } from './RecipeCategoryArt';
import type { DishCardModel } from './DishCard';
import RecipeCategoriesScreen from './RecipeCategoriesScreen';

/**
 * k1656: экран категорий витрины «Блюда» (k1691/k1736) был без единого теста и
 * тянул coverage-гейт ниже 80%. Здесь ветки экрана: плитки, список, поиск,
 * веб-тулбар с дропдауном категорий, состояния загрузки/ошибки/пустоты и headSub.
 */

const categories: RecipeCategory[] = [
  { id: 1, name: 'КАШИ', imageUrl: null, dishCount: 2 },
  { id: 2, name: 'СУПЫ', imageUrl: null, dishCount: 1 },
  { id: 3, name: 'ДЕСЕРТЫ', imageUrl: null, dishCount: 0 },
];

const dish: DishCardModel = {
  id: 'r1', name: 'Борщ походный', cookMinutes: 40, category: 'СУПЫ', categoryName: 'СУПЫ',
  imageUrl: null, ingredients: [], imageAssetId: null,
};

type Props = Parameters<typeof RecipeCategoriesScreen>[0];
const base: Props = { categories, query: '', onQuery: () => {}, matches: [] };

function renderScreen(over: Partial<Props> = {}) {
  return render(
    <MemoryRouter>
      <RecipeCategoriesScreen {...base} {...over} />
    </MemoryRouter>,
  );
}

beforeEach(() => cleanup());

describe('RecipeCategoriesScreen', () => {
  it('плитки: подпись «N категорий · M блюд» и плитки; сегмента в плитках нет', () => {
    const { container } = renderScreen();
    expect(screen.getByTestId('recipe-categories-summary').textContent).toMatch(/^3 .+ · 3 .+$/);
    expect(container.querySelectorAll('.rm-cat')).toHaveLength(3);
    expect(screen.queryByTestId('recipe-category-segment')).toBeNull();
  });

  it('loading: подпись и скелетоны плиток', () => {
    renderScreen({ loading: true });
    expect(screen.getByTestId('recipe-categories-summary').textContent).toBe('Загрузка категорий…');
    expect(screen.getByTestId('recipe-categories-loading')).toBeTruthy();
  });

  it('error: состояние ошибки и «Повторить»', () => {
    const onRetry = vi.fn();
    renderScreen({ error: 'Сервер недоступен', onRetry });
    expect(screen.getByTestId('recipe-categories-error').textContent).toContain('Сервер недоступен');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('пусто: подсказка и «Создать блюдо»', () => {
    const onCreate = vi.fn();
    renderScreen({ categories: [], onCreate });
    expect(screen.getByTestId('recipe-categories-empty')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Создать блюдо' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('toolbar: дропдаун категорий, выбор, «все» и сброс', () => {
    const onCategory = vi.fn();
    const onQuery = vi.fn();
    const onReset = vi.fn();
    renderScreen({ toolbar: true, onCategory, onQuery, onReset });
    const dd = screen.getByTestId('recipes-category-dd');
    expect(dd.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(dd);
    expect(dd.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('option')).toHaveLength(4);
    fireEvent.click(screen.getByTestId('recipes-category-1'));
    expect(onCategory).toHaveBeenCalledWith(categorySlug(categories[0]));
    fireEvent.click(dd);
    fireEvent.click(screen.getByTestId('recipes-category-all'));
    expect(onCategory).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByTestId('recipes-reset'));
    expect(onQuery).toHaveBeenCalledWith('');
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('dish-search').getAttribute('placeholder')).toBe('Найти блюдо по названию…');
  });

  it('toolbar: клик мимо закрывает дропдаун', () => {
    renderScreen({ toolbar: true });
    fireEvent.click(screen.getByTestId('recipes-category-dd'));
    expect(screen.getByRole('listbox')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('toolbar: активная категория подписана в триггере', () => {
    renderScreen({ toolbar: true, activeSlug: categorySlug(categories[0]) });
    expect(screen.getByTestId('recipes-category-label').textContent).toBe('Категория: каши');
  });

  it('поиск: «Найдено», очистка и возврат к категориям', () => {
    const onQuery = vi.fn();
    const onHome = vi.fn();
    renderScreen({ query: 'борщ', matches: [dish], onQuery, onHome });
    expect(screen.getByText('Найдено: 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Очистить поиск' }));
    expect(onQuery).toHaveBeenCalledWith('');
    fireEvent.click(screen.getByTestId('recipe-categories-back'));
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it('список: «Все блюда · N», сегмент категорий и строки сетки', () => {
    const { container } = renderScreen({ view: 'list', matches: [dish] });
    expect(screen.getByText('Все блюда · 3')).toBeTruthy();
    expect(screen.getByTestId('recipe-category-segment')).toBeTruthy();
    expect(container.querySelector('.rm-grid--list')).toBeTruthy();
  });

  it('headSub: подпись уходит наверх и не дублируется в экране', () => {
    const headSub = vi.fn();
    renderScreen({ headSub });
    expect(headSub).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('recipe-categories-summary')).toBeNull();
  });
});
