/// <reference types="vitest/globals" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import AddProductModal from './AddProductModal';

const OPTIONS = [
  { id: '1', name: 'Гречка', hint: 'крупы' },
  { id: '2', name: 'Масло подсолнечное', hint: 'жиры' },
];

function setup() {
  const props = {
    mealLabel: '10 декабря · Обед',
    options: OPTIONS,
    value: '1',
    unit: 'KG',
    amount: null as number | null,
    onSelect: vi.fn(),
    onAmount: vi.fn(),
    onAdd: vi.fn(),
    onClose: vi.fn(),
  };
  render(<AddProductModal {...props} />);
  return props;
}

describe('AddProductModal — #ov-prod (k1676 подзадача 5)', () => {
  it('контекст дня в подзаголовке, поиск фильтрует список', () => {
    setup();
    expect(screen.getByText('10 декабря · Обед')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Найти продукт'), { target: { value: 'масл' } });
    expect(screen.queryByText('Гречка')).toBeNull();
    expect(screen.getByText('Масло подсолнечное')).toBeTruthy();
  });

  it('150 г → 0,15 кг: AmountInput отдаёт базовые единицы с UnitChip', () => {
    const p = setup();
    const input = screen.getByLabelText('Количество добавляемого продукта');
    fireEvent.change(input, { target: { value: '150' } });
    expect(p.onAmount).toHaveBeenLastCalledWith(0.15);
    // единица переключается чипом: г → кг
    expect(screen.getByLabelText(/Единица количества/)).toBeTruthy();
  });
});
