import { describe, it, expect } from 'vitest';

import {
  API_CACHE_NAME,
  CACHE_NAME,
  isBypassed,
  isCacheableApiRequest,
  isStaleCache,
} from './swCacheRules';

/**
 * Задача offline-first-mobile, подзадача 7.
 *
 * Почему это важно тестировать: «этап 3.1» в offline-sync.md был ПОМЕЧЕН
 * сделанным, а по факту `isBypassed` резал весь `/api/` — то есть офлайн не
 * работал, и никто этого не видел, потому что проверки не было.
 */
const ORIGIN = 'https://app.local';

/** Собрать фейковый request. */
const req = (path: string, method = 'GET') => ({
  method,
  url: new URL(path, ORIGIN).toString(),
  origin: ORIGIN,
});

const cacheable = (path: string, method = 'GET') =>
  isCacheableApiRequest(req(path, method), ORIGIN);

const bypassed = (path: string, method = 'GET') =>
  isBypassed(new URL(path, ORIGIN), req(path, method), ORIGIN);

describe('isCacheableApiRequest — что кладём в кэш', () => {
  it('каталог рецептов кэшируется', () => {
    expect(cacheable('/api/v1/recipes')).toBe(true);
    expect(cacheable('/api/v1/recipes/42')).toBe(true);
  });

  it('продукты и категории кэшируются', () => {
    expect(cacheable('/api/v1/admin/ingredients')).toBe(true);
    expect(cacheable('/api/v1/admin/products?size=1000')).toBe(true);
    expect(cacheable('/api/v1/product-categories')).toBe(true);
  });

  it('версия каталога кэшируется (нужна для проверки устаревания)', () => {
    expect(cacheable('/api/v1/catalog/version')).toBe(true);
  });

  it('авторизация НЕ кэшируется', () => {
    expect(cacheable('/api/v1/auth/login')).toBe(false);
    expect(cacheable('/api/v1/auth/refresh')).toBe(false);
  });

  it('мутации НЕ кэшируются', () => {
    expect(cacheable('/api/v1/recipes', 'POST')).toBe(false);
    expect(cacheable('/api/v1/admin/ingredients', 'PUT')).toBe(false);
    expect(cacheable('/api/v1/recipes/1', 'DELETE')).toBe(false);
  });

  it('походы не идут в HTTP-кэш (у них Dexie)', () => {
    expect(cacheable('/api/v1/trips')).toBe(false);
    expect(cacheable('/api/v1/trips/trip1')).toBe(false);
  });

  it('чужой origin не кэшируется', () => {
    expect(
      isCacheableApiRequest(
        { method: 'GET', url: 'https://другой.сайт/api/v1/recipes', origin: 'https://другой.сайт' },
        ORIGIN,
      ),
    ).toBe(false);
  });
});

describe('isBypassed — мимо воркера', () => {
  it('справочный GET НЕ обходится (это была ошибка: резался весь /api/)', () => {
    expect(bypassed('/api/v1/recipes')).toBe(false);
    expect(bypassed('/api/v1/admin/ingredients')).toBe(false);
  });

  it('авторизация обходится', () => {
    expect(bypassed('/api/v1/auth/login')).toBe(true);
  });

  it('походы обходятся (не наши данные для HTTP-кэша)', () => {
    expect(bypassed('/api/v1/trips')).toBe(true);
  });

  it('мутации обходятся', () => {
    expect(bypassed('/api/v1/recipes', 'POST')).toBe(true);
  });

  it('сам sw.js не кэшируется', () => {
    expect(bypassed('/sw.js')).toBe(true);
  });

  it('навигация не обходится (обрабатывается оболочкой)', () => {
    expect(bypassed('/trips')).toBe(false);
    expect(bypassed('/')).toBe(false);
  });
});

describe('версии кэшей', () => {
  it('новый кэш оболочки — v2', () => {
    expect(CACHE_NAME).toBe('providant-shell-v2');
  });

  it('API-кэш отдельный от оболочки', () => {
    expect(API_CACHE_NAME).not.toBe(CACHE_NAME);
  });

  it('старый в1 считается устаревшим и будет удалён', () => {
    expect(isStaleCache('providant-shell-v1')).toBe(true);
  });

  it('текущие кэши не удаляются', () => {
    expect(isStaleCache(CACHE_NAME)).toBe(false);
    expect(isStaleCache(API_CACHE_NAME)).toBe(false);
  });

  it('чужие кэши не трогаем', () => {
    expect(isStaleCache('some-other-app')).toBe(false);
  });
});
