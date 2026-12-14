/**
 * Контракты mock-роутов походов (k2847, R8: вынесено из mockTripsPart1.ts).
 *
 * Возвращаемое значение `handleTripsPart1` — объединение по всем веткам роутера:
 * список/цены/состав/дни/приёмы/правки. Держим отдельно от обработчика, чтобы
 * длинный union не хоронил логику и файл не перерастал лимит строк.
 */
import type { Trip, TripDay, TripMeal } from '../types';

import type { MockManualItem } from './mockState';
import type { RecipeResponse } from './mockCatalog';
import type { CompositionResponse, CompositionSubstitutionDto } from './mockComposition';
import type { TripPriceRow, TripWithProgress } from './mockTripProgress';

export type TripsPart1Result =
  | TripWithProgress[]
  | TripPriceRow[]
  | CompositionResponse
  | RecipeResponse
  | RecipeResponse[]
  | TripDay
  | TripDay['meals']
  | TripMeal
  | Trip
  | MockManualItem[]
  | MockManualItem
  | Array<{ ingredientId: string; amount: number }>
  | { ingredientId: string; amount: number }
  | CompositionSubstitutionDto
  | { tripId: string; mealCount: number; kcalTotal: number; weightGrams: number; plannedCost: number }
  | null
  | undefined;
