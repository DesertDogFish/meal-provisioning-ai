/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import { mockServer } from './mockServer';
import { MOCK_MEDIA_ASSET } from './mockMedia';

/**
 * k1693 (шаг 8): mock отдаёт картинку блюда так же, как бэкенд —
 * `GET /media/{id}`, и в ответе рецепта есть `imageAssetId`/`imageReady`.
 */

describe('mock: байты картинки блюда (k1693, ADR 17)', () => {
  it('GET /media/{id} отдаёт картинку-ассет', () => {
    const res = mockServer.handleRequest<{ id: number; mime: string; body: string }>(
      'GET', `/media/${MOCK_MEDIA_ASSET.id}`, null,
    );
    expect(res.mime).toBe('image/svg+xml');
    expect(res.body).toContain('<svg');
  });

  it('несуществующий ассет — 404', () => {
    // mockError превращает сообщение в {status, title, message, detail}: 404 — как MediaController.
    expect(() => mockServer.handleRequest('GET', '/media/999999', null)).toThrow();
    try {
      mockServer.handleRequest('GET', '/media/999999', null);
    } catch (err) {
      const e = err as { status?: number; detail?: string };
      expect(e.status).toBe(404);
      expect(e.detail).toMatch(/Media 999999 not found/);
    }
  });

  it('блюдо с картинкой в ответе несёт imageAssetId и imageReady=true', () => {
    const created = mockServer.handleRequest<{ id: string; imageUrl: string | null; imageAssetId: number | null; imageReady: boolean }>(
      'POST', '/admin/recipes', {
        name: 'Плов с картинкой', mealType: 'LUNCH', baseServings: 1,
        ingredients: [{ ingredientId: 'ing1', amount: 0.1 }],
        imageUrl: 'https://cdn.example.com/pilaf.png',
      },
    );
    expect(created.imageUrl).toBe('https://cdn.example.com/pilaf.png');
    expect(created.imageAssetId).toBe(MOCK_MEDIA_ASSET.id);
    expect(created.imageReady).toBe(true);
  });

  it('правка без поля imageUrl картинку не трогает', () => {
    const created = mockServer.handleRequest<{ id: string; imageUrl: string | null }>(
      'POST', '/admin/recipes', {
        name: 'Суп без картинки', mealType: 'LUNCH', baseServings: 1,
        ingredients: [{ ingredientId: 'ing1', amount: 0.1 }],
      },
    );
    expect(created.imageUrl).toBeNull();
    const updated = mockServer.handleRequest<{ imageUrl: string | null; imageAssetId: number | null }>(
      'PUT', `/admin/recipes/${created.id}`, {
        name: 'Суп без картинки', mealType: 'LUNCH', baseServings: 1,
        ingredients: [{ ingredientId: 'ing1', amount: 0.2 }],
      },
    );
    expect(updated.imageUrl).toBeNull();
    expect(updated.imageAssetId).toBeNull();
  });
});
