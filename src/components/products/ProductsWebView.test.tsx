/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ProductsWebView, { type ProductsWebViewProps } from './ProductsWebView';
import type { ProductRow } from './productsFilter';

const product: ProductRow = {
  id: 'p1', name: 'Соль', unit: 'KG', category: 'Специи', categoryName: 'Специи',
  usageRecipes: 0, bindingStatus: 'BOUND',
};

function props(over: Partial<ProductsWebViewProps> = {}): ProductsWebViewProps {
  return {
    products: [], categories: [], selectedCategories: [], query: '',
    onQuery: vi.fn(), onCategories: vi.fn(), onReset: vi.fn(), onCreate: vi.fn(),
    onEdit: vi.fn(), onDelete: vi.fn(), ...over,
  };
}

afterEach(cleanup);

describe('ProductsWebView: пустые состояния с действием (k1699 п.4)', () => {
  it('пустой каталог: CTA «Новый продукт» открывает создание', () => {
    const onCreate = vi.fn();
    render(<ProductsWebView {...props({ onCreate })} />);
    fireEvent.click(screen.getByTestId('products-empty-cta'));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('пусто из-за фильтров: CTA «Сбросить фильтры»', () => {
    const onReset = vi.fn();
    render(<ProductsWebView {...props({ products: [product], query: 'zzz', onReset })} />);
    fireEvent.click(screen.getByTestId('products-empty-cta'));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('есть данные: строка продукта вместо пустого состояния', () => {
    render(<ProductsWebView {...props({ products: [product] })} />);
    expect(screen.getByTestId('product-row')).toBeTruthy();
    expect(screen.getByText('Соль')).toBeTruthy();
    expect(screen.queryByText(/Каталог пуст/)).toBeNull();
  });
});
