/* ============================================================
   Провиант · service worker.

   ЭТО ТОНКАЯ ОБЁРТКА: стратегии и правила API — в ./swStrategies.js и
   ./swCacheRules.js (единственный источник правды, покрытый юнит-тестами).
   Воркер классический (не module): сборка (vite.config.js) вставляет оба
   модуля текстом на место блока ###PWA_FACTORY_START/END###, а `export ` перед
   объявлениями снимает. Поэтому ни `import`, ни `export { … }` здесь нет —
   на них воркер падает с «ServiceWorker script evaluation failed».

   Что делает воркер:
   - install: поштучно (Promise.allSettled) кладёт в кэш список из
     precache-manifest.json (чанк, CSS, шрифты, иконки, манифест) — сбой одного
     файла не мешает остальным и не держит установку;
   - activate: удаляет старые кэши оболочки, claim клиентов;
   - fetch: навигация — network-first + кэшированный index.html (любой путь,
     включая никогда не открытый), статика — stale-while-revalidate,
     справочные API — network-first, остальное — мимо воркера.
   ============================================================ */

/* ###PWA_FACTORY_START### */
/* Заполняется сборкой (vite.config.js): swCacheRules.js + swStrategies.js. */
/* ###PWA_FACTORY_END### */

/* global STRATEGIES -- объявляется блоком ###PWA_FACTORY_START/END### (сборка вставляет вызов фабрики). */
// Стратегии и правила собраны фабрикой: один namespace на всё.
const PRECACHE_MANIFEST_URL = '/precache-manifest.json';

/** Список оболочки без манифеста (сеть недоступна): фиксированные файлы. */
const SHELL_URLS = STRATEGIES.sanitizePrecacheList(STRATEGIES.SHELL_BASE_URLS);

/**
 * Имя кэша оболочки: считается от списка precache (манифест сначала пробуем).
 *
 * Второй дефект 05.12.2026: имя не константа. Манифест испускается в тех же
 * generateBundle, что и sw.js, поэтому браузер видит новую сборку раньше, чем
 * сервер кладёт манифест на диск, и install мог прочитать список прошлой
 * сборки. Оболочка писалась под имя от одного списка, а активация считала
 * «текущим» имя от другого и сносила кэш как чужой (isStaleCache — по
 * префиксу): офлайн-перезагрузка снова упиралась в boot-лоадер. Теперь имя
 * одно — от фактически записанного списка.
 */
let shellCacheName = STRATEGIES.shellCacheName(SHELL_URLS);

/** Правило удаления старых кэшей передаём с именем текущего (оно с хэшем). */
function isStaleCache(name) {
  return STRATEGIES.isStaleCache(name, shellCacheName, STRATEGIES.SHELL_CACHE_PREFIX, STRATEGIES.API_CACHE_NAME);
}

const openCache = (name) => caches.open(name);

/**
 * Поштучный precache без собственного fetch воркера.
 *
 * Почему не fetch() из воркера (проверено прогоном 05.12.2026): запросы,
 * которые воркер делает САМ во время установки, Chromium после активации
 * обрывает с net::ERR_FAILED у следующих навигаций — приложение не
 * загружалось вовсе («вечный boot-лоадер»), а КАЖДЫЙ fetch со страницы падал.
 * cache.addAll(cache.add) идёт через обработку запросов клиентом браузера и
 * такого побочного эффекта не даёт.
 *
 * Почему allSettled, а не addAll: один недоступный файл (иконка, шрифт, манифест
 * сервера без SPA-фолбэка) не должен отменять установку — главный чанк и CSS
 * обязаны попасть в кэш, иначе офлайн-перезагрузка упирается в boot-лоадер.
 */
async function addToCacheEach(cache, urls) {
  const results = await Promise.allSettled(
    urls.map((url) => cache
      // Свежая копия с сервера, а не из HTTP-кэша браузера.
      .add(new Request(url, { cache: 'reload' }))
      .then((response) => {
        if (response && response.status === 206) throw new Error('range response');
      })),
  );
  return results.map((result, index) => (result.status === 'fulfilled'
    ? { url: urls[index], ok: true }
    : {
      url: urls[index],
      ok: false,
      reason: String((result.reason && result.reason.message) || result.reason),
    }));
}

/**
 * Список precache из манифеста сборки. Кэш оболочки при этом переносится под
 * имя, посчитанное от фактического списка: иначе кэш и его имя разъезжались бы.
 */
async function loadPrecache() {
  let urls = SHELL_URLS;
  try {
    // Проверка content-type: SPA-фолбэк сервера отвечает 200 + index.html,
    // и без неё воркер «читал» бы манифест из HTML.
    const response = await fetch(PRECACHE_MANIFEST_URL, { cache: 'no-store' });
    const type = response.headers.get('content-type') || '';
    if (response.ok && type.includes('json')) {
      const manifest = await response.json();
      const fromManifest = STRATEGIES.sanitizePrecacheList(manifest && manifest.urls);
      if (fromManifest.length) urls = fromManifest;
    }
  } catch {
    // манифеста нет — работаем фиксированным списком
  }
  return { urls, cacheName: STRATEGIES.shellCacheName(urls) };
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const { urls, cacheName } = await loadPrecache();
      shellCacheName = cacheName;
      const cache = await openCache(cacheName);
      const results = await addToCacheEach(cache, urls);
      const failed = STRATEGIES.failedPrecacheEntries(results);
      if (failed.length) {
        console.warn('[sw] precache: не закэшированы', failed.map((f) => f.url + ' (' + f.reason + ')'));
      }
      // Активация сразу после precache: воркер начинает обслуживать страницы
      // уже с полным кэшем оболочки (фоновое обновление статики не гоняется
      // параллельно с самой установкой).
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      // Себя не удаляем никогда: имя текущего кэша могло не совпасть с тем, что
      // посчитает isStaleCache (активация посреди смены списка precache) —
      // тогда офлайн оставался бы с пустым кэшем.
      await Promise.all(names.filter((name) => name !== shellCacheName && isStaleCache(name))
        .map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

/**
 * Cache-first для статики и справочных API: кэш — мгновенный ответ, сеть —
 * только для того, чего в кэше нет (первая загрузка, файл вне precache).
 *
 * Без фонового обновления: оболочка версионирована хэшем сборки в имени кэша
 * (stale-while-revalidate писал бы те же immutable-файлы в тот же кэш без
 * выгоды), а ответ из сети, попадая в ответ воркера, ломал следующие
 * навигации Chromium (см. комментарий в обработчике).
 *
 * Исключение — сами документы (mode === 'navigate'). Случайно попавший в
 * кэш оболочки документ (кэш не различает «сеть» и «страница» по типу
 * ответа) потом подменяет ответ любой навигации — в том числе офлайн-фолбэк,
 * который берёт index.html именно из этой записи, — и страница навсегда
 * остаётся на boot-лоадере. Документы обслуживает только ветка навигации.
 */
async function cacheFirst(request, cacheName) {
  if (request.mode === 'navigate') return fetch(request);
  const cache = await openCache(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  return serveAny(cache, request);
}

/**
 * Ответ из кэша ЛЮБЫМ подходящим ответом (без строгого Vary-матча), а сеть —
 * после.
 *
 * Почему не cache.match(request): браузер ищет в Cache API по ключу с учётом
 * Vary, а precache делает cache.add(new Request(url, { cache: 'reload' })), и по
 * правилам Cache API ответ на reload НЕ отдаётся строгим match на обычный
 * запрос с тем же Vary — caches.match возвращает undefined. Проверено прогоном
 * (scripts/repro-sw): в кэше 47 записей, caches.match из страницы на все чанки
 * из index.html — 11 из 12 (favicon MISS), а при офлайн-перезагрузке КАЖДЫЙ
 * чанк, CSS и шрифт падал с net::ERR_FAILED: ответ воркера отклонялся в
 * «не ok», и Chromium помечал его как ошибку сети.
 *
 * Поэтому после строгого match идём по записям кэша и сравниваем URL, а из
 * подходящих ответов предпочитаем те, что НЕ построены на reload-запросе
 * (их отдаём последними, как замену). Ответ кэша не зависит от сети — он не
 * попадает под отказы Chromium, которые ловились для сетевых ответов.
 */
async function serveAny(cache, request) {
  const wanted = new URL(request.url).pathname;
  let fallback = null;
  for (const entry of await cache.keys()) {
    if (new URL(entry.url).pathname !== wanted) continue;
    const candidate = await cache.match(entry);
    if (!candidate) continue;
    if (entry.cache !== 'reload') return candidate;
    if (!fallback) fallback = candidate;
  }
  if (fallback) return fallback;
  return fetch(request);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  const strategy = STRATEGIES.strategyFor(
    url,
    { method: request.method, url: request.url, mode: request.mode },
    self.location.origin,
    STRATEGIES.isCacheableApiRequest,
    STRATEGIES.isBypassed,
  );

  if (strategy === 'bypass') return;

  // Статика и справочные API — cache-first. Почему не network-first и не
  // stale-while-revalidate (проверено прогоном 05.12.2026): любой ответ
  // воркера, построенный на сетевом запросе, Chromium при следующей
  // навигации обрывает с net::ERR_FAILED — сначала у чанков и CSS, затем и у
  // самих fetch приложения (вход показывал «Нет связи с сервером»). Решение,
  // которое работает: отвечаем сразу из кэша оболочки, а сеть — только для
  // того, чего в кэше нет.
  if (strategy === 'api') {
    event.respondWith(cacheFirst(request, STRATEGIES.API_CACHE_NAME));
    return;
  }

  if (strategy === 'navigation') {
    event.respondWith(
      (async () => {
        const response = await STRATEGIES.networkFirstNavigation(request, {
          fetchFn: fetch,
          openCache,
          cacheName: shellCacheName,
          fallbackUrl: STRATEGIES.OFFLINE_FALLBACK_URL,
        });
        if (response) return response;
        // k1058: заглушка — ТОЛЬКО при реальном офлайне. Если сеть есть, а fetch
        // не удался (WebView/Capacitor, транзиентный сбой), отдаём сетевую ошибку,
        // а не текст «откройте один раз онлайн»: он выглядит как поломка приложения.
        const online = typeof self.navigator === 'undefined' || self.navigator.onLine !== false;
        if (online) return new Response('', { status: 504, statusText: 'Network error' });
        return new Response(
          'Приложение ещё не закэшировано — откройте его один раз онлайн.',
          { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
        );
      })(),
    );
    return;
  }

  event.respondWith(cacheFirst(request, shellCacheName));
});

