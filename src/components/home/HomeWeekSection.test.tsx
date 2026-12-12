import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomeWeekSection from './HomeWeekSection';

const RECIPES = [
  { id: 'r1', name: 'Овсянка', mealType: 'BREAKFAST' as const, ingredients: [{ name: 'Овсянка', amount: 100, unit: 'г' }] },
];

describe('HomeWeekSection', () => {
  it('kind=HOME показывает домашнюю панель', () => {
    render(<HomeWeekSection trip={{ kind: 'HOME' }} recipes={RECIPES} start="2026-12-14" />);
    expect(screen.getByTestId('home-week-panel')).toBeTruthy();
  });

  it('обычный поход (HIKE) панель не показывает', () => {
    render(<HomeWeekSection trip={{ kind: 'HIKE' }} recipes={RECIPES} />);
    expect(screen.queryByTestId('home-week-panel')).toBeNull();
  });

  it('нет kind (старый ответ API) - как обычный поход', () => {
    render(<HomeWeekSection trip={{}} recipes={RECIPES} />);
    expect(screen.queryByTestId('home-week-panel')).toBeNull();
  });
});
