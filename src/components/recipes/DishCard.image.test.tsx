import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import DishCard from './DishCard';

/**
 * k1693 (шаг 8): картинка блюда приходит из БД и её видят ВСЕ, а не только админ.
 * Ссылка imageUrl — admin-only (ADR 17), поэтому у не-админа единственный
 * источник картинки — `imageAssetId` → `/media/{id}`.
 */

const dish = (extra: Record<string, unknown> = {}) => ({
  id: 'd1', name: 'Плов', cookMinutes: 30, category: 'ВТОРОЕ', categoryName: 'ВТОРОЕ',
  imageUrl: null, imageAssetId: null, ingredients: [], ...extra,
});

describe('DishCard — картинка из media_assets (k1693)', () => {
  it('у не-админа картинка рисуется из /media/{imageAssetId}', () => {
    render(<MemoryRouter><DishCard dish={dish({ imageAssetId: 11 })} /></MemoryRouter>);
    const img = screen.getByTestId('dish-card-image-d1');
    expect(img).toHaveAttribute('src', '/api/v1/media/11');
    expect(img).toHaveAttribute('data-source', 'asset');
  });

  it('ассет приоритетнее ссылки-источника', () => {
    render(<MemoryRouter><DishCard dish={dish({ imageAssetId: 3, imageUrl: 'https://cdn/x.png' })} /></MemoryRouter>);
    expect(screen.getByTestId('dish-card-image-d1')).toHaveAttribute('src', '/api/v1/media/3');
  });

  it('без ассета остаётся прежняя ссылка imageUrl (админ)', () => {
    render(<MemoryRouter><DishCard dish={dish({ imageUrl: 'https://cdn/x.png' })} /></MemoryRouter>);
    expect(screen.getByTestId('dish-card-image-d1')).toHaveAttribute('data-source', 'url');
  });

  /**
   * k1735: ровно то, что бэкенд отдаёт не-админу — `imageAssetId` есть, `imageUrl`
   * null (ссылка admin-only). Карточка всё равно рисует картинку из ассета.
   */
  it('ответ не-админа (URL null) — картинка всё равно показывается из ассета', () => {
    render(<MemoryRouter><DishCard dish={dish({ imageAssetId: 11, imageUrl: null })} /></MemoryRouter>);
    const img = screen.getByTestId('dish-card-image-d1');
    expect(img).toHaveAttribute('src', '/api/v1/media/11');
    expect(img).toHaveAttribute('data-source', 'asset');
  });

  it('ассет не отдался (404) — иллюстрация макета и подпись «Фото недоступно»', () => {
    render(<MemoryRouter><DishCard dish={dish({ imageAssetId: 404 })} /></MemoryRouter>);
    fireEvent.error(screen.getByTestId('dish-card-image-d1'));
    expect(screen.queryByTestId('dish-card-image-d1')).toBeNull();
    expect(screen.getByTestId('dish-card-art-d1').textContent).toContain('Фото недоступно');
  });
});
