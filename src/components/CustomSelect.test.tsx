/// <reference types="vitest/globals" />
/**
 * k1614: выпадающий список CustomSelect — портал и слой.
 *
 * Регресс: список рендерился с `z-index: 110`, а модалка — 120, и по опциям
 * нельзя было кликнуть мышью (список уходил под модалку). Тест держит и слой,
 * и сам клик по опции.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import CustomSelect from './CustomSelect';

const options = [
  { value: '1', label: 'Крупы' },
  { value: '2', label: 'Мясо' },
];

function renderSelect(onChange = vi.fn()) {
  return render(
    <CustomSelect value="" onChange={onChange} options={options} ariaLabel="Категория" />,
  );
}

describe('CustomSelect — слой списка', () => {
  beforeEach(() => cleanup());

  it('список в портале body и выше модалки (120) и шита (130)', () => {
    renderSelect();
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    const list = screen.getByRole('listbox', { name: 'Категория' });
    // портал: список не внутри контейнера компонента
    expect(list.parentElement).toBe(document.body);
    expect(list.style.zIndex).toBe('140');
  });

  it('клик по опции выбирает значение и закрывает список', () => {
    const onChange = vi.fn();
    renderSelect(onChange);
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Мясо' }));
    expect(onChange).toHaveBeenCalledWith('2');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
