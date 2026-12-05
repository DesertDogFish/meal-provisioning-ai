import 'fake-indexeddb/auto';

import { describe, it, expect, beforeEach } from 'vitest';

import { db } from '../db/indexedDb';
import type { LocalRecipe } from '../db/schema';

import { readLocalRecipes } from './localCatalog';

/**
 * V41 (recipe-instructions-ui): офлайн-кэш обязан хранить инструкции рецепта.
 *
 * Регрессия: LocalRecipe не содержал instructions/description/cookMinutes, и
 * офлайн-карточка блюда показывала «рецепт не заполнен», хотя сервер эти поля
 * отдаёт. Здесь проверяем оба конца контракта:
 * - запись с полями → поля доезжают до Recipe без обрезки (текст > 200 символов);
 * - запись старого кэша без полей → undefined, без падения.
 */

const LONG_INSTRUCTIONS = [
  '1. Промыть крупу в холодной воде до прозрачности, откинуть на сито и дать стечь.',
  '2. Вскипятить воду в толстостенной кастрюле, посолить по вкусу.',
  '3. Засыпать крупу, довести до кипения и варить на минимальном огне под крышкой.',
  '4. Через двадцать минут снять крышку, добавить сливочное масло и перемешать.',
  '5. Дать настояться под полотенцем ещё десять минут перед подачей.',
  'Подавать горячим; при разогреве добавить пару ложек воды, чтобы каша не подсохла.',
].join('\n');

const baseRecipe = (id: string): LocalRecipe => ({
  id,
  name: `Блюдо ${id}`,
  mealType: 'DINNER',
  baseServings: 2,
  source: 'MANUAL',
  ingredients: [{ ingredientId: 'p1', amount: 0.2 }],
  createdAt: '2026-12-04T01:00:00.000Z',
  updatedAt: '2026-12-04T01:00:00.000Z',
  syncStatus: 'synced',
});

beforeEach(async () => {
  await db.recipes.clear();
  await db.products.clear();
});

describe('readLocalRecipes — инструкции рецепта из офлайн-кэша', () => {
  it('переносит instructions (> 200 символов), description и cookMinutes в Recipe', async () => {
    expect(LONG_INSTRUCTIONS.length).toBeGreaterThan(200);
    await db.recipes.put({
      ...baseRecipe('r1'),
      instructions: LONG_INSTRUCTIONS,
      description: 'Простая гарнирная каша на каждый день.',
      cookMinutes: 35,
    });

    const recipes = await readLocalRecipes();

    expect(recipes).toHaveLength(1);
    const recipe = recipes[0];
    // Текст не обрезан: в офлайне должен быть тот же рецепт, что на сервере.
    expect(recipe.instructions).toBe(LONG_INSTRUCTIONS);
    expect(recipe.instructions?.length).toBeGreaterThan(200);
    expect(recipe.description).toBe('Простая гарнирная каша на каждый день.');
    expect(recipe.cookMinutes).toBe(35);
  });

  it('запись без новых полей (старый кэш) → undefined, без падения', async () => {
    // Кладём «как было» — без instructions/description/cookMinutes вовсе.
    await db.recipes.put(baseRecipe('r2'));

    const recipes = await readLocalRecipes();

    expect(recipes).toHaveLength(1);
    const recipe = recipes[0];
    // UI по undefined показывает «рецепт не заполнен», а не выдуманные 0.
    expect(recipe.instructions ?? null).toBeNull();
    expect(recipe.description ?? null).toBeNull();
    expect(recipe.cookMinutes ?? null).toBeNull();
  });
});
