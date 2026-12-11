/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { recipeMatchesCategory } from '../utils/recipeCategories';

import { getRecipeCategories, recipeCategoryKey } from './recipeCategories';
import { mockServer } from './mockServer';
import { api } from './client';

// k1734: клиент мокается, чтобы дотянуться до `getRecipeCategories` — реального пути селекта
// категорий. Тесты ниже проверяют саму функцию, а не только `recipeCategoryKey`: дофиксовый
// trim() внутри неё (таб/NBSP схлопываются с «ВЫПЕЧКА») должен ронять этот файл.
vi.mock('./client', () => ({
  api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), del: vi.fn() },
}));

describe('k837 — категории блюд', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
  });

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
      // k1734: ожидание считается тем же ключом, что и мок (recipeCategoryKey), а не trim().
      const expected = recipes.filter(
        r => r.tripId == null && recipeCategoryKey(String(r.category ?? '')) === recipeCategoryKey(cat.name),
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

  it('k1734: getRecipeCategories — реальный путь: таб и NBSP не схлопываются с «ВЫПЕЧКА»', async () => {
    // Ловушка на дофиксовый trim() В САМОЙ ФУНКЦИИ: с ним к ключу уходят «выпечка», «выпечка»,
    // «выпечка» — одна строка вместо трёх, и тест краснеет. Пустая (только пробелы) — отбрасывается.
    vi.mocked(api.get).mockResolvedValue([
      { id: 1, name: '\tВЫПЕЧКА' },
      { id: 2, name: 'ВЫПЕЧКА' },
      { id: 3, name: '\u00A0ВЫПЕЧКА' },
      { id: 4, name: '  выпечка  ' },
      { id: 5, name: '   ' },
    ]);
    const cats = await getRecipeCategories();
    // таб, NBSP и одна «ВЫПЕЧКА» (id 2 или 4 — они один ключ); дубли по регистру/краевым пробелам схлопнуты.
    expect(cats.map(c => c.id).sort()).toEqual([1, 2, 3]);
    expect(cats.every(c => c.name.trim() !== '')).toBe(true);
    // k1734: подпись селекта — без краевых обычных пробелов, таб/NBSP — часть имени, остаются.
    expect(cats.find(c => c.id === 1)?.name).toBe('\tВЫПЕЧКА');
    expect(cats.find(c => c.id === 3)?.name).toBe('\u00A0ВЫПЕЧКА');
  });

  it('k1734: getRecipeCategories — краевые U+0020 в подписи срезаны, ключ от сырого имени', async () => {
    vi.mocked(api.get).mockResolvedValue([
      { id: 7, name: '  СУПЫ  ' },
      { id: 8, name: 'супы' },
      { id: 9, name: 'КАШИ' },
    ]);
    const cats = await getRecipeCategories();
    expect(cats).toHaveLength(2);
    expect(cats.find(c => c.id === 7)?.name).toBe('СУПЫ');
    expect(cats.some(c => c.name !== c.name.replace(/^ +| +$/g, ''))).toBe(false);
  });
});
