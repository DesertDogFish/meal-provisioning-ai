/**
 * k1693 (ADR 17): публичные байты картинки блюда в mock-режиме.
 *
 * Паритет с `GET /api/v1/media/{id}` бэкенда: картинка рисуется тегом `<img>`
 * по адресу `mediaUrl(imageAssetId)`, а он в mock указывает сюда же. Адреса
 * из интернета mock не тянет — картинки блюд mock-каталога локальные
 * (`/recipes/media/<id>.svg`), поэтому в демо всегда что-то видно, а офлайн
 * ничего не ломает. Все рецепты mock'а делят байты одного локального SVG —
 * как дедупликация по sha256 на сервере: разные строки рецептов, один ассет.
 */
import { mockError } from './mockCatalogHelpers';

/** Картинка-restaurant для демо: миска с рисом в палитре макета. */
const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="Блюдо">
<rect width="96" height="96" rx="16" fill="#2a2f38"/>
<path d="M18 52h60c0 14-13 24-30 24S18 66 18 52z" fill="#e9b872"/>
<ellipse cx="48" cy="52" rx="30" ry="7" fill="#f6d3a0"/>
<circle cx="40" cy="44" r="6" fill="#8fb98d"/><circle cx="56" cy="42" r="5" fill="#c96b5a"/>
<circle cx="50" cy="50" r="4" fill="#8fb98d"/>
</svg>`;

export const MOCK_MEDIA_ID = 1;
export const MOCK_MEDIA_PATH = `/recipes/media/${MOCK_MEDIA_ID}.svg`;

/** Mock-ассет картинки блюда: устойчивый id для всех рецептов демо-каталога. */
export const MOCK_MEDIA_ASSET = { id: MOCK_MEDIA_ID, mime: 'image/svg+xml', bytes: PLACEHOLDER_SVG };

/**
 * Patch-роут картинки. Байты отдаются строкой, а не Blob: `<img src>` по
 * относительному пути в mock-режиме собирает data-URL из строки ниже.
 */
export function tryMediaRoutes<T>(method: string, path: string): { hit: true; result: T } | { hit: false } {
  const match = /^\/media\/(\d+)$/.exec(path);
  if (method !== 'GET' || !match) return { hit: false };
  const id = Number(match[1]);
  if (id !== MOCK_MEDIA_ASSET.id) {
    throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Media ${id} not found` });
  }
  return {
    hit: true,
    result: { id, mime: MOCK_MEDIA_ASSET.mime, body: MOCK_MEDIA_ASSET.bytes } as unknown as T,
  };
}
