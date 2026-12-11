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

  it('правка: нет поля и null картинку не трогают, пустая строка снимает', () => {
    const created = mockServer.handleRequest<{ id: string; imageUrl: string | null; imageAssetId: number | null }>(
      'POST', '/admin/recipes', {
        name: 'Плов с картинкой', mealType: 'LUNCH', baseServings: 1,
        ingredients: [{ ingredientId: 'ing1', amount: 0.1 }],
        imageUrl: 'https://cdn.example.com/pilaf.png',
      },
    );
    expect(created.imageAssetId).toBe(MOCK_MEDIA_ASSET.id);

    const base = {
      name: 'Плов с картинкой', mealType: 'LUNCH', baseServings: 1,
      ingredients: [{ ingredientId: 'ing1', amount: 0.2 }],
    };
    const noField = mockServer.handleRequest<{ imageUrl: string | null; imageAssetId: number | null }>(
      'PUT', `/admin/recipes/${created.id}`, base,
    );
    expect(noField.imageUrl).toBe('https://cdn.example.com/pilaf.png');
    expect(noField.imageAssetId).toBe(MOCK_MEDIA_ASSET.id);

    // null = «поле не прислано» (как на бэкенде), а не очистка.
    const nulled = mockServer.handleRequest<{ imageUrl: string | null; imageAssetId: number | null }>(
      'PUT', `/admin/recipes/${created.id}`, { ...base, imageUrl: null },
    );
    expect(nulled.imageUrl).toBe('https://cdn.example.com/pilaf.png');
    expect(nulled.imageAssetId).toBe(MOCK_MEDIA_ASSET.id);

    // Пустая строка = явная очистка.
    const cleared = mockServer.handleRequest<{ imageUrl: string | null; imageAssetId: number | null }>(
      'PUT', `/admin/recipes/${created.id}`, { ...base, imageUrl: '' },
    );
    expect(cleared.imageUrl).toBeNull();
    expect(cleared.imageAssetId).toBeNull();
  });

  /**
   * k1735: контракт как у бэкенда — картинку блюда видят все, URL только админ.
   * Каталог (`GET /recipes`) в mock, как и на сервере, роль не фильтрует по
   * ассету: `imageAssetId`/`imageReady` есть у каждого блюда с картинкой.
   */
  it('каталог отдаёт imageAssetId/imageReady всем ролям (k1735)', () => {
    const created = mockServer.handleRequest<{ id: string }>('POST', '/admin/recipes', {
      name: 'Плов всем видно', mealType: 'LUNCH', baseServings: 1,
      ingredients: [{ ingredientId: 'ing1', amount: 0.1 }],
      imageUrl: 'https://cdn.example.com/pilaf.png',
    });
    // Не-админ мока: сид user id=2 / role=USER. Каталог mock без page — тот же массив.
    localStorage.setItem('accessToken', 'mock-access-token-2');
    const list = mockServer.handleRequest<Array<{ id: string; imageAssetId: number | null; imageReady: boolean }>>(
      'GET', '/recipes', null,
    );
    const mine = list.find(r => r.id === created.id);
    expect(mine).toBeDefined();
    expect(mine?.imageAssetId).toBe(MOCK_MEDIA_ASSET.id);
    expect(mine?.imageReady).toBe(true);
    localStorage.clear();
  });
});
