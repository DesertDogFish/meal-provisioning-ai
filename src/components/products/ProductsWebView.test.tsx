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

  it('k3454: показывает весь список, а не первые 20 строк', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      ...product, id: 'p' + i, name: 'Продукт ' + i,
    }));
    render(<ProductsWebView {...props({ products: many })} />);
    expect(screen.getAllByTestId('product-row')).toHaveLength(25);
  });

  it('k3454: дата цены в строке — ДД.ММ, а не год из ISO', () => {
    const priced = {
      ...product,
      currentPrice: { value: 100, currency: 'RUB', source: 'MANUAL', effectiveFrom: '2026-10-01' },
    };
    render(<ProductsWebView {...props({ products: [priced] })} />);
    expect(screen.getByText('· 01.10')).toBeTruthy();
  });

  it('k3450: продукты всегда по алфавиту (ru), без кнопок сортировки', () => {
    const products = [
      { ...product, id: 'p1', name: 'K1735 Гречка' },
      { ...product, id: 'p2', name: 'Авокадо' },
      { ...product, id: 'p3', name: 'аджика' },
    ];
    render(<ProductsWebView {...props({ products })} />);
    const names = screen.getAllByTestId('product-row').map((r) => r.querySelector('.ptable-name b')?.textContent);
    expect(names).toEqual(['Авокадо', 'аджика', 'K1735 Гречка']);
    expect(screen.queryByTestId('dish-sort')).toBeNull();
  });

  it('k3454: заголовок использования — «в 1 блюде / в 2 блюдах»', () => {
    const one = { ...product, id: 'p1', name: 'Соль', usageRecipes: 1 };
    const two = { ...product, id: 'p2', name: 'Сахар', usageRecipes: 2 };
    render(<ProductsWebView {...props({ products: [one, two] })} />);
    expect(screen.getByTitle('Используется в 1 блюде')).toBeTruthy();
    expect(screen.getByTitle('Используется в 2 блюдах')).toBeTruthy();
  });

  it('есть данные: строка продукта вместо пустого состояния', () => {
    render(<ProductsWebView {...props({ products: [product] })} />);
    expect(screen.getByTestId('product-row')).toBeTruthy();
    expect(screen.getByText('Соль')).toBeTruthy();
    expect(screen.queryByText(/Каталог пуст/)).toBeNull();
  });
});
