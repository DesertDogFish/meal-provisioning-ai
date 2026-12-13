import { describe, it, expect, vi } from 'vitest';

import { swCacheRules as rules } from './swCacheRules';
import { createPwaSwStrategies } from './swStrategies';

/**
 * Задача 05.12.2026 «офлайн-перезагрузка любой страницы».
 *
 * Дефект: precache оболочки не доезжал до главного чанка /assets/index-*.js, и
 * офлайн-перезагрузка ЛЮБОЙ не закэшированной страницы навсегда оставалась на
 * boot-лоадере. Поэтому проверяем ровно три вещи:
 *  1. в precache попадает главный чанк из index.html (и он кладётся поштучно,
 *     сбой одного файла не отменяет остальные);
 *  2. навигация офлайн отдаёт кэшированный индекс для ЛЮБОГО пути;
 *  3. имена кэшей меняются от состава precache, старые — на удаление.
 *
 * Воркер получает API через фабрику createPwaSwStrategies(rules): так один и тот
 * же код исполняется и в тестах, и в классическом service worker (без module).
 */
const S = createPwaSwStrategies(rules);

const ORIGIN = 'https://app.local';

const INDEX_HTML = [
  '<!doctype html><html><head>',
  '<link rel="icon" type="image/svg+xml" href="/src/assets/favicon.svg">',
  '<link rel="manifest" href="/manifest.json">',
  '<link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/manrope-latin.woff2">',
  '<link rel="stylesheet" crossorigin href="/assets/index-D5uiFGuA.css">',
  '<script type="module" crossorigin src="/assets/index-D5uiFGuA.js"></script>',
  '</head><body><div id="root">',
  '<img src="/provisions/design-pack/assets/preloader.svg">',
  '</div></body></html>',
].join('\n');

const req = (path: string, method = 'GET', mode = 'cors') => ({ method, url: new URL(path, ORIGIN).toString(), mode });

const strategy = (path: string, mode = 'cors', method = 'GET') =>
  S.strategyFor(new URL(path, ORIGIN), req(path, method, mode), ORIGIN, rules.isCacheableApiRequest, rules.isBypassed);

/** Мини-фейк Cache для стратегий (только то, что нужно воркеру). */
function fakeCache() {
  const store = new Map<string, Response>();
  return {
    store,
    put: vi.fn(async (request: Request | string, response: Response) => {
      store.set(typeof request === 'string' ? request : request.url, response);
    }),
    match: vi.fn(async (request: Request | string) => store.get(typeof request === 'string' ? request : request.url)),
    // k1058: strategy ищет запасной ключ /index.html, поэтому фейку нужны keys().
    keys: vi.fn(async () => [...store.keys()].map((url) => new Request(new URL(url, 'https://localhost')))),
  };
}

describe('фабрика воркера', () => {
  it('имена кэшей совпадают с swCacheRules (иначе воркер чистит чужое)', () => {
    expect(S.CACHE_NAME).toBe(rules.CACHE_NAME);
    expect(S.API_CACHE_NAME).toBe(rules.API_CACHE_NAME);
  });

  it('правила API — те же функции, что в swCacheRules', () => {
    expect(S.isCacheableApiRequest).toBe(rules.isCacheableApiRequest);
    expect(S.isBypassed).toBe(rules.isBypassed);
    expect(S.isStaleCache).toBe(rules.isStaleCache);
  });

  it('отдаёт все стратегии, которые зовёт sw.js', () => {
    const api = S as unknown as Record<string, unknown>;
    for (const key of [
      'precacheEach',
      'failedPrecacheEntries',
      'networkFirstNavigation',
      'networkFirstApi',
      'staleWhileRevalidateAsset',
      'strategyFor',
      'sanitizePrecacheList',
      'buildPrecacheList',
      'shellCacheName',
      'isProdPrecacheUrl',
    ]) {
      expect(typeof api[key], key).toBe('function');
    }
  });
});

describe('extractIndexAssets — что входит в оболочку', () => {
  it('берёт главный чанк и CSS сборки — без них офлайн = boot-лоадер', () => {
    const assets = S.extractIndexAssets(INDEX_HTML);
    expect(assets).toContain('/assets/index-D5uiFGuA.js');
    expect(assets).toContain('/assets/index-D5uiFGuA.css');
  });

  it('не тащит исходник Vite (/src/assets/favicon.svg): в dist такого файла нет', () => {
    expect(S.extractIndexAssets(INDEX_HTML)).not.toContain('/src/assets/favicon.svg');
  });

  it('шрифты и парус — в фиксированном списке оболочки (не зависят от хэшей)', () => {
    expect(S.SHELL_BASE_URLS).toContain('/fonts/manrope-latin.woff2');
    expect(S.SHELL_BASE_URLS).toContain('/fonts/manrope-cyrillic.woff2');
    expect(S.SHELL_BASE_URLS).toContain('/provisions/design-pack/assets/preloader.svg');
  });

  it('не дублирует одинаковые ссылки', () => {
    const assets = S.extractIndexAssets(INDEX_HTML + INDEX_HTML);
    expect(assets.filter((u) => u === '/assets/index-D5uiFGuA.js')).toHaveLength(1);
  });

  it('отрезает query у ссылок', () => {
    const html = '<script type="module" src="/assets/a-123.js?v=2"></script>';
    // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag.unknown-value-with-script-tag -- html - фикстура теста, не пользовательский ввод
    expect(S.extractIndexAssets(html)).toEqual(['/assets/a-123.js']);
  });

  it('не путает as="font" у preload с адресом (регресс на «asrc»)', () => {
    const html = '<link rel="preload" as="font" href="/fonts/x.woff2"><script src="/assets/i.js"></script>';
    // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag.unknown-value-with-script-tag -- html - фикстура теста, не пользовательский ввод
    expect(S.extractIndexAssets(html)).toEqual(['/assets/i.js']);
  });
});

describe('buildPrecacheList — стратегия precache', () => {
  it('содержит главный чанк, fallback-документ, манифест и иконки', () => {
    const list = S.buildPrecacheList(INDEX_HTML);
    expect(list).toContain('/assets/index-D5uiFGuA.js');
    expect(list).toContain('/assets/index-D5uiFGuA.css');
    for (const base of S.SHELL_BASE_URLS) expect(list).toContain(base);
  });

  it('без index.html всё равно содержит fallback-документ (пустой офлайн невозможен молча)', () => {
    expect(S.buildPrecacheList('')).toEqual([...S.SHELL_BASE_URLS]);
  });

  it('sanitize отбрасывает внешние и виртуальные модули dev-сервера', () => {
    const list = S.sanitizePrecacheList(['/@vite/client', '/src/main.tsx', 'https://cdn/x.js', '/assets/x.js']);
    expect(list).toEqual(['/assets/x.js']);
  });
});

describe('precacheEach — поштучно, сбой не роняет пачку', () => {
  it('404 на иконке не мешает закэшировать главный чанк', async () => {
    const cached: string[] = [];
    const put = async (url: string) => {
      if (url === '/icons/icon-512.png') throw new Error('HTTP 404');
      cached.push(url);
    };
    const list = S.buildPrecacheList(INDEX_HTML);
    const results = await S.precacheEach(list, put);

    expect(cached).toContain('/assets/index-D5uiFGuA.js');
    expect(cached).toHaveLength(list.length - 1);
    expect(results).toHaveLength(list.length);
    expect(S.failedPrecacheEntries(results)).toEqual([
      { url: '/icons/icon-512.png', ok: false, reason: 'HTTP 404' },
    ]);
  });

  it('порядок результатов совпадает с порядком списка', async () => {
    const results = await S.precacheEach(['/a', '/b'], async (u) => u);
    expect(results.map((r) => r.url)).toEqual(['/a', '/b']);
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it('сообщает о каждом файле через onResult (лог установки)', async () => {
    const seen: boolean[] = [];
    await S.precacheEach(['/a', '/b'], async (u) => {
      if (u === '/b') throw new Error('boom');
    }, (entry) => seen.push(entry.ok));
    expect(seen).toEqual([true, false]);
  });
});

describe('shellCacheName — старые кэши чистятся по содержимому сборки', () => {
  it('меняется вместе с главным чанком (новая сборка → новый кэш)', () => {
    const a = S.shellCacheName(['/assets/index-AAAA.js', '/']);
    const b = S.shellCacheName(['/assets/index-BBBB.js', '/']);
    expect(a).not.toBe(b);
    for (const name of [a, b]) expect(name.startsWith('providant-shell-v3-')).toBe(true);
  });

  it('одинаковый список — одинаковое имя (кэш не плодится без повода)', () => {
    expect(S.shellCacheName(['/assets/index-AAAA.js'])).toBe(S.shellCacheName(['/assets/index-AAAA.js']));
  });

  it('hashString детерминирован и это 8 hex', () => {
    expect(S.hashString('abc')).toMatch(/^[0-9a-f]{8}$/);
    expect(S.hashString('abc')).toBe(S.hashString('abc'));
  });

  it('API-кэш не завязан на сборку (справочные данные переживают деплой)', () => {
    expect(S.API_CACHE_NAME).toBe('providant-api-v1');
  });
});

describe('networkFirstNavigation — SPA открывается офлайн по любому пути', () => {
  it('офлайн отдаёт кэшированный индекс для никогда не открытого пути', async () => {
    const cache = fakeCache();
    await cache.put('/', new Response('index', { status: 200 }));
    const fetchFn = vi.fn(async () => { throw new TypeError('Failed to fetch'); });

    const response = await S.networkFirstNavigation(new Request(new URL('/trips/trip-123', ORIGIN)), {
      fetchFn: fetchFn as unknown as typeof fetch,
      openCache: async () => cache as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
    });

    expect(response).not.toBeNull();
    expect(await response!.text()).toBe('index');
  });

  it('нет индекса в кэше — null (решение о заглушке принимает sw.js, а не стратегия)', async () => {
    // Семантика k1058: стратегия честно возвращает null, когда ни сети, ни индекса.
    // sw.js по этому null отдаёт 504 при живой сети и заглушку 503 только офлайн —
    // поэтому «пустого документа» здесь нет.
    const response = await S.networkFirstNavigation('/trips', {
      fetchFn: (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch,
      openCache: async () => fakeCache() as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
    });
    expect(response).toBeNull();
  });

  it('индекс лежит только как /index.html — отдаём его (запасной ключ, не пустая страница)', async () => {
    const cache = fakeCache();
    await cache.put(new Request('https://localhost/index.html'), new Response('index-html', { status: 200 }));
    const response = await S.networkFirstNavigation('/trips', {
      fetchFn: (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch,
      openCache: async () => cache as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
    });
    expect(response).not.toBeNull();
    expect(await response!.text()).toBe('index-html');
  });

  it('онлайн: ответ сети и обновление индекса в кэше', async () => {
    const cache = fakeCache();
    const network = new Response('fresh', { status: 200 });
    const response = await S.networkFirstNavigation('/recipes', {
      fetchFn: (async () => network) as unknown as typeof fetch,
      openCache: async () => cache as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
    });
    expect(await response!.text()).toBe('fresh');
    expect(cache.store.get('/')).toBeDefined();
  });

  it('ошибочный ответ сети (500) не перезаписывает индекс', async () => {
    const cache = fakeCache();
    await cache.put('/', new Response('index', { status: 200 }));
    await S.networkFirstNavigation('/recipes', {
      fetchFn: (async () => new Response('oops', { status: 500 })) as unknown as typeof fetch,
      openCache: async () => cache as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
    });
    expect(await cache.store.get('/')!.text()).toBe('index');
  });
});

describe('staleWhileRevalidateAsset — статика по хэшу', () => {
  it('отдаёт кэш сразу и обновляет его в фоне', async () => {
    const cache = fakeCache();
    const request = new Request(new URL('/assets/index-AAAA.js', ORIGIN));
    await cache.put(request, new Response('cached', { status: 200 }));
    const pending: Promise<unknown>[] = [];

    const response = await S.staleWhileRevalidateAsset(request, {
      fetchFn: (async () => new Response('network', { status: 200 })) as unknown as typeof fetch,
      openCache: async () => cache as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
      waitUntil: (p) => pending.push(p),
    });

    expect(await response.text()).toBe('cached');
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(await cache.store.get(request.url)!.text()).toBe('network');
  });

  it('кэша нет — ответ сети (первый заход на страницу)', async () => {
    const response = await S.staleWhileRevalidateAsset(new Request(new URL('/assets/x.js', ORIGIN)), {
      fetchFn: (async () => new Response('network', { status: 200 })) as unknown as typeof fetch,
      openCache: async () => fakeCache() as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
    });
    expect(await response.text()).toBe('network');
  });

  it('офлайн и кэша нет — понятная ошибка, а не зависший промис', async () => {
    await expect(S.staleWhileRevalidateAsset(new Request(new URL('/assets/x.js', ORIGIN)), {
      fetchFn: (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch,
      openCache: async () => fakeCache() as unknown as Cache,
      cacheName: 'providant-shell-v3-test',
    })).rejects.toThrow(/offline and not cached/);
  });
});

describe('networkFirstApi — поведение справочных API не сломано', () => {
  it('офлайн отдаёт последний удачный ответ', async () => {
    const cache = fakeCache();
    const request = new Request(new URL('/api/v1/recipes', ORIGIN));
    await cache.put(request, new Response('catalog', { status: 200 }));
    const response = await S.networkFirstApi(request, {
      fetchFn: (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch,
      openCache: async () => cache as unknown as Cache,
      apiCacheName: S.API_CACHE_NAME,
    });
    expect(await response.text()).toBe('catalog');
  });

  it('500 не кэшируется и не подменяет данные', async () => {
    const cache = fakeCache();
    const request = new Request(new URL('/api/v1/recipes', ORIGIN));
    const response = await S.networkFirstApi(request, {
      fetchFn: (async () => new Response('err', { status: 500 })) as unknown as typeof fetch,
      openCache: async () => cache as unknown as Cache,
      apiCacheName: S.API_CACHE_NAME,
    });
    expect(response.status).toBe(500);
    expect(cache.store.size).toBe(0);
  });
});

describe('strategyFor — маршрутизация запросов', () => {
  it('документ любого пути — navigation (фолбэк на индекс)', () => {
    expect(strategy('/trips', 'navigate')).toBe('navigation');
    expect(strategy('/never-opened-page', 'navigate')).toBe('navigation');
    expect(strategy('/', 'navigate')).toBe('navigation');
  });

  it('статика сборки — stale-while-revalidate', () => {
    expect(strategy('/assets/index-AAAA.js')).toBe('static');
    expect(strategy('/fonts/manrope-latin.woff2')).toBe('static');
  });

  it('справочный API — network-first с кэшем', () => {
    expect(strategy('/api/v1/recipes')).toBe('api');
  });

  it('походы, авторизация, мутации и sw.js — мимо воркера', () => {
    expect(strategy('/api/v1/trips')).toBe('bypass');
    expect(strategy('/api/v1/auth/login')).toBe('bypass');
    expect(strategy('/api/v1/recipes', 'cors', 'POST')).toBe('bypass');
    expect(strategy('/sw.js')).toBe('bypass');
  });
});

describe('matchesPrecacheUrl', () => {
  it('тот же файл с query считается закэшированным', () => {
    expect(S.matchesPrecacheUrl('/assets/a.js?v=1', ['/assets/a.js'])).toBe(true);
    expect(S.matchesPrecacheUrl('/assets/b.js', ['/assets/a.js'])).toBe(false);
  });
});

