import { describe, expect, it } from 'vitest';

import type { Trip } from '../types/tripDetail';

import { sortMeals, sortTripMeals } from './mealOrder';

const TRIP: Trip = {
  id: 't1',
  userId: 'u1',
  name: 'Дом',
  startDate: '2026-12-12',
  endDate: '2026-12-19',
  defaultPeople: 2,
  kind: 'HOME',
  days: [],
};

describe('sortTripMeals: нормализация не теряет kind', () => {
  it('kind=HOME сохраняется после сортировки', () => {
    expect(sortTripMeals(TRIP).kind).toBe('HOME');
  });

  it('без kind остаётся без kind (читается как HIKE)', () => {
    const { kind: _kind, ...without } = TRIP;
    expect(sortTripMeals(without as Trip).kind).toBeUndefined();
  });
});

describe('sortMeals: position главнее типа приёма (k3059, §7а)', () => {
  it('порядок по position; тип решает только при равных позициях', () => {
    const meals = [
      { id: 'dinner', mealType: 'DINNER' as const, position: 0 },
      { id: 'breakfast', mealType: 'BREAKFAST' as const, position: 1 },
      { id: 'lunch', mealType: 'LUNCH' as const, position: 1 },
    ];
    expect(sortMeals(meals).map(m => m.id)).toEqual(['dinner', 'breakfast', 'lunch']);
  });

  it('без position порядок прежний - по типу приёма', () => {
    const meals = [
      { id: 'dinner', mealType: 'DINNER' as const },
      { id: 'breakfast', mealType: 'BREAKFAST' as const },
      { id: 'snack', mealType: 'SNACK' as const },
    ];
    expect(sortMeals(meals).map(m => m.id)).toEqual(['breakfast', 'snack', 'dinner']);
  });
});
