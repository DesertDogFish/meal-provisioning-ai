/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Recipe } from '../../types';

import RecipeCookMobile, { type CookStep } from './RecipeCookMobile';

const recipe = { id: 'r1', name: 'Каша', ingredients: [] } as unknown as Recipe;
const steps: CookStep[] = [
  { text: 'Вскипятить воду', numbered: true },
  { text: 'Залить крупу', numbered: true },
];

function renderCook(over: Partial<Parameters<typeof RecipeCookMobile>[0]> = {}) {
  return render(
    <RecipeCookMobile recipe={recipe} steps={[]} people={2} scale={1} fontScale={1}
                      onServings={vi.fn()} onBack={vi.fn()} {...over} />,
  );
}

afterEach(cleanup);

describe('RecipeCookMobile: пустая готовка с действием (k1699 п.4)', () => {
  it('без шагов - подсказка и «К списку блюд», кнопка ведёт назад', () => {
    const onBack = vi.fn();
    renderCook({ onBack });
    expect(screen.getByText(/Рецепт не заполнен/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'К списку блюд' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('с шагами - список шагов, пустого состояния нет; отметка двигает прогресс', () => {
    renderCook({ steps });
    expect(screen.getByTestId('cook-steps')).toBeTruthy();
    expect(screen.queryByText(/Рецепт не заполнен/)).toBeNull();
    fireEvent.click(screen.getByLabelText('Готово: шаг 1'));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
  });
});
