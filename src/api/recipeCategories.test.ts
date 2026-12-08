/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { recipeMatchesCategory } from '../utils/recipeCategories';

import { mockServer } from './mockServer';

describe('k837 — категории блюд', () => {
  it('справочник отдаёт уникальные категории без дублей по регистру', () => {
    const cats = mockServer.handleRequest<Array<{ id: number; name: string }>>('GET', '/recipe-categories', null);
    expect(cats.length).toBeGreaterThan(0);
    const names = cats.map(c => c.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(cats.every(c => Number.isFinite(c.id) && c.name.length > 0)).toBe(true);
  });

  it('создание принимает categoryId и отдаёт categoryId/categoryName', () => {
    const created = mockServer.handleRequest<{ categoryId: number; categoryName: string; category: string }>(
      'POST',
      '/admin/recipes',
      {
        name: `Тест категории ${Date.now()}`,
        mealType: 'LUNCH',
        baseServings: 1,
        categoryId: 2,
        ingredients: [{ ingredientId: 'ing1', amount: 1 }],
      },
    );
    expect(created.categoryId).toBe(2);
    expect(created.categoryName).toBe('СУПЫ');
    expect(created.category).toBe('СУПЫ');
  });

  it('фильтр: по categoryId, fallback по имени без учёта регистра', () => {
    const cat = { id: 3, name: 'ВТОРОЕ' };
    expect(recipeMatchesCategory({ categoryId: 3, category: 'ВТОРОЕ' }, cat)).toBe(true);
    expect(recipeMatchesCategory({ categoryId: 2, category: 'СУПЫ' }, cat)).toBe(false);
    expect(recipeMatchesCategory({ categoryId: null, categoryName: 'второе' }, cat)).toBe(true);
    expect(recipeMatchesCategory({ categoryId: null, category: 'СУПЫ' }, cat)).toBe(false);
  });
});
