/**
 * Задача 05.12.2026 «офлайн-перезагрузка любой страницы»: стратегии service
 * worker'а — чистый модуль без рантайма браузера.
 *
 * Почему отдельный модуль, а не всё в `sw.js`: `sw.js` живёт в
 * ServiceWorkerGlobalScope и юнит-тестом не исполняется, а копия правил инлайн
 * в воркере однажды уже разъехалась с проверяемой — офлайн-перезагрузка
 * «висела на boot-лоадере», а тесты были зелёные. Сборка (vite.config.js)
 * встраивает ЭТОТ файл в `sw.js` ТЕКСТОМ, снимая только `export ` перед
 * объявлениями:
 *  - поэтому здесь нет ни `import`, ни `export { … }` (классический воркер
 *    падает на них с «ServiceWorker script evaluation failed»);
 *  - поэтому имена кэшей и правила API передаются через фабрику
 *    `createPwaSwStrategies(rules)`, а не берутся из соседнего модуля.
 *
 * Что проверено тестом (`swStrategies.test.ts`) и прогоном Playwright:
 * - precache — ПОШТУЧНО через Promise.allSettled: один 404 не мешает остальным
 *   файлам (главный чанк попадает в кэш даже когда иконки нет);
 * - список precache — точные URL из собранного index.html (чанк, CSS) +
 *   fallback-документ, манифест, иконки, шрифты и boot-парус;
 * - навигация — network-first с фолбэком на кэшированный index.html для ЛЮБОГО
 *   пути (SPA-маршрут /trips сети не знает — фолбэк отдаёт оболочку);
 * - статика — stale-while-revalidate (мгновенный ответ + фоновое обновление);
 * - справочные API — network-first (правила — swCacheRules.js);
 * - имя кэша оболочки меняется вместе с содержимым precache (хэш списка), а
 *   старые кэши этого префикса удаляются в activate.
 */

/** Маркер версии логики: поднять при изменении стратегий (кроме precache). */
export const SHELL_LOGIC_VERSION = 3;

/**
 * Точное имя кэша оболочки под конкретный список precache (fnv1a 32).
 * Тот же список файлов — тот же кэш; новая сборка — новый кэш, старый удаляется.
 *
 * @param {string} shellPrefix префикс из правил (`providant-shell-v3`)
 * @param {string[]} precacheList
 */
export function shellCacheName(shellPrefix, precacheList) {
  return shellPrefix + '-' + hashString(precacheList.join('\n')) + '-l' + SHELL_LOGIC_VERSION;
}

/** Короткий детерминированный хэш строки (fnv1a-32) — для версии кэша. */
export function hashString(value) {
  let hash = 0x811c9dc5;
  const text = String(value);
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Стратегия для каждого ответа, который воркер может подменить (`fetch`).
 *
 * - `bypass`     — не вмешиваться (мутации, авторизация, чужой origin, sw.js);
 * - `api`        — справочный GET: network-first + кэш (swCacheRules.js);
 * - `navigation` — документ: network-first + фолбэк на индекс из кэша;
 * - `static`     — остальная статика: stale-while-revalidate.
 *
 * @param {URL} url
 * @param {{ method: string, url: string, mode?: string }} request
 * @param {string} selfOrigin
 * @param {(req: object, origin: string) => boolean} isCacheableApi
 * @param {(url: URL, req: object, origin: string) => boolean} isBypassedFn
 * @returns {'bypass' | 'api' | 'navigation' | 'static'}
 */
export function strategyFor(url, request, selfOrigin, isCacheableApi, isBypassedFn) {
  if (isCacheableApi({ method: request.method, url: request.url, origin: url.origin }, selfOrigin)) {
    return 'api';
  }
  if (isBypassedFn(url, { method: request.method, url: request.url }, selfOrigin)) {
    return 'bypass';
  }
  if (request.mode === 'navigate') return 'navigation';
  return 'static';
}

/** Расширения, которые нужны приложению до сети (код и стили оболочки). */
const SHELL_ASSET_EXTENSIONS = ['js', 'mjs', 'css'];

/** Символ, который может быть частью имени HTML-параметра. */
function isParamNameChar(code) {
  return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) ||
    (code >= 48 && code <= 57) || code === 45 || code === 95;
}

/** Разделитель перед именем параметра: пробел, кавычка, `<`, `>`, `/`. */
function isParamBoundary(code) {
  return code === 32 || code === 9 || code === 10 || code === 13 ||
    code === 34 || code === 39 || code === 60 || code === 62 || code === 47;
}

/**
 * Значения параметров `src`/`href` из HTML — обходом строки по индексам.
 *
 * Почему не регуляркой и не «поиском src=»: у preload-шрифта параметр
 * `as="font"` при наивном поиске перекрывает соседний `src`, и главный чанк
 * выпадал из списка precache. Здесь имя параметра читается от `=` назад.
 *
 * @param {string} text
 * @returns {string[]}
 */
function extractSrcHrefValues(text) {
  const out = [];
  let from = 0;
  for (;;) {
    const eq = text.indexOf('=', from);
    if (eq < 0) break;
    from = eq + 1;
    let nameStart = eq;
    while (nameStart > 0 && isParamNameChar(text.charCodeAt(nameStart - 1))) nameStart -= 1;
    const name = text.slice(nameStart, eq);
    if (name !== 'src' && name !== 'href') continue;
    if (nameStart > 0 && !isParamBoundary(text.charCodeAt(nameStart - 1))) continue;
    const quote = text[from];
    if (quote !== '"' && quote !== "'") continue;
    const end = text.indexOf(quote, from + 1);
    if (end < 0) break;
    out.push(text.slice(from + 1, end).trim());
    from = end + 1;
  }
  return out;
}

/**
 * Годится ли ссылка из index.html для precache прод-сборки: локальный путь,
 * но не виртуальный модуль dev-сервера (/@vite/…) и не исходник из /src/
 * (в собранном index.html остаётся лишь ссылка /src/assets/favicon.svg — файла
 * в dist нет, precache дал бы 404 на каждом install).
 *
 * @param {string} url
 */
export function isProdPrecacheUrl(url) {
  return typeof url === 'string' && url.startsWith('/') &&
    !url.startsWith('/@') && !url.startsWith('/src/');
}

/** Подходит ли ссылка из index.html под «обязательную оболочку» (код или стили). */
function isShellAssetRef(path) {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  if (dot <= slash || dot < 0) return false;
  const ext = path.slice(dot + 1).toLowerCase();
  for (const known of SHELL_ASSET_EXTENSIONS) {
    if (known === ext) return true;
  }
  return false;
}

/**
 * Чанк и стили, вырезанные из index.html при сборке, — то, без чего SPA не
 * стартует офлайн (единственное, что могло не попасть в кэш и оставить
 * boot-лоадер). Шрифты и иконки берутся по путям ниже: они в фиксированных
 * местах и не зависят от хэшей сборки.
 *
 * @param {string} html
 * @returns {string[]}
 */
export function extractIndexAssets(html) {
  const text = String(html || '');
  const found = [];
  for (const ref of extractSrcHrefValues(text)) {
    if (!isProdPrecacheUrl(ref)) continue;
    // Сначала отрезаем query/хэш (/assets/a.js?v=2), потом проверяем расширение.
    const path = ref.split('?')[0].split('#')[0];
    if (!isShellAssetRef(path)) continue;
    found.push(path);
  }
  return [...new Set(found)];
}

/**
 * Файлы оболочки фиксированных путей: fallback-документ, манифест, иконки,
 * шрифты первого пейнта и boot-парус.
 */
export const SHELL_BASE_URLS = Object.freeze([
  '/',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
  '/icons/apple-touch-icon.png',
  '/fonts/manrope-latin.woff2',
  '/fonts/manrope-cyrillic.woff2',
  '/fonts/unbounded-cyrillic.woff2',
  '/fonts/unbounded-latin.woff2',
  '/provisions/design-pack/assets/preloader.svg',
]);

/**
 * Полный список precache: сначала точные чанк и CSS из index.html, затем
 * fallback-документ, манифест, иконки и шрифты. Порядок и уникальность важны:
 * имя кэша считается от списка.
 *
 * @param {string} indexHtml
 * @returns {string[]}
 */
export function buildPrecacheList(indexHtml) {
  return [...new Set([...extractIndexAssets(indexHtml), ...SHELL_BASE_URLS])];
}

/**
 * Удалить из списка внешние URL и виртуальные модули Vite (`/@vite/*`,
 * `/src/*`): в прод-сборке их нет, а список собирается и утилитой.
 *
 * @param {string[]} list
 */
export function sanitizePrecacheList(list) {
  return [...new Set((list || []).filter((url) => isProdPrecacheUrl(url)))];
}

/**
 * Какие URL из списка не попали в кэш (для лога установки).
 *
 * @param {Array<{url: string, ok: boolean, reason?: string}>} results
 */
export function failedPrecacheEntries(results) {
  return (results || []).filter((entry) => !entry.ok);
}

/** Запросы того же файла с другим query (`/x.js?v=1`) — тот же precache-файл. */
export function matchesPrecacheUrl(url, precacheUrls) {
  const path = typeof url === 'string' ? url.split(/[?#]/)[0] : '';
  return (precacheUrls || []).includes(path);
}

/** Фолбэк-документ при офлайне: кэшированный index.html. */
export const OFFLINE_FALLBACK_URL = '/';

/**
 * Network-first для документа: сеть → кэш индекса. При офлайне отдаём
 * оболочку для ЛЮБОГО пути, включая никогда не открытый: SPA-роутер сам
 * разберёт адрес. Возвращаем `null`, если в кэше нет индекса (установка не
 * завершилась) — воркер отдаст сетевую ошибку (503 с пояснением), а не
 * «вечный boot-лоадер».
 *
 * @param {Request | string} request
 * @param {{ fetchFn: (request: Request | string) => Promise<Response>,
 *   openCache: (name: string) => Promise<Cache>, cacheName: string,
 *   fallbackUrl?: string }} deps
 * @returns {Promise<Response | null>}
 */
export async function networkFirstNavigation(request, deps) {
  const fallbackUrl = deps.fallbackUrl || OFFLINE_FALLBACK_URL;
  try {
    const response = await deps.fetchFn(request);
    if (response && response.status === 200) {
      const cache = await deps.openCache(deps.cacheName);
      // Обновляем индекс в фоне: только удачный ответ.
      await cache.put(fallbackUrl, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cache = await deps.openCache(deps.cacheName);
    // ignoreVary: записи precache кладутся reload-запросами, и строгий match по
    // Vary их не находит (та же ловушка, что у статики, см. serveAny в sw.js).
    const cached = await cache.match(fallbackUrl, { ignoreSearch: true, ignoreVary: true });
    if (cached) return cached;
    // Последний шанс: любая запись с путём индекса (в т.ч. /index.html).
    const entries = typeof cache.keys === 'function' ? await cache.keys() : [];
    for (const entry of entries) {
      try {
        if (new URL(entry.url).pathname !== '/index.html') continue;
      } catch {
        continue;
      }
      const candidate = await cache.match(entry, { ignoreVary: true });
      if (candidate) return candidate;
    }
    return null;
  }
}

/**
 * Stale-while-revalidate: кэш сразу, обновление — фоном (статика по хэшу
 * неизменна, поэтому «устаревший» ответ = нужный).
 *
 * @param {Request} request
 * @param {{ fetchFn: typeof fetch, openCache: (name: string) => Promise<Cache>,
 *   cacheName: string, waitUntil?: (p: Promise<unknown>) => void }} deps
 */
export async function staleWhileRevalidateAsset(request, deps) {
  const cache = await deps.openCache(deps.cacheName);
  const cached = await cache.match(request);

  const network = deps.fetchFn(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
      return response;
    })
    .catch(() => null);

  if (deps.waitUntil) {
    // Не держим ответ кэша в заложниках у медленной сети.
    deps.waitUntil(network.catch(() => {}));
  }

  if (cached) return cached;
  const fresh = await network;
  if (fresh) return fresh;
  throw new Error('offline and not cached: ' + request.url);
}

/**
 * Network-first для справочных API (поведение прежнее, вынесено сюда ради
 * тестов): удачный ответ кладём в кэш, при офлайне — из кэша, иначе ошибка.
 *
 * @param {Request} request
 * @param {{ fetchFn: typeof fetch, openCache: (name: string) => Promise<Cache>,
 *   apiCacheName: string }} deps
 */
export async function networkFirstApi(request, deps) {
  const cache = await deps.openCache(deps.apiCacheName);
  try {
    const response = await deps.fetchFn(request);
    if (response && response.ok) {
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

/**
 * Вызов по одному файлу: сбой одного не роняет остальные (Promise.allSettled).
 *
 * @param {string[]} urls
 * @param {(url: string) => Promise<unknown>} put
 * @param {(entry: {url: string, ok: boolean, reason?: string}) => void} [onResult]
 */
export async function precacheEach(urls, put, onResult) {
  const results = await Promise.allSettled(
    (urls || []).map(async (url) => {
      await put(url);
      return url;
    }),
  );
  return results.map((result, index) => {
    const entry = result.status === 'fulfilled'
      ? { url: urls[index], ok: true }
      : { url: urls[index], ok: false, reason: String((result.reason && result.reason.message) || result.reason) };
    if (onResult) onResult(entry);
    return entry;
  });
}

/**
 * Собрать API воркера. В воркере вызывается с правилами из swCacheRules.js,
 * в тестах — с тем же namespace. Один код — одно поведение.
 *
 * @param {{ CACHE_NAME: string, API_CACHE_NAME: string,
 *   isBypassed: Function, isCacheableApiRequest: Function, isStaleCache: Function }} rules
 */
export function createPwaSwStrategies(rules) {
  const shellPrefix = rules.CACHE_NAME;
  return {
    CACHE_NAME: shellPrefix,
    API_CACHE_NAME: rules.API_CACHE_NAME,
    SHELL_LOGIC_VERSION,
    SHELL_CACHE_PREFIX: shellPrefix,
    SHELL_BASE_URLS,
    OFFLINE_FALLBACK_URL,
    isBypassed: rules.isBypassed,
    isCacheableApiRequest: rules.isCacheableApiRequest,
    isStaleCache: rules.isStaleCache,
    shellCacheName: (list) => shellCacheName(shellPrefix, list),
    hashString,
    strategyFor,
    isProdPrecacheUrl,
    extractIndexAssets,
    buildPrecacheList,
    sanitizePrecacheList,
    failedPrecacheEntries,
    precacheEach,
    matchesPrecacheUrl,
    networkFirstNavigation,
    staleWhileRevalidateAsset,
    networkFirstApi,
  };
}

