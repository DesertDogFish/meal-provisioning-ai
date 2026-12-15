/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { addManualItem } from '../api/tripManualItems';

import ManualItemsModal, { type ManualProductOption } from './ManualItemsModal';
import { ToastProvider } from './ToastProvider';

vi.mock('../api/tripManualItems', () => ({
  addManualItem: vi.fn(),
  deleteManualItem: vi.fn(),
}));

const addMock = addManualItem as unknown as { mockResolvedValue: (v: unknown) => void; mock: { calls: unknown[][] } };

const PRODUCTS: ManualProductOption[] = [
  { id: '11', name: 'Соль', unit: 'KG', category: 'Специи', latestPrice: 180 },
  { id: '12', name: 'Сахар', unit: 'KG', category: 'Сыпучее' },
];

function renderModal() {
  return render(
    <ToastProvider>
      <ManualItemsModal tripId="t1" dayId="d1" dayLabel="День 1" items={[]} products={PRODUCTS}
        onClose={vi.fn()} onChanged={vi.fn()} />
    </ToastProvider>,
  );
}

describe('ManualItemsModal (k2934): поля по макету #ov-prod', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addMock.mockResolvedValue({ id: 'mi1' });
  });

  it('заметка уходит в API вместе с продуктом и количеством', async () => {
    renderModal();
    fireEvent.click(await screen.findByRole('option', { name: /Соль/ }));
    fireEvent.change(screen.getByLabelText('Заметка'), { target: { value: 'взять в магазине' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(addManualItem).toHaveBeenCalled());
    expect(addMock.mock.calls[0]).toEqual(['t1', {
      dayId: 'd1', ingredientId: '11', amount: 1, note: 'взять в магазине',
    }]);
  });

  it('пустая заметка не отправляется как поле note', async () => {
    renderModal();
    fireEvent.click(await screen.findByRole('option', { name: /Сахар/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(addManualItem).toHaveBeenCalled());
    expect(addMock.mock.calls[0]).toEqual(['t1', { dayId: 'd1', ingredientId: '12', amount: 1, note: undefined }]);
  });

  it('в подписи строки продукта есть категория, единица и цена', async () => {
    renderModal();
    const row = await screen.findByRole('option', { name: /Соль/ });
    expect(row.textContent).toContain('Специи');
    expect(row.textContent).toContain('кг');
    expect(row.textContent).toContain('180');
    expect(row.textContent).toContain('₽');
  });

  it('переключатель «На весь поход» отправляет dayId null', async () => {
    renderModal();
    fireEvent.click(await screen.findByRole('option', { name: /Соль/ }));
    fireEvent.click(screen.getByRole('button', { name: 'На весь поход' }));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(addManualItem).toHaveBeenCalled());
    expect(addMock.mock.calls[0]).toEqual(['t1', { dayId: null, ingredientId: '11', amount: 1, note: undefined }]);
  });

  it('количество меньше 0.01 блокирует «Добавить»', async () => {
    renderModal();
    fireEvent.click(await screen.findByRole('option', { name: /Соль/ }));
    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '0' } });
    expect((screen.getByRole('button', { name: 'Добавить' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('при запросе ≥2 символов без совпадений предлагает создать продукт', async () => {
    renderModal();
    await screen.findByRole('option', { name: /Соль/ });
    fireEvent.change(screen.getByLabelText('Найти продукт'), { target: { value: 'Мёд' } });
    expect(await screen.findByText(/нет в справочнике/)).toBeTruthy();
  });

  it('кнопки «Только любимые» нет: избранного продуктов не существует', async () => {
    renderModal();
    await screen.findByRole('option', { name: /Соль/ });
    expect(screen.queryByLabelText('Только любимые')).toBeNull();
    expect(document.getElementById('p-fav')).toBeNull();
  });
});
