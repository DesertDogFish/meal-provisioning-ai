import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import RecipesWebView from './RecipesWebView';

const recipes = [
  { id: 'r1', name: 'Гречка с тушёнкой', category: 'ВТОРОЕ', cookMinutes: 25, ingredients: [{ ingredientId: 'i1', amount: 1 }] },
  { id: 'r2', name: 'Чай', category: 'НАПИТКИ', cookMinutes: 0, ingredients: [] },
] as never;

const props = {
  recipes,
  categories: [{ id: '1', name: 'ВТОРОЕ' }, { id: '2', name: 'НАПИТКИ' }],
  query: '',
  category: '',
  onQuery: vi.fn(),
  onCategory: vi.fn(),
  onReset: vi.fn(),
  onOpen: vi.fn(),
  onCreate: vi.fn(),
};

describe('RecipesWebView — разметка по recipes-web.html', () => {
  it('шапка, тулбар, подпись каталога и строки', () => {
    render(<RecipesWebView {...props} />);
    expect(screen.getByRole('heading', { name: 'Блюда' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Новое блюдо' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Категория: все/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Сбросить' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Найти блюдо по названию…')).toBeTruthy();
    expect(screen.getByText('Каталог блюд')).toBeTruthy();
    // dd-btn + Сбросить + Новое блюдо + 2 строки-кнопки (пункты закрытого меню не в a11y-дереве)
    expect(screen.getAllByRole('button')).toHaveLength(5);
  });

  it('клик по строке и создание отдают id/вызов', () => {
    render(<RecipesWebView {...props} />);
    fireEvent.click(screen.getByText('Гречка с тушёнкой'));
    expect(props.onOpen).toHaveBeenCalledWith('r1');
    fireEvent.click(screen.getByRole('button', { name: 'Новое блюдо' }));
    expect(props.onCreate).toHaveBeenCalled();
  });

  it('пустой результат — состояние из макета', () => {
    render(<RecipesWebView {...props} recipes={[]} />);
    expect(screen.getByText('Ничего не найдено. Создайте блюдо кнопкой справа сверху.')).toBeTruthy();
  });
});
