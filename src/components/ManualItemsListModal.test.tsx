/// <reference types="vitest/globals" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import type { TripManualItem } from '../api/tripManualItems';

import ManualItemsListModal from './ManualItemsListModal';

const ITEM: TripManualItem = {
  id: 'mi1', tripId: 't1', dayId: null, ingredientId: '11',
  ingredientName: 'Соль', unit: 'KG', amount: 0.4,
};

describe('ManualItemsListModal (k2934): «Добавленные позиции»', () => {
  it('строка показывает категорию, количество и бейдж «в закупке»', () => {
    render(
      <ManualItemsListModal items={[ITEM]} products={[{ id: '11', name: 'Соль', unit: 'KG', category: 'Специи' }]}
        onClose={vi.fn()} onAddProduct={vi.fn()} onDelete={vi.fn(async () => {})} />,
    );
    expect(screen.getByText('Соль')).toBeTruthy();
    expect(screen.getByText(/Специи · /)).toBeTruthy();
    expect(screen.getByText('в закупке')).toBeTruthy();
  });

  it('корзина делегирует удаление владельцу данных', async () => {
    const onDelete = vi.fn(async () => {});
    render(
      <ManualItemsListModal items={[ITEM]} onClose={vi.fn()} onAddProduct={vi.fn()} onDelete={onDelete} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Удалить позицию Соль' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('mi1', 'Соль'));
  });

  it('пустой список: «Пока ничего не добавляли»', () => {
    render(<ManualItemsListModal items={[]} onClose={vi.fn()} onAddProduct={vi.fn()} onDelete={vi.fn(async () => {})} />);
    expect(screen.getByText('Пока ничего не добавляли')).toBeTruthy();
  });
});
