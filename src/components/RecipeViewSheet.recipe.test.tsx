/// <reference types="vitest/globals" />
/**
 * Задача recipe-instructions-ui (tasks/recipe-instructions-ui.md), подзадача 7.
 *
 * Лист блюда: блок «Рецепт» — описание + текст, с сохранением переводов строк.
 * Если текста нет — честная заглушка «Рецепт не заполнен», а НЕ пустой блок
 * (на этом настаивал владелец: «открывается чуток отдельно» не должен
 * превращаться в пустое место).
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';

import { RecipeViewSheet } from './RecipeViewSheet';

const MULTILINE = '1. Промыть крупу.\n2. Залить водой.\n3. Варить 20 минут.';

const baseRecipe = {
  id: 'r1',
  name: 'Гречка',
  mealType: 'LUNCH' as const,
  baseServings: 2,
  ingredients: [],
};

function renderSheet(overrides: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
  return render(
    <RecipeViewSheet
      recipe={{ ...baseRecipe, ...overrides } as never}
      servings={2}
      ingredients={[{ name: 'Гречка', amount: 0.2, unit: 'KG' }]}
      catalogRecipeId={null}
      onClose={() => {}}
      {...props}
    />,
  );
}

afterEach(() => cleanup());

describe('RecipeViewSheet — блок «Рецепт» (V41)', () => {
  it('показывает текст с сохранением переводов строк', () => {
    renderSheet({ instructions: MULTILINE });
    const text = screen.getByTestId('recipe-sheet-instructions-text');
    expect(text.textContent).toBe(MULTILINE);
    // переводы строк не схлопнуты — иначе рецепт превращается в кашу
    expect(text.textContent!.split('\n').length).toBe(3);
    // и отрисованы как pre-wrap
    expect(text.style.whiteSpace).toBe('pre-wrap');
  });

  it('показывает описание, если оно есть', () => {
    renderSheet({ instructions: MULTILINE, description: 'Простая и быстрая' });
    expect(screen.getByTestId('recipe-sheet-description').textContent).toContain('Простая и быстрая');
  });

  it('без текста — заглушка «Рецепт не заполнен», а не пустой блок', () => {
    renderSheet({ instructions: null });
    expect(screen.getByTestId('recipe-sheet-no-instructions').textContent).toMatch(/не заполнен/i);
    expect(screen.queryByTestId('recipe-sheet-instructions-text')).toBeNull();
  });

  it('пробельный текст считается «не заполнен»', () => {
    renderSheet({ instructions: '   \n\n  ' });
    expect(screen.getByTestId('recipe-sheet-no-instructions')).toBeTruthy();
  });

  it('длинный текст сворачивается и раскрывается по кнопке', () => {
    const long = Array.from({ length: 40 }, (_, i) => `${i + 1}. Действие номер ${i + 1}, с подробностями.`).join('\n');
    renderSheet({ instructions: long });
    const expand = screen.getByTestId('recipe-sheet-expand');
    expect(expand).toBeTruthy();
    // до раскрытия текст обрезан
    expect(screen.getByTestId('recipe-sheet-instructions-text').textContent!.length).toBeLessThan(long.length);
    fireEvent.click(expand);
    // после — целиком
    expect(screen.getByTestId('recipe-sheet-instructions-text').textContent).toBe(long);
    expect(screen.queryByTestId('recipe-sheet-expand')).toBeNull();
  });

  it('короткий текст не сворачивается', () => {
    renderSheet({ instructions: 'Пожарить.' });
    expect(screen.queryByTestId('recipe-sheet-expand')).toBeNull();
  });

  it('кнопка «Открыть рецепт полностью» есть при тексте и onOpenCook', () => {
    const onOpenCook = vi.fn();
    renderSheet({ instructions: MULTILINE }, { onOpenCook });
    fireEvent.click(screen.getByTestId('recipe-sheet-cook-link'));
    expect(onOpenCook).toHaveBeenCalled();
  });

  it('без onOpenCook кнопки «Готовим» нет (лист работает и вне роутера)', () => {
    renderSheet({ instructions: MULTILINE });
    expect(screen.queryByTestId('recipe-sheet-cook-link')).toBeNull();
  });

  it('без текста кнопка «Готовим» не показывается — вести некуда', () => {
    renderSheet({ instructions: null }, { onOpenCook: () => {} });
    expect(screen.queryByTestId('recipe-sheet-cook-link')).toBeNull();
  });
});
