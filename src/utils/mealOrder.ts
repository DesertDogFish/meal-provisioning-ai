import type { Trip, TripMeal } from '../types/tripDetail';

/**
 * Порядок приёмов на всех экранах: завтрак → перекус → обед → ужин.
 * Сортировка одна на весь фронт (страница похода, меню, отчёт, печать):
 * раньше порядок брался «как отдал сервер», и перекус уезжал в конец.
 */
export const MEAL_ORDER: Record<string, number> = {
  BREAKFAST: 0,
  SNACK: 1,
  LUNCH: 2,
  DINNER: 3,
};

/** Стабильная сортировка приёмов по типу (неизвестные типы — в конец). */
export const sortMeals = <T extends Pick<TripMeal, 'mealType'>>(meals: T[]): T[] =>
  [...meals].sort((a, b) => (MEAL_ORDER[a.mealType] ?? 9) - (MEAL_ORDER[b.mealType] ?? 9));

/** Тот же порядок для всех дней похода — до рендера. */
export const sortTripMeals = (trip: Trip): Trip =>
  trip.days
    ? {
        ...trip,
        days: trip.days.map((day) => ({
          ...day,
          meals: day.meals ? sortMeals(day.meals) : day.meals,
        })),
      }
    : trip;
