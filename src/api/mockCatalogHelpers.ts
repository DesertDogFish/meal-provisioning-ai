/**
 * Хелперы каталога: форма отказов mock-сервера, глобальность сущностей,
 * занятость продукта и действующая цена. Вынесено из `mockCatalog.ts` (k757).
 */
import type { Ingredient, Recipe } from '../types';

import { recipes, trips, prices } from './mockState';
import type { CurrentPrice, MockError, UsedInResource } from './mockCatalogTypes';
import { ApiClientError } from './problemDetailParser';

/**
 * Отказ mock-сервера как настоящий Error (k2040, совет #26): раньше бросался
 * «bang-object» `{status, detail}`, и detail терялся у всех, кто проверяет
 * `instanceof Error` или берёт `err.message`. Канон — `ApiClientError.error` (как
 * в real-режиме); корневые поля оставлены алиасами для старых потребителей
 * (conflictSignal понимает оба контракта).
 */
export function mockError(body: MockError): ApiClientError & MockError {
  const err = new ApiClientError(body) as unknown as ApiClientError & MockError;
  Object.assign(err, body);
  // message остаётся контрактом мока (часто машиночитаемый код), detail - в .error и в корне.
  err.message = body.message ?? body.detail ?? body.title;
  return err;
}

/** Продукт глазами каталога: trip-scoped копия (V20) видна по `tripId`. */
type CatalogProduct = Ingredient & { tripId?: string | null };

export const isGlobalProduct = (p: Ingredient): boolean => !((p as CatalogProduct).tripId);

/** Рецепт глазами каталога: trip-scoped копия (V20) видна по `tripId`. */
export const isGlobalRecipe = (r: Recipe): boolean => !((r as Recipe & { tripId?: string | null }).tripId);

export function findUsedIn(productId: string): UsedInResource[] {
  const usedIn: { resourceType: string; resourceId: string; resourceName: string }[] = [];
  for (const r of recipes) {
    if (r.ingredients.some(i => i.ingredientId === productId)) {
      usedIn.push({ resourceType: 'RECIPE', resourceId: r.id, resourceName: r.name });
    }
  }
  for (const t of trips) {
    const inTrip = (t.days || []).some(d =>
      (d.meals || []).some(m => {
        const rec = recipes.find(rr => rr.id === m.recipeId);
        return rec?.ingredients.some(i => i.ingredientId === productId);
      })
    );
    if (inTrip) usedIn.push({ resourceType: 'TRIP', resourceId: t.id, resourceName: t.name });
  }
  return usedIn;
}

  /**
   * Действующая цена продукта в форме ProductResponse.currentPrice.
   * Источник — ROSSTAT у привязанных к ЕМИСС (цену применила синхронизация),
   * MANUAL у остальных (цену ведёт человек).
   */

export function currentPriceOfImpl(p: Ingredient): CurrentPrice | undefined {
  const own = prices
    .filter(pr => pr.ingredientId === p.id)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
  if (!own) return undefined;
  return {
    value: own.pricePerUnit,
    currency: own.currency,
    effectiveFrom: own.effectiveFrom,
    source: p.emisCode ? 'ROSSTAT' : 'MANUAL',
  };
}
