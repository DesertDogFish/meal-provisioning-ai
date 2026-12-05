/**
 * Задача offline-first-mobile, подзадача 7: кэш справочных GET в service worker.
 *
 * Логика вынесена из `sw.js` в обычный модуль: `sw.js` живёт в
 * ServiceWorkerGlobalScope и юнит-тестом не проверяется. Правила «что кэшируем
 * и что нет» — это как раз то, что должно быть покрыто тестом, а не проверяться
 * глазами в DevTools.
 *
 * Модульных конструкций (import / export со списком имён) здесь НЕТ намеренно:
 * файл исполняется и воркером через importScripts, а любой `import` делает
 * классический воркер невалидным («ServiceWorker script evaluation failed»).
 * Поэтому имена кэшей объявлены в swStrategies.js, а isStaleCache получает
 * текущий кэш оболочки параметром.
 *
 * Правила (по задаче и разделу «Решения владельца»):
 * - кэшируем только GET к своему origin;
 * - кэшируем СПРАВОЧНЫЕ данные: каталог, продукты, категории, теги;
 * - НЕ кэшируем: мутации (не GET), авторизацию, `/api/v1/auth/**`, всё
 *   пользовательское с идентификаторами (`/trips/...`) — поход скачивается в
 *   Dexie, а не в HTTP-кэш: у него свои правила устаревания;
 * - цены кэшируем: владелец решил скрывать их в офлайне на уровне UI, но
 *   HTTP-кэш от этого не вредит — блок просто не показывается.
 */

/**
 * Публичный API — одним namespace-объектом: `export` со списком имён в классическом
 * воркере недопустим (этот файл встривается в sw.js текстом), а namespace-импорт
 * работает и в тестах, и в vite.config.js.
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

/** Имена кэшей: оболочка (с хэшем сборки в имени) и API-ответы. */
const CACHE_NAME = 'providant-shell-v3';
const API_CACHE_NAME = 'providant-api-v1';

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
function isCacheableApiRequest(req, selfOrigin) {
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
 * ложное «сохранено», а офлайн-логин решается отдельно, не здесь.
 *
 * @param {URL} url
 * @param {{ method: string, url: string }} request
 * @param {string} selfOrigin origin воркера (передаётся явно — для тестов)
 */
function isBypassed(url, request, selfOrigin) {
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

/**
 * Стоит ли удалить кэш в activate.
 *
 * Сравнение по ПРЕФИКСУ кэшей оболочки, а не по общему `providant-`: иначе одно
 * приложение (или вложенное демо на том же origin) снесло бы кэш соседа.
 * Текущий кэш оболочки (с хэшем сборки) и API-кэш не удаляются никогда.
 *
 * @param {string} name имя кэша из `caches.keys()`
 * @param {string} [currentShell] имя текущего кэша оболочки
 * @param {string} [shellPrefix] префикс кэшей оболочки (`providant-shell-v3`)
 * @param {string} [apiCacheName] имя API-кэша
 */
function isStaleCache(name, currentShell, shellPrefix, apiCacheName) {
  const shell = shellPrefix || CACHE_NAME;
  const api = apiCacheName || API_CACHE_NAME;
  if (name === api || name === currentShell || name === shell) return false;
  return name.startsWith(shell + '-');
}

/** Публичный API модуля (см. шапку файла): используется тестами и сборкой воркера. */
export const swCacheRules = {
  CACHE_NAME,
  API_CACHE_NAME,
  isCacheableApiRequest,
  isBypassed,
  isStaleCache,
};
