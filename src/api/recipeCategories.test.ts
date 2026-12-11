/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { recipeMatchesCategory } from '../utils/recipeCategories';

import { recipeCategoryKey } from './recipeCategories';
import { mockServer } from './mockServer';

describe('k837 — категории блюд', () => {
  it('справочник отдаёт уникальные категории без дублей по регистру', () => {
    const cats = mockServer.handleRequest<Array<{ id: number; name: string }>>('GET', '/recipe-categories', null);
    expect(cats.length).toBeGreaterThan(0);
    const names = cats.map(c => c.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(cats.every(c => Number.isFinite(c.id) && c.name.length > 0)).toBe(true);
  });

  it('k1691: справочник отдаёт imageUrl и dishCount, счётчик = глобальные блюда категории', () => {
    type Cat = { id: number; name: string; imageUrl?: string | null; dishCount?: number };
    const recipes = mockServer.handleRequest<Array<{ name: string; category?: string; tripId?: string | null }>>(
      'GET',
      '/recipes',
      null,
    );
    const cats = mockServer.handleRequest<Cat[]>('GET', '/recipe-categories', null);
    expect(cats.length).toBe(7);
    for (const cat of cats) {
      // картинок категорий в моке нет — null, клиент рисует fallback
      expect(cat.imageUrl).toBeNull();
      const expected = recipes.filter(
        r => r.tripId == null && String(r.category ?? '').trim().toLowerCase() === cat.name.toLowerCase(),
      ).length;
      expect(cat.dishCount).toBe(expected);
    }
    expect(cats.some(c => (c.dishCount ?? 0) > 0)).toBe(true);
  });

  it('k1691: счётчик считается на каждый запрос — новое блюдо увеличивает dishCount категории', () => {
    type Cat = { id: number; name: string; dishCount?: number };
    const before = mockServer.handleRequest<Cat[]>('GET', '/recipe-categories', null)
      .find(c => c.id === 2)?.dishCount ?? 0;
    mockServer.handleRequest('POST', '/admin/recipes', {
      name: `k1691 Счётчик ${Date.now()}`,
      mealType: 'LUNCH',
      baseServings: 1,
      categoryId: 2,
      ingredients: [{ ingredientId: 'ing1', amount: 1 }],
    });
    const after = mockServer.handleRequest<Cat[]>('GET', '/recipe-categories', null)
      .find(c => c.id === 2)?.dishCount ?? 0;
    expect(after).toBe(before + 1);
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

  it('k1692: ключ схлопывания — trim + lower, как UNIQUE (lower(btrim(name))) в БД', () => {
    // «ВЫПЕЧКА», «Выпечка» и «выпечка » — одна категория (схема V59), а не три строки селекта.
    expect(recipeCategoryKey('ВЫПЕЧКА')).toBe(recipeCategoryKey('Выпечка'));
    expect(recipeCategoryKey('выпечка ')).toBe(recipeCategoryKey('ВЫПЕЧКА'));
    expect(recipeCategoryKey('  выпечка  ')).toBe(recipeCategoryKey('ВЫПЕЧКА'));
    // Разные категории остаются разными.
    expect(recipeCategoryKey('СУПЫ')).not.toBe(recipeCategoryKey('КАШИ'));
  });

  it('k1734: ключ — то же определение, что btrim() в PostgreSQL: таб и NBSP не срезаются', () => {
    // trim() срезал бы шире, чем btrim() в БД (таб, НБСП) — клиент склеил бы категории,
    // которые бэкенд считает разными. Одно определение на три слоя — не более.
    expect(recipeCategoryKey('\tВЫПЕЧКА')).not.toBe(recipeCategoryKey('ВЫПЕЧКА'));
    expect(recipeCategoryKey('\u00A0ВЫПЕЧКА')).not.toBe(recipeCategoryKey('ВЫПЕЧКА'));
    expect(recipeCategoryKey('  ВЫПЕЧКА  ')).toBe(recipeCategoryKey('выпечка'));
    // Регистр юникода сворачивается одинаково на любой локали (Java — Locale.ROOT).
    expect(recipeCategoryKey('ВЫПЕЧКА')).toBe('выпечка');
  });
});