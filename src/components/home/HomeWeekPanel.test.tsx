import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomeWeekPanel from './HomeWeekPanel';

const RECIPES = [
  { id: 'r1', name: 'Овсянка', mealType: 'BREAKFAST' as const, ingredients: [{ name: 'Овсянка', amount: 100, unit: 'г' }] },
  { id: 'r2', name: 'Борщ', mealType: 'LUNCH' as const, ingredients: [{ name: 'Картофель', amount: 0.5, unit: 'кг' }] },
];

describe('HomeWeekPanel', () => {
  it('по умолчанию показывает меню на неделю (7 дней × 4 приёма)', () => {
    render(<HomeWeekPanel recipes={RECIPES} start="2026-12-14" />);
    expect(screen.getByTestId('home-week-menu')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(28);
  });

  it('переключается на список закупки и агрегирует ингредиенты блюд', () => {
    render(<HomeWeekPanel recipes={RECIPES} start="2026-12-14" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Список закупки' }));
    const shop = screen.getByTestId('home-week-shopping');
    expect(shop.textContent).toMatch(/Овсянка/);
    expect(shop.textContent).toMatch(/Картофель/);
    expect(shop.textContent).toMatch(/кг/);
  });

  it('пустой каталог - честное пустое состояние, без падения', () => {
    render(<HomeWeekPanel recipes={[]} />);
    expect(screen.getByTestId('home-week-empty')).toBeTruthy();
  });
});
