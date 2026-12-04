/* ============================================================
   Провиант · service worker (BL-28, offline-first-mobile п.7)
   Офлайн-слой поверх локальных данных:
   - оболочка (HTML/статика) — как раньше;
   - СПРАВОЧНЫЕ GET (`/api/v1/recipes`, продукты, категории, каталог) —
     network-first с фолбэком из кэша: при офлайне приложение показывает
     каталог, а не пустые списки;
   - мутации и авторизация — всегда в сеть, никогда из кэша.

   Стратегии:
   - навигация (HTML)  — network-first, при офлайне — оболочка из кэша;
   - статика сборки    — stale-while-revalidate;
   - справочные API    — network-first, при офлайне — кэш;
   - походы и действия — не кэшируются: у них свои правила (Dexie).

   Версия кэша поднимается при изменении логики — старые чистятся в activate.
   Правила «что кэшируем» живут в ./swCacheRules.js и покрыты тестами:
   без этого «этап 3.1» был помечен сделанным, а по факту резал весь /api/.
   ============================================================ */

/* ============================================================
   ВАЖНО: правила встроены ИНЛАЙН, а не импортированы из swCacheRules.js.
   Причина, найденная прогоном: vite.config.js копирует этот файл в dist/sw.js
   БЕЗ обработки, а main.tsx регистрирует его как обычный (не module) worker.
    в классическом service worker — синтаксическая ошибка, воркер не
   стартует, и офлайн сломан целиком. Юнит-тесты этого не ловят: они
   импортируют модуль напрямую.

   Логика дублирует swCacheRules.js, и это ОСОЗНАННЫЙ дубль: там — источник
   правил с тестами (18 проверок), здесь — исполняемая копия для воркера.
   При изменении правил править ОБА места; тест swCacheRules.test.ts
   фиксирует поведение.
   ============================================================ */
const CACHE_NAME = "providant-shell-v2";
const API_CACHE_NAME = "providant-api-v1";

const CACHEABLE_API_PREFIXES = [
  "/api/v1/recipes",
  "/api/v1/admin/ingredients",
  "/api/v1/admin/products",
  "/api/v1/product-categories",
  "/api/v1/prices",
  "/api/v1/catalog",
];
const NEVER_CACHE_PREFIXES = ["/api/v1/auth", "/auth/"];

function isCacheableApiRequest(req, selfOrigin) {
  if (req.method !== "GET") return false;
  let url;
  try { url = new URL(req.url); } catch { return false; }
  if (url.origin !== selfOrigin) return false;
  for (const never of NEVER_CACHE_PREFIXES) {
    if (url.pathname.startsWith(never)) return false;
  }
  return CACHEABLE_API_PREFIXES.some((p) => url.pathname.startsWith(p));
}

function isBypassed(url, request, selfOrigin) {
  if (request.method !== "GET") return true;
  if (url.origin !== selfOrigin) return true;
  if (url.pathname === "/sw.js") return true;
  for (const never of NEVER_CACHE_PREFIXES) {
    if (url.pathname.startsWith(never)) return true;
  }
  if (isCacheableApiRequest(
    { method: request.method, url: request.url, origin: url.origin }, selfOrigin)) {
    return false;
  }
  if (url.pathname.startsWith("/api/")) return true;
  return false;
}

function isStaleCache(name) {
  return name.startsWith("providant-") &&
    name !== CACHE_NAME && name !== API_CACHE_NAME;
}

const CACHE = CACHE_NAME;
const API_CACHE = API_CACHE_NAME;
const OFFLINE_URL = "/";

/** Оболочка: без неё офлайн-запуск не имеет смысла. */
const APP_SHELL = [
  OFFLINE_URL,
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Каждый файл отдельно: отсутствие иконки не должно валить установку.
      await Promise.all(APP_SHELL.map((url) => cache.add(url).catch(() => {})));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter(isStaleCache).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Справочные API: сеть в приоритете, при офлайне — кэш.
  if (isCacheableApiRequest(
    { method: request.method, url: request.url, origin: url.origin },
    self.location.origin
  )) {
    event.respondWith(networkFirstApi(request));
    return;
  }

  if (isBypassed(url, { method: request.method, url: request.url }, self.location.origin)) return;

  // Навигация: сеть в приоритете (свежий index.html → актуальные чанки),
  // офлайн — отдаём оболочку, SPA-роутер сам разберёт путь.
  if (request.mode === "navigate") {
    event.respondWith(networkFirstShell(request));
    return;
  }

  // Статика сборки: мгновенный ответ из кэша + фоновое обновление.
  event.respondWith(staleWhileRevalidate(request));
});

async function networkFirstApi(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    // Кэшируем только удачные ответы: 500/401 не должны стать «офлайн-данными».
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

async function networkFirstShell(request) {
  try {
    return await fetch(request);
  } catch (err) {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(OFFLINE_URL);
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  const result = cached || (await network);
  if (result) return result;
  throw new Error("offline and not cached");
}
