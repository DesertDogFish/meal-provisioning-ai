import { describe, it, expect, beforeEach } from 'vitest';

import { mockServer } from './mockServer';

/**
 * Задача recipe-instructions-ui (tasks/recipe-instructions-ui.md), подзадача 5.
 *
 * Mock-паритет для текста рецепта (V41). Без него UI в демо-режиме не покажет
 * рецепт вообще, а e2e на моке не смогут проверить экран «Готовим».
 *
 * Проверяем то, что реально ломается: многострочный текст переживает
 * create → чтение → update, а null допустим и означает «рецепт не заполнен».
 */
describe('mock: текст рецепта (V41, recipe-instructions-ui)', () => {
  const mult = '1. Промыть.\n2. Залить.\n3. Варить 20 минут.\n\nПодавать горячим.';
  let productId: string;

  beforeEach(() => {
    // /admin/products отдаёт ПОСТРАНИЧНЫЙ ответ ({content,...}), а не массив —
    // как и на бэкенде (см. contractExtension.test.ts).
    const page = mockServer.handleRequest<{ content: Array<{ id: string }> }>(
      'GET', '/admin/products', null);
    expect(page.content.length).toBeGreaterThan(0);
    productId = String(page.content[0].id);
  });

  function create(instructions: string | null, description: string | null) {
    return mockServer.handleRequest<{ id: string; instructions?: string | null; description?: string | null }>(
      'POST', '/admin/recipes',
      {
        name: 'Тест рецепта',
        mealType: 'LUNCH',
        baseServings: 2,
        description,
        instructions,
        ingredients: [{ ingredientId: productId, amount: 0.2 }],
      },
    );
  }

  it('создание сохраняет многострочный текст и описание', () => {
    const rec = create(mult, 'Простое блюдо');
    expect(rec.instructions).toBe(mult);
    expect(rec.description).toBe('Простое блюдо');
    // переводы строк не схлопнулись
    expect((rec.instructions as string).split('\n').length).toBeGreaterThan(1);
  });

  it('текст отдаётся в GET /recipes как есть', () => {
    const rec = create(mult, null);
    const all = mockServer.handleRequest<Array<{ id: string; instructions?: string | null }>>('GET', '/recipes');
    const found = all.find(r => String(r.id) === String(rec.id));
    expect(found?.instructions).toBe(mult);
  });

  it('PUT /admin/recipes меняет текст', () => {
    const rec = create(mult, null);
    const updated = mockServer.handleRequest<{ instructions?: string | null }>(
      'PUT', `/admin/recipes/${rec.id}`,
      {
        name: 'Тест рецепта',
        mealType: 'LUNCH',
        baseServings: 2,
        instructions: 'Новая версия рецепта\n1. Быстро.',
        ingredients: [{ ingredientId: productId, amount: 0.2 }],
      },
    );
    expect(updated.instructions).toBe('Новая версия рецепта\n1. Быстро.');
  });

  it('null допустим — «рецепт не заполнен»', () => {
    const rec = create(null, null);
    expect(rec.instructions ?? null).toBeNull();
    expect(rec.description ?? null).toBeNull();
  });

  it('правка без поля instructions не стирает уже сохранённый текст', () => {
    const rec = create(mult, null);
    // PUT без instructions (старый клиент / частичная правка) — текст должен остаться
    const updated = mockServer.handleRequest<{ instructions?: string | null }>(
      'PUT', `/admin/recipes/${rec.id}`,
      {
        name: 'Тест рецепта',
        mealType: 'LUNCH',
        baseServings: 3,
        ingredients: [{ ingredientId: productId, amount: 0.3 }],
      },
    );
    expect(updated.instructions).toBe(mult);
  });
});
