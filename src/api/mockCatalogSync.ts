import { mockIngredients } from '../data/mockIngredients';
import { mockRecipes } from '../data/mockRecipes';

/**
 * Задача offline-first-mobile, подзадачи 2 и 5: mock-паритет контракта каталога.
 *
 * Зачем: e2e и демо ходят через mockServer. Без этих роутов `syncCatalog()`
 * получал 404, каталог не скачивался, и вся офлайн-механика в тестах
 * проверяла пустоту. Паритет обязателен по правилам проекта
 * (R3: контракт эндпоинта → mock-слой).
 *
 * Контракт повторяет бэкенд:
 * - GET /catalog/version → { version, updatedAt, recipesCount, ingredientsCount }
 * - GET /catalog/changes → { since, version, full, recipes[], ingredients[] }
 *
 * Мок всегда отдаёт ПОЛНУЮ выдачу (full: true): дельта — поведение сервера,
 * проверяется бэкенд-тестами; мок нужен для демо и e2e, где объём мал.
 * Удалений в мок-данных нет, поэтому deletedAt всегда null.
 */

interface Hit<T> { hit: boolean; result?: T }

const NO_HIT = { hit: false } as const;

/** Фиксированная версия: тесты должны быть детерминированы. */
export const MOCK_CATALOG_VERSION = '2026-12-04T00:00:00.000000';

export function tryCatalogRoutes<T>(
  method: string,
  pathWithoutQuery: string,
): Hit<T> {
  if (method !== 'GET') return NO_HIT;

  if (pathWithoutQuery === '/catalog/version') {
    return {
      hit: true,
      result: {
        version: MOCK_CATALOG_VERSION,
        updatedAt: MOCK_CATALOG_VERSION,
        recipesCount: mockRecipes.length,
        ingredientsCount: mockIngredients.length,
      } as T,
    };
  }

  if (pathWithoutQuery === '/catalog/changes') {
    const recipes = mockRecipes.map((r) => ({
      id: r.id,
      name: r.name,
      mealType: r.mealType,
      category: r.category ?? null,
      baseServings: r.baseServings ?? 2,
      cookMinutes: r.cookMinutes ?? null,
      instructions: r.instructions ?? null,
      description: r.description ?? null,
      source: r.source ?? 'MANUAL',
      sourceUrl: null,
      sourceName: null,
      updatedAt: MOCK_CATALOG_VERSION,
      deletedAt: null,
      ingredients: (r.ingredients ?? []).map((i) => ({
        ingredientId: i.ingredientId,
        amount: i.amount,
      })),
    }));

    const products = mockIngredients.map((p) => ({
      id: p.id,
      name: p.name,
      nameNorm: String(p.name ?? '').toLowerCase(),
      unit: p.unit,
      category: p.category ?? null,
      kcalPer100g: p.kcalPer100g ?? null,
      pieceWeightG: p.pieceWeightG ?? null,
      packSize: p.packSize ?? null,
      roundToPacks: p.roundToPacks ?? null,
      updatedAt: MOCK_CATALOG_VERSION,
      deletedAt: null,
    }));

    return {
      hit: true,
      result: {
        since: null,
        version: MOCK_CATALOG_VERSION,
        full: true,
        recipes,
        ingredients: products,
        generatedAt: new Date().toISOString(),
      } as T,
    };
  }

  return NO_HIT;
}
