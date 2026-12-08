/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';

import { isHttpUrl } from '../utils/url';

import { ProductThumb } from './ProductThumb';

afterEach(() => cleanup());

describe('k968 — картинки продуктов', () => {
  it('превью 32×32 с картинкой и радиусом 8', () => {
    render(<ProductThumb imageUrl="https://x/p.jpg" name="Гречка" />);
    const img = screen.getByTestId('product-thumb-image');
    expect(img).toHaveAttribute('src', 'https://x/p.jpg');
    expect(img).toHaveAttribute('width', '32');
    expect(img).toHaveStyle({ borderRadius: '8px' });
  });

  it('битая ссылка → инициалы, без битого img', () => {
    render(<ProductThumb imageUrl="https://x/broken.jpg" name="Гречка ядрица" />);
    fireEvent.error(screen.getByTestId('product-thumb-image'));
    expect(screen.queryByTestId('product-thumb-image')).toBeNull();
    expect(screen.getByTestId('product-thumb-fallback')).toHaveTextContent('ГЯ');
  });

  it('без ссылки — инициалы', () => {
    render(<ProductThumb imageUrl={null} name="Рис" />);
    expect(screen.getByTestId('product-thumb-fallback')).toHaveTextContent('Р');
  });

  it('валидация URL: только http(s)', () => {
    expect(isHttpUrl('https://example.com/a.jpg')).toBe(true);
    expect(isHttpUrl('http://example.com/a.jpg')).toBe(true);
    expect(isHttpUrl('ftp://example.com/a.jpg')).toBe(false);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('')).toBe(false);
  });
});
