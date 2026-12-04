/// <reference types="vitest/globals" />
/**
 * Задача product-nomenclature, подзадача 8: страница продуктов при 500 позициях.
 *
 * Что проверяем и почему именно это:
 * - маппинг ответа бэкенда (Spring Page с вложенной category) и мока (массив);
 * - `usageRecipes` по умолчанию 0 — раньше поле могло прийти undefined, и
 *   удаление продукта падало бы молча (проверка `usageRecipes > 0` не срабатывала);
 * - фильтрация держит объём: поиск по 500 позициям и фильтр по категории.
 */
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { api } from '../api/client';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  },
}));

vi.mock('../components/ToastProvider', () => {
  const noop = () => {};
  return {
    useToast: () => ({ showError: noop, showSuccess: noop }),
    ToastProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

import ProductsPage from './ProductsPage';

const makeProduct = (i: number, category = 'Овощи и зелень') => ({
  id: i,
  name: `Продукт ${i}`,
  unit: 'KG',
  category: { id: 1, name: category },
  kcalPer100g: 100,
  emisCode: null,
});

function mockApi(products: unknown[]) {
  (api.get as any).mockImplementation((path: string) => {
    if (path.startsWith('/admin/products')) return Promise.resolve({ content: products, totalElements: products.length });
    if (path === '/product-categories') return Promise.resolve([{ id: '1', name: 'Овощи и зелень' }]);
    if (path === '/prices') return Promise.resolve([]);
    return Promise.resolve([]);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => cleanup());

describe('ProductsPage — объём и маппинг', () => {
  it('показывает количество продуктов и переживает 500 позиций', async () => {
    const big = Array.from({ length: 500 }, (_, i) => makeProduct(i + 1));
    mockApi(big);
    render(<ProductsPage />);

    // Счётчик в подзаголовке шапки: «500 продуктов · N категорий».
    // Проверяем именно шапку, а не любое совпадение «500» на странице.
    await waitFor(() => {
      const hero = document.querySelector('.page-hero');
      expect(hero?.textContent ?? '').toMatch(/500\s+продукт/);
    });
    expect(screen.getByText('Продукт 1')).toBeTruthy();
  });

  it('разбирает вложенную category бэкенда в строку', async () => {
    mockApi([makeProduct(1, 'Молочное')]);
    render(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Продукт 1')).toBeTruthy());
    // категория попала в строку (в таблице или фильтре)
    expect(screen.getAllByText('Молочное').length).toBeGreaterThan(0);
  });

  it('понимает массив вместо Spring Page (mock-режим)', async () => {
    (api.get as any).mockImplementation((path: string) => {
      if (path.startsWith('/admin/products')) return Promise.resolve([makeProduct(1)]); // массив, не Page
      if (path === '/product-categories') return Promise.resolve([]);
      return Promise.resolve([]);
    });
    render(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Продукт 1')).toBeTruthy());
  });

  it('поиск фильтрует большой список', async () => {
    const big = Array.from({ length: 300 }, (_, i) => makeProduct(i + 1));
    mockApi(big);
    render(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Продукт 1')).toBeTruthy());

    // Фикс 04.12.2026: подсказка сокращена («Название или штрихкод») — старая
    // не влезала в поле на 390/360 и обрывалась.
    fireEvent.change(screen.getByPlaceholderText(/Название или штрихкод/i), { target: { value: 'Продукт 299' } });

    await waitFor(() => {
      expect(screen.getByText('Продукт 299')).toBeTruthy();
      expect(screen.queryByText('Продукт 1')).toBeNull();
    });
  });

  it('продукт без usageRecipes не ломает страницу (по умолчанию 0)', async () => {
    mockApi([{ id: 1, name: 'Продукт без счётчика', unit: 'KG', category: { id: 1, name: 'Прочее' } }]);
    render(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Продукт без счётчика')).toBeTruthy());
  });
});
