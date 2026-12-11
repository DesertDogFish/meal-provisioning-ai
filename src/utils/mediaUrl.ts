/**
 * k1693 (ADR 17): адрес картинки блюда в публичном эндпоинте байтов.
 *
 * Байты картинки лежат в БД (`media_assets`), клиент получает их по
 * `GET /api/v1/media/{imageAssetId}`. Адрес строится от той же базы API, что и
 * остальные запросы: в real-режиме — VITE_API_URL, в mock — in-memory адаптер
 * (тот же `readInjectedEnv`, что читает ApiClient; `<img src>` мимо `api.get`).
 * Ноль, дробь или отрицательный id = «картинки нет» (битый контракт — не запрос).
 */
import { readInjectedEnv } from '../api/modeResolver';

const DEFAULT_API_URL = 'http://localhost:8080/api/v1';

/** База API без завершающего слэша (дефолт тот же, что у ApiClient). */
export function apiBaseUrl(): string {
  const raw = (readInjectedEnv().VITE_API_URL || DEFAULT_API_URL).trim();
  const trimmed = raw.endsWith('/') ? raw.slice(0, -1) : raw;
  return trimmed || DEFAULT_API_URL;
}

/**
 * Ссылка не http(s)? (формат проверяем до сети и до бэкенда: админ ввёл руками.)
 * Пустая строка — не ошибка: это «картинки нет».
 */
export function nonHttpUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;
  try {
    const { protocol } = new URL(value);
    return protocol !== 'http:' && protocol !== 'https:';
  } catch {
    return true;
  }
}

/** URL байтов ассета или null, если id не валиден. */
export function mediaUrl(imageAssetId?: number | string | null): string | null {
  if (imageAssetId === null || imageAssetId === undefined) return null;
  const id = Number(imageAssetId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return `${apiBaseUrl()}/media/${id}`;
}
