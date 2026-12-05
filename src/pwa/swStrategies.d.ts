/**
 * Декларация типов для `swStrategies.js` (см. swCacheRules.d.ts — та же причина:
 * модуль обычный ESM-js, его импортируют sw.js, vite-конфиг и тесты).
 *
 * Стратегии, которые воркер использует через фабрику, описаны здесь.
 */
import type { SwCacheRules } from './swCacheRules';

/** Версия логики стратегий: меняется вместе с поведением кэша. */
export const SHELL_LOGIC_VERSION: number;

/** Точное имя кэша оболочки под конкретный список precache. */
export function shellCacheName(shellPrefix: string, precacheList: readonly string[]): string;

/** Короткий детерминированный хэш строки (fnv1a-32, 8 hex). */
export function hashString(value: string): string;

export type FetchStrategy = 'bypass' | 'api' | 'navigation' | 'static';

/** Какой стратегией обслуживать запрос. */
export function strategyFor(
  url: URL,
  request: { method: string; url: string; mode?: string },
  selfOrigin: string,
  isCacheableApi: (req: { method: string; url: string; origin?: string }, selfOrigin: string) => boolean,
  isBypassedFn: (url: URL, req: { method: string; url: string }, selfOrigin: string) => boolean,
): FetchStrategy;

/** URL из index.html, пригодный для precache прод-сборки. */
export function isProdPrecacheUrl(url: string): boolean;

/** Чанк и CSS, вырезанные из index.html (то, без чего офлайн = boot-лоадер). */
export function extractIndexAssets(html: string): string[];

/** Файлы оболочки с фиксированными путями: документ, манифест, иконки, шрифты, парус. */
export const SHELL_BASE_URLS: readonly string[];

/** Полный список precache: assets индекса + SHELL_BASE_URLS. */
export function buildPrecacheList(indexHtml: string): string[];

/** Отбросить внешние и виртуальные URL (`/@vite/*`, `/src/*`). */
export function sanitizePrecacheList(list: readonly string[]): string[];

export interface PrecacheResult {
  url: string;
  ok: boolean;
  reason?: string;
}

/** Только неудачные записи precache (для лога установки). */
export function failedPrecacheEntries(results: readonly PrecacheResult[]): PrecacheResult[];

/** Тот же ли это precache-файл с другим query (`/x.js?v=1`). */
export function matchesPrecacheUrl(url: string, precacheUrls: readonly string[]): boolean;

/** Фолбэк-документ при офлайне. */
export const OFFLINE_FALLBACK_URL: string;

/** Поштучный precache: Promise.allSettled — сбой одного файла не роняет остальные. */
export function precacheEach(
  urls: readonly string[],
  put: (url: string) => Promise<unknown>,
  onResult?: (entry: PrecacheResult) => void,
): Promise<PrecacheResult[]>;

/** Network-first для документа с фолбэком на кэшированный индекс; `null` — индекса нет. */
export function networkFirstNavigation(
  request: Request | string,
  deps: {
    fetchFn: (request: Request | string) => Promise<Response>;
    openCache: (name: string) => Promise<Cache>;
    cacheName: string;
    fallbackUrl?: string;
  },
): Promise<Response | null>;

/** Stale-while-revalidate для статики сборки. */
export function staleWhileRevalidateAsset(
  request: Request,
  deps: {
    fetchFn: typeof fetch;
    openCache: (name: string) => Promise<Cache>;
    cacheName: string;
    waitUntil?: (p: Promise<unknown>) => void;
  },
): Promise<Response>;

/** Network-first для справочных API. */
export function networkFirstApi(
  request: Request,
  deps: { fetchFn: typeof fetch; openCache: (name: string) => Promise<Cache>; apiCacheName: string },
): Promise<Response>;

/** API, которое получает service worker: правила + все стратегии. */
export interface PwaSwStrategies {
  CACHE_NAME: string;
  API_CACHE_NAME: string;
  SHELL_LOGIC_VERSION: number;
  SHELL_CACHE_PREFIX: string;
  SHELL_BASE_URLS: readonly string[];
  OFFLINE_FALLBACK_URL: string;
  isBypassed: SwCacheRules['isBypassed'];
  isCacheableApiRequest: SwCacheRules['isCacheableApiRequest'];
  isStaleCache: SwCacheRules['isStaleCache'];
  shellCacheName(precacheList: readonly string[]): string;
  hashString: typeof hashString;
  strategyFor: typeof strategyFor;
  isProdPrecacheUrl: typeof isProdPrecacheUrl;
  extractIndexAssets: typeof extractIndexAssets;
  buildPrecacheList: typeof buildPrecacheList;
  sanitizePrecacheList: typeof sanitizePrecacheList;
  failedPrecacheEntries: typeof failedPrecacheEntries;
  precacheEach: typeof precacheEach;
  matchesPrecacheUrl: typeof matchesPrecacheUrl;
  networkFirstNavigation: typeof networkFirstNavigation;
  staleWhileRevalidateAsset: typeof staleWhileRevalidateAsset;
  networkFirstApi: typeof networkFirstApi;
}

/** Собрать API воркера из правил (в воркере — из swCacheRules.js). */
export function createPwaSwStrategies(rules: SwCacheRules): PwaSwStrategies;

