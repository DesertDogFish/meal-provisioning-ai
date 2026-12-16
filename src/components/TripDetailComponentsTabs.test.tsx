/// <reference types="vitest/globals" />
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import type { MealType } from '../types';

import TripMealCard from './TripMealCard';

/** Navigation-п.5: название блюда в карточке приёма — ссылка на просмотр рецепта */
describe('TripMealCard — ссылка на рецепт (navigation-п.5)', () => {
  const meal = {
    mealType: 'LUNCH' as MealType, recipeName: 'Уха', servings: 2, recipeId: 'r9',
    ingredients: [],
  };

  it('клик по строке .meal → onOpenComposition(tripMeal.id)', () => {
    const onOpenComposition = vi.fn();
    render(
      <TripMealCard meal={meal}
        tripMeal={{ id: 'm9', tripDayId: 'd1', mealType: 'LUNCH', recipeId: 'r9', sortOrder: 1 }}
        onOpenComposition={onOpenComposition} onDelete={vi.fn()} />
    );
    fireEvent.click(screen.getByText('Уха'));
    expect(onOpenComposition).toHaveBeenCalledWith('m9');
  });

  it('без tripMeal — обычный текст без действий', () => {
    render(
      <TripMealCard meal={meal} tripMeal={null}
        onOpenComposition={vi.fn()} onDelete={vi.fn()} />
    );
    expect(screen.getByText('Уха')).toBeTruthy();
  });
});
