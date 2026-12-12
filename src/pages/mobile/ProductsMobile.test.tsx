/// <reference types="vitest/globals" />
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { useProductsPage } from '../useProductsPage';

import ProductsMobile from './ProductsMobile';

type Vm = ReturnType<typeof useProductsPage>;

const product = {
  id: 1, name: 'Соль', categoryName: 'Специи', unit: 'KG', bindingStatus: 'BOUND', code: '111',
  currentPrice: null, emisCode: null, emisSharedCount: 0, usageRecipes: 0,
};

/** Достаточно полей, которые читает экран; остальное - заглушки типа. */
function vm(over: Record<string, unknown> = {}): Vm {
  return {
    products: [], categories: [], query: '', setQuery: vi.fn(), setEditingProduct: vi.fn(),
    setShowModal: vi.fn(), openEditModal: vi.fn(), deleteProduct: vi.fn(), loading: false,
    ...over,
  } as unknown as Vm;
}

afterEach(cleanup);

describe('ProductsMobile: состояния через ScreenStateView (k1699)', () => {
  it('loading с пустым списком: скелетон, а не «Ничего не найдено»', () => {
    render(<ProductsMobile vm={vm({ loading: true })} />);
    expect(screen.getByTestId('screen-skeleton')).toBeTruthy();
    expect(screen.queryByText(/Ничего не найдено/)).toBeNull();
  });

  it('не loading и пусто: «Ничего не найдено»', () => {
    render(<ProductsMobile vm={vm()} />);
    expect(screen.getByText(/Ничего не найдено/)).toBeTruthy();
  });

  it('есть строки: карточка со списком', () => {
    render(<ProductsMobile vm={vm({ products: [product] })} />);
    expect(screen.getByText('Соль')).toBeTruthy();
  });
});
