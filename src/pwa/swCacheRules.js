/**
 * Задача offline-first-mobile, подзадача 7: кэш справочных GET в service worker.
 *
 * Логика вынесена из `sw.js` в обычный модуль по простой причине: `sw.js` живёт
 * в ServiceWorkerGlobalScope и юнит-тестом не проверяется. Правила «что кэшируем
 * и что нет» — это как раз то, что должно быть покрыто тестом, а не проверяться
 * глазами в DevTools (этап 3.1 из `offline-sync.md` был помечен `[x]`, но не
 * сделан именно потому, что проверить было нечем).
 *
 * Правила (по задаче и разделу «Решения владельца»):
 * - кэшируем только GET к своему origin;
 * - кэшируем СПРАВОЧНЫЕ данные: каталог, продукты, категории, теги;
 * - НЕ кэшируем: мутации (не GET), авторизацию, `/api/v1/auth/**`, всё
 *   пользовательское с идентификаторами (`/trips/...`) — поход скачивается в
 *   Dexie (подзадача 3), а не в HTTP-кэш: у него свои правила устаревания;
 * - цены кэшируем: владелец решил скрывать их в офлайне на уровне UI, но
 *   HTTP-кэш от этого не вредит — блок просто не показывается. Экономить на
 *   этом значит показывать «нет данных» там, где они есть.
 */

/** Пути API, которые можно отдавать из кэша при офлайне. */
const CACHEABLE_API_PREFIXES = [
  '/api/v1/recipes',
  '/api/v1/admin/ingredients',
  '/api/v1/admin/products',
  '/api/v1/product-categories',
  '/api/v1/prices',
  '/api/v1/catalog',
];

/** Точечные запреты — важнее префиксов выше (проверяются первыми). */
const NEVER_CACHE_PREFIXES = [
  '/api/v1/auth',
  '/auth/',
];

/**
 * Стоит ли отдавать запрос из HTTP-кэша.
 *
 * @param {{ method: string, url: string, origin: string }} req
 * @param {string} selfOrigin origin воркера
 */
export function isCacheableApiRequest(req, selfOrigin) {
  if (req.method !== 'GET') return false;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return false;
  }
  if (url.origin !== selfOrigin) return false;

  for (const never of NEVER_CACHE_PREFIXES) {
    if (url.pathname.startsWith(never)) return false;
  }
  return CACHEABLE_API_PREFIXES.some((p) => url.pathname.startsWith(p));
}

/**
 * Нужно ли пропустить запрос мимо воркера целиком (не кэшировать и не
 * подменять ответом из кэша).
 *
 * Мутации и авторизация идут напрямую в сеть: подмена ответа на POST создала бы
 * ложное «сохранено», а офлайн-логин решается в подзадаче 6, не здесь.
 *
 * @param {URL} url
 * @param {{ method: string, url: string }} request
 * @param {string} selfOrigin origin воркера (передаётся явно — для тестов)
 */
export function isBypassed(url, request, selfOrigin) {
  if (request.method !== 'GET') return true;
  if (url.origin !== selfOrigin) return true;
  if (url.pathname === '/sw.js') return true;

  // Авторизацию не кэшируем никогда.
  for (const never of NEVER_CACHE_PREFIXES) {
    if (url.pathname.startsWith(never)) return true;
  }

  // Справочные GET — кэшируем, мимо воркера не пропускаем.
  if (isCacheableApiRequest({ method: request.method, url: url.toString(), origin: url.origin },
      selfOrigin)) {
    return false;
  }

  // Остальной API (походы, действия) — вне HTTP-кэша.
  if (url.pathname.startsWith('/api/')) return true;

  return false;
}

/** Имя кэша поднято: логика изменилась относительно v1. */
export const CACHE_NAME = 'providant-shell-v2';

/** Имя кэша справочных API-ответов — отдельно от оболочки. */
export const API_CACHE_NAME = 'providant-api-v1';

/** Префиксы старых кэшей, которые надо удалить в activate. */
export function isStaleCache(name) {
  return name.startsWith('providant-') &&
    name !== CACHE_NAME &&
    name !== API_CACHE_NAME;
}
