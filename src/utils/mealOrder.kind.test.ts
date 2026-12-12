import { describe, expect, it } from 'vitest';

import type { Trip } from '../types/tripDetail';

import { sortTripMeals } from './mealOrder';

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
