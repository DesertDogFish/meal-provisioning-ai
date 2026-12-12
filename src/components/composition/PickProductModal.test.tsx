/// <reference types="vitest/globals" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import PickProductModal from './PickProductModal';

const OPTIONS = [{ id: '1', name: 'Рис' }, { id: '2', name: 'Гречка' }];

describe('PickProductModal — #ov-pick (k1676 п.7)', () => {
  it('показывает заменяемое количество и НЕ показывает поле коэффициента', () => {
    render(<PickProductModal rowName="Крупа" replaceAmount="60 г" options={OPTIONS}
      target="" onTarget={vi.fn()} onCommit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/заменить 60 г/)).toBeTruthy();
    expect(screen.queryByLabelText('Количество замены')).toBeNull();
  });

  it('выбор продукта и «Заменить» вызывают колбэки', () => {
    const onTarget = vi.fn();
    const onCommit = vi.fn();
    render(<PickProductModal rowName="Крупа" options={OPTIONS} target="1"
      onTarget={onTarget} onCommit={onCommit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Рис'));
    expect(onTarget).toHaveBeenCalledWith('1');
    fireEvent.click(screen.getByLabelText('Заменить'));
    expect(onCommit).toHaveBeenCalled();
  });
});
