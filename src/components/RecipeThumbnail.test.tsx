/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';

import { RecipeThumbnail } from './RecipeThumbnail';

afterEach(() => cleanup());

describe('RecipeThumbnail (k694)', () => {
  it('показывает картинку по imageUrl', () => {
    render(<RecipeThumbnail imageUrl="https://x/i.jpg" name="Плов" />);
    expect(screen.getByTestId('recipe-image')).toHaveAttribute('src', 'https://x/i.jpg');
  });
  it('битая картинка заменяется инициалами, без битого img', () => {
    render(<RecipeThumbnail imageUrl="https://x/broken.jpg" name="Плов с курицей" />);
    fireEvent.error(screen.getByTestId('recipe-image'));
    expect(screen.queryByTestId('recipe-image')).toBeNull();
    expect(screen.getByTestId('recipe-image-fallback')).toHaveTextContent('ПС');
  });
});

describe('RecipeThumbnail — картинка из БД (k1693, ADR 17)', () => {
  it('рисует байты по /media/{imageAssetId}', () => {
    render(<RecipeThumbnail imageAssetId={42} name="Плов" />);
    const img = screen.getByTestId('recipe-image');
    expect(img).toHaveAttribute('src', '/api/v1/media/42');
    expect(img).toHaveAttribute('data-source', 'asset');
  });
  it('ассет приоритетнее ссылки-источника (ссылку видит только админ)', () => {
    render(<RecipeThumbnail imageAssetId={5} imageUrl="https://x/i.jpg" name="Плов" />);
    expect(screen.getByTestId('recipe-image')).toHaveAttribute('src', '/api/v1/media/5');
  });
  it('404 ассета → инициалы (тёмная полоса вместо битой иконки)', () => {
    render(<RecipeThumbnail imageAssetId={9} name="Гречневая каша" />);
    fireEvent.error(screen.getByTestId('recipe-image'));
    expect(screen.queryByTestId('recipe-image')).toBeNull();
    expect(screen.getByTestId('recipe-image-fallback')).toHaveTextContent('ГК');
  });
  it('ни ассета, ни ссылки — инициалы сразу', () => {
    render(<RecipeThumbnail imageAssetId={null} imageUrl={null} name="Рис" />);
    expect(screen.queryByTestId('recipe-image')).toBeNull();
    expect(screen.getByTestId('recipe-image-fallback')).toHaveTextContent('Р');
  });
});
