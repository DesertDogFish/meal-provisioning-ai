/**
 * Подзадача 25 аудита (2026-10-29): состав приёмов пищи — резолв похода/блюда и
 * маршрут GET/PUT composition. k757: типы, правки, коммит и сборка ответа
 * вынесены в отдельные модули; публичный API модуля сохранён реэкспортом.
 */

import type { Recipe } from '../types';

import { recipes, editRecipeKey, findOwnTrip } from './mockState';
import { mockError } from './mockCatalog';
import type { CompositionDay, CompositionMeal, CompositionResponse, CompositionServer } from './mockCompositionTypes';

  /**
   * FORM-meal-composition-spec §4.2/§4.4: GET/PUT /trips/:t/meals/:m/composition.
   * In-memory правки (substitutions-хранилище) трактуются ровно как на бэкенде
   * (MealCompositionService): SCALE = from===to, EXTRA = added (абсолют на приём,
   * хранится per-serving), EXCLUDE = removed/to=null, SUBST = from→to × ratio.
   */

export function handleMealCompositionImpl(srv: CompositionServer, method: string, tripId: string, mealId: string, body?: unknown): CompositionResponse {
  // KB-34: состав приёма — тоже только своего похода (чужой → 404)
  const trip = findOwnTrip(tripId);
  if (!trip) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
  let day: CompositionDay | null = null;
  let meal: CompositionMeal | null = null;
  for (const d of trip.days || []) {
    const m = (d.meals || []).find(x => String(x.id) === String(mealId));
    if (m) { day = d; meal = m; }
  }
  if (!meal) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Meal ${mealId} not found in trip` });
  // Паритет с бэкендом: composition резолвит блюдо и по каталожному id ('rec1'),
  // и по trip-scoped копии ('rec1::ttrip1') — POST /days/:d/meals создаёт снепшот-копию.
  const baseRecipe: Recipe | undefined =
    recipes.find(r => r.id === meal.recipeId) ??
    recipes.find(r => editRecipeKey(r.id) === editRecipeKey(meal.recipeId));
  if (!baseRecipe) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Recipe ${meal.recipeId} not found` });
  // Для расчётов берём базовый рецепт каталога: его ingredientIds совпадают с id
  // правок/ответа composition (каталожные 'ingN'), тогда как у trip-scoped копии
  // ссылки — снепшот-id ('ingN::ttrip1'), из-за чего строки терялись (undefined).
  const recipe: Recipe =
    baseRecipe.snapshotOf != null
      ? recipes.find(r => r.id === baseRecipe.snapshotOf) ?? baseRecipe
      : baseRecipe;

  if (method === 'PUT') {
    // k1702: повтор того же тела (реплей синка) не изменение — утверждения не снимаем.
    const before = compositionSignature(srv.buildCompositionResponse(trip, day, meal, recipe));
    srv.applyCompositionPut(tripId, day, meal, recipe, body);
    if (before !== compositionSignature(srv.buildCompositionResponse(trip, day, meal, recipe))) {
      // B2: изменение состава приёма снимает утверждение меню.
      trip.menuApproved = false;
      // k1681: состав приёма меняет закупку — снимаем и её утверждение
      trip.shoppingApproved = false;
    }
  }
  return srv.buildCompositionResponse(trip, day, meal, recipe);
}

/** k1702: отпечаток наблюдаемого состава (порядок строк стабилен у сборщика ответа). */
function compositionSignature(resp: CompositionResponse): string {
  return JSON.stringify({ items: resp.items, substitutions: resp.substitutions });
}

export type {
  CompositionDay,
  CompositionItemDto,
  CompositionItemState,
  CompositionMeal,
  CompositionMealServer,
  CompositionPutItem,
  CompositionPutRequest,
  CompositionPutSubstitution,
  CompositionRecipe,
  CompositionResponse,
  CompositionServer,
  CompositionSubstitutionDto,
  CompositionTrip,
} from './mockCompositionTypes';
export { classifyMealEdits, mockKcalOf, mockWeightGrams, normQty } from './mockCompositionEdits';
export { applyCompositionPutImpl } from './mockCompositionPut';
export { buildCompositionResponseImpl } from './mockCompositionResponse';
