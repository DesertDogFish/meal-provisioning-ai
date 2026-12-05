/**
 * Декларация типов для `swCacheRules.js`.
 *
 * Модуль — обычный ESM-js без TypeScript, его код встраивается в классический
 * service worker (текстом, без import/export), а сами правила проверяются
 * юнит-тестами. Публичный API — ОДИН namespace-объект (см. `swCacheRules`):
 * export-список имён недопустим в скрипте воркера.
 */

/** Запрос, который может прийти в service worker (`Request` или его фейк в тестах). */
export interface CacheRuleRequest {
  method: string;
  url: string;
  origin?: string;
}

export interface SwCacheRules {
  /** Префикс имени кэша оболочки (`providant-shell-v3`). */
  CACHE_NAME: string;
  /** Имя кэша справочных API-ответов. */
  API_CACHE_NAME: string;
  /** Стоит ли отдавать запрос из HTTP-кэша (только GET к своему origin и справочные API). */
  isCacheableApiRequest(req: CacheRuleRequest, selfOrigin: string): boolean;
  /** Пропустить ли запрос мимо воркера целиком (мутации, авторизация, вне-origin, остальной API). */
  isBypassed(url: URL, request: CacheRuleRequest, selfOrigin: string): boolean;
  /** Удалять ли кэш в `activate` (старые кэши оболочки, кроме текущего, и не API-кэш). */
  isStaleCache(name: string, currentShell?: string, shellPrefix?: string, apiCacheName?: string): boolean;
}

/** Публичный API модуля. */
export const swCacheRules: SwCacheRules;

