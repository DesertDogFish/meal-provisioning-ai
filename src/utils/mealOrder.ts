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

/**
 * Порядок строк меню (k3059, §7а): сначала position перетаскивания, при равных
 * позициях (и для старых строк без position) - по типу приёма. Без этого после
 * reload порядок откатывался к серверному sortOrder/вставке.
 */
export const sortMeals = <T extends Pick<TripMeal, 'mealType'> & { position?: number | null }>(meals: T[]): T[] =>
  [...meals].sort((a, b) => {
    const ap = a.position ?? Number.MAX_SAFE_INTEGER;
    const bp = b.position ?? Number.MAX_SAFE_INTEGER;
    if (ap !== bp) return ap - bp;
    return (MEAL_ORDER[a.mealType] ?? 9) - (MEAL_ORDER[b.mealType] ?? 9);
  });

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
