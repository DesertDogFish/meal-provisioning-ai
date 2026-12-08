/**
 * Типы состава приёма (mock): формы запроса/ответа — паритет с бэкендом
 * (MealCompositionDtos.java). Вынесено из `mockComposition.ts` (k757), публичный
 * API модуля сохранён реэкспортом.
 */
import type { MealType, Recipe, Trip, TripDay, TripMeal, UnitOfMeasure } from '../types';

/**
 * Типы состава приёма (§3/§4 спеки). Формы запроса/ответа — паритет с бэкендом
 * (MealCompositionDtos.java); на входе мок принимает тело погруженным, поэтому
 * поля запроса необязательны — обработчик сам валидирует и отвечает 400.
 */
export type CompositionDay = TripDay;
export type CompositionMeal = TripMeal;
/** Рецепт, по которому считается состав (базовый каталог либо trip-scoped копия). */
export type CompositionRecipe = Recipe;
export type CompositionTrip = Pick<Trip, 'id' | 'defaultPeople'>;

/** Состояние строки состава (§3): RECIPE | SCALED | EXTRA | EXCLUDED. */
export type CompositionItemState = 'RECIPE' | 'SCALED' | 'EXTRA' | 'EXCLUDED';

/** Строка PUT-тела composition (§4.2): полный желаемый диф-состав. */
export interface CompositionPutItem {
  ingredientId?: string;
  state?: CompositionItemState | string;
  amount?: number | null;
  ratio?: number | null;
}

/** Замена в PUT-теле composition (§4.2). */
export interface CompositionPutSubstitution {
  fromIngredientId?: string | null;
  toIngredientId?: string | null;
  ratio?: number | null;
}

/** Тело PUT composition: атомарный batch-коммит желаемого состояния. */
export interface CompositionPutRequest {
  items?: CompositionPutItem[];
  substitutions?: CompositionPutSubstitution[];
}

/** Строка ответа composition (CompositionItem бэкенда). */
export interface CompositionItemDto {
  ingredientId: string;
  name: string;
  unit: UnitOfMeasure;
  packSize: number | null;
  pieceWeightG: number | null;
  kcalPer100g: number | null;
  baseAmountPerServing: number | null;
  derivedAmount: number | null;
  effectiveAmount: number | null;
  state: CompositionItemState;
  ratio: number | null;
  substitutedFrom: string | null;
  kcalTotal: number;
}

/** Замена в ответе composition (CompositionSubstitution бэкенда). */
export interface CompositionSubstitutionDto {
  id: string;
  fromIngredientId: string;
  fromName: string;
  toIngredientId: string;
  toName: string;
  ratio: number;
}

/** Ответ GET/PUT /trips/:t/meals/:m/composition (тот же порядок, что §3 на Java). */
export interface CompositionResponse {
  mealId: string;
  dayDate: string;
  mealType: MealType;
  people: number;
  baseServings: number;
  recipeId: string;
  catalogRecipeId: string;
  recipeName: string;
  items: CompositionItemDto[];
  substitutions: CompositionSubstitutionDto[];
  totals: { kcal: number; weightGrams: number; plannedCost: number };
}

/**
 * Часть поверхности mock-сервера (`mockServer`), которая нужна составу приёма.
 * `handleMealCompositionImpl` принимает `CompositionMealServer` (параметр
 * контравариантен) — поэтому фасад с более широкой поверхностью подходит.
 */
export interface CompositionServer {
  applyCompositionPut(tripId: string, day: CompositionDay | null, meal: CompositionMeal, recipe: CompositionRecipe, body?: unknown): void;
  buildCompositionResponse(trip: CompositionTrip, day: CompositionDay | null, meal: CompositionMeal, recipe: CompositionRecipe): CompositionResponse;
}

export type CompositionMealServer = Pick<CompositionServer, 'applyCompositionPut'>;
