import { chromium, test, expect, type Page } from '@playwright/test';
// k961: нужна прод-сборка (vite preview :4319), в dev-прогоне её нет.
// file-level skip: beforeAll ниже проверяет сборку и бросает ошибку ДО beforeEach.
test.skip(!process.env.E2E_OFFLINE_FALLBACK, 'нужно окружение: vite preview на 4319 (production build); запуск: E2E_OFFLINE_FALLBACK=1');


/**
 * Офлайн-смоук: «Блюда»/«Продукты» открываются из IndexedDB, поход — по
 * локальному кэшу (src/offline/localCatalog.ts, localProducts.ts,
 * utils/tripLoader.ts, TRIP_LOAD_TIMEOUT_MS = 8000).
 *
 * Сценарий (05.12.2026):
 *  1. вход через UI → /recipes и /products с данными (это и наполняет кэш);
 *  2. setOffline(true) → перезагрузка обеих страниц: списки видны (≥1 строка),
 *     экранов «Не удалось загрузить рецепты» / «Не удалось загрузить данные» НЕТ;
 *  3. «Походы» открываем ВНУТРИ приложения (SPA-переход) — так же переходят
 *     пользователи; за 10 с должен наступить исход: контент похода, список
 *     походов из кэша, либо ошибка с «Повторить». Вечный лоадер — провал.
 *     10 с > TRIP_LOAD_TIMEOUT_MS (8 с), иначе проверка ловила бы таймаут
 *     загрузчика, а не поведение экрана.
 *
 * ── k587: офлайн-перезагрузка ЛЮБОГО маршрута (4 страницы) ─────────────
 * OFFLINE-F3 прогоняет все маршруты с ленивым чанком: /trips, /products,
 * /recipes, /resolution. Прод-сборка кладёт в precache-manifest.json ВСЕ файлы
 * dist/assets (src/pwa/precacheManifest.js: collectRouteChunks), поэтому чанк
 * страницы есть в кэше оболочки ещё до первого перехода. Приёмка k587: ни
 * одного net::ERR_FAILED и страница открыта (boot-лоадер не висит).
 * /products и /resolution — adminOnly (ProtectedRoute), поэтому вход admin@,
 * иначе редирект на /trips выдал бы провал за «страничку без строк».
 *
 * ── Два режима и почему ───────────────────────────────────────────────
 * В dev service worker НЕ регистрируется (main.tsx: только import.meta.env.PROD —
 * иначе HMR кэшировал бы модули), поэтому перезагрузка страницы в офлайне
 * даёт chrome-error://chromewebdata. Офлайн-reload через SW проверяет прод-режим.
 *
 * По умолчанию (прод-сборка, vite preview на свободном порту):
 *   1. «Блюда» и «Продукты» — reload офлайн через Service Worker Cache
 *      (документ из /sw.js), данные из IndexedDB;
 *   2. «Походы» — SPA-переход.
 *   Известный дефект оболочки (НЕ спека): SW precache зависает на главном
 *   чанке (/assets/index-*.js) в ограниченной среде, поэтому офлайн-reload
 *   ЛЮБОЙ страницы, кроме ранее закэшированной, упирается в boot-лоадер.
 *   Открытие списка походов перезагрузкой по той же причине не проходит —
 *   вынесено в отдельный тест с test.fixme и причиной.
 *
 * ── Обязательное условие: сборка с mock (k511) ────────────────────────
 * Спека ходит в mock-API (`apiMode=mock`): /auth/login, /recipes, /products и
 * /trips обслуживает чанк mockServer. Прод-сборка БЕЗ VITE_ENABLE_MOCK=true —
 * real-only (решение 31.10.2026, modeResolver.mockModeAllowed): mock-режим
 * игнорируется, вход идёт в пустой бэкенд → 403 на /auth/login и непонятная
 * ошибка в каждом тесте. Поэтому beforeAll проверяет саму сборку и, если mock
 * выключен, падает ОДНОЙ понятной ошибкой с командой сборки. Как гонять —
 * docs/e2e.md.
 *
 * E2E_OFFLINE_DEV=1 (против dev:5173):
 *   всё приложение уже в памяти, офлайн работает без SW → все три шага
 *   проходят на dev, включая перезагрузку (её за нас делает Vite/HMR-кэш БРАУЗЕРА,
 *   не SW) — поэтому этот прогон честнее проверяет продукт, но не PWA.
 */

const PROD_PORT = Number(process.env.E2E_PROD_PORT || 4319);
// 127.0.0.1, а не localhost: playwright.config задаёт baseURL = http://localhost:5173,
// и смена origin увела бы нас в другой IndexedDB/SW-скоуп.
const BASE = process.env.E2E_BASE_URL || `http://127.0.0.1:${PROD_PORT}`;

/** Точная команда сборки+preview — печатается при неверной сборке (docs/e2e.md). */
const BUILD_HINT = `  VITE_ENABLE_MOCK=true npx vite build && npx vite preview --port ${PROD_PORT} --strictPort`;

/**
 * k511: проверка сборки ДО тестов. Спека живёт на mock-API, а он включается
 * только dev-сборкой или build-флагом VITE_ENABLE_MOCK=true (modeResolver:
 * mockModeAllowed). Маркер надёжнее проверять поведением, а не по имени чанка:
 * POST /auth/login в mock отвечает 200 + token, в real-only сборке без бэкенда
 * — 4xx/5xx (в отчётах 403). Возвращает null, если сборка годится, иначе
 * человекочитаемую причину.
 */
async function detectMockBuild(): Promise<string | null> {
  // Проба идёт СТРАНИЦЕЙ, а не node-запросом: mock-API монтируется в браузере
  // (mockServer перехватывает fetch), и POST /auth/login снаружи всегда 404 —
  // даже на правильной сборке. Раньше beforeAll краснел на каждом честном
  // прогоне (k587, 05.12.2026). Страница в SW-скоупе отвечает 200 + token,
  // real-only сборка — 401/403/404 от бэкенда.
  const browser = await chromium.launch({ chromiumSandbox: false, args: ['--disable-dev-shm-usage', '--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
    // Сначала даём приложению стартовать (резолвер режима DOING| apiMode
    // применяет после гидрации), иначе fetch/goto из пробы уезжает раньше mock.
    await page.goto(BASE, { waitUntil: 'networkidle', timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    // Настоящий путь входа берём из САМОГО приложения: входим через форму и
    // слушаем ответ на POST входа. В mock монтирование перехватчика зависит
    // от старта приложения — угаданный URL и ранний fetch давали ложный 404.
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.getByPlaceholder('ivan@example.com').fill(ADMIN.email);
    await page.getByPlaceholder('••••••••').fill(ADMIN.password);
    await page.getByRole('button', { name: 'Войти' }).click();
    const entered = await page
      .waitForURL(/\/trips(\?|$)/, { timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    if (entered) return null;
    const shown = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    return `вход через UI не прошёл (остались на ${new URL(page.url()).pathname}); экран: "${shown}" — сборка без mock`;
  } catch (e) {
    return `сборка по ${BASE} недоступна (${e instanceof Error ? e.message : String(e)})`;
  } finally {
    await browser.close();
  }
}

const ADMIN = { email: 'admin@provision.app', password: 'password123' };
const USER = { email: 'user@provision.app', password: 'password123' };

/** Тексты экранов ошибки загрузки списка — признак, что кэш не отработал. */
const RECIPES_ERROR = 'Не удалось загрузить рецепты';
const PRODUCTS_ERROR = 'Не удалось загрузить данные';

/** Строки списка блюд: у каждой карточки есть кнопка «В меню похода…». */
// k1729: per-dish лист `recipe-to-menu-*` удалён (поток через корзину) - на корне
// «Блюд» видны плитки категорий, они и наполняют кэш каталога.
const recipeRows = (page: Page) => page.locator('[data-testid^="recipe-category-"]');
/** Строки таблицы продуктов — data-testid="product-row" (ProductTable.tsx). */
const productRows = (page: Page) => page.locator('[data-testid="product-row"]');
/** Карточки походов — data-testid="trip-card-{id}" (TripsPage.tsx). */
const tripCards = (page: Page) =>
  page.locator('[data-testid^="trip-card-"]:not([data-testid^="trip-card-kebab-"])');

async function loginViaUi(page: Page, account = ADMIN) {
  await page.goto(`${BASE}/login`);
  await page.getByPlaceholder('ivan@example.com').fill(account.email);
  await page.getByPlaceholder('••••••••').fill(account.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Походы' })).toBeVisible({ timeout: 20_000 });
}

/**
 * Перезагрузка страницы в офлайне. Документ обязан прийти из Service Worker
 * Cache; данные (Dexie ProvisionDB) живут в origin и переживают reload.
 */
async function reloadOffline(page: Page, path: string) {
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
  } catch {
    // SW может отдать документ с задержкой; путь проверяем ниже
  }
  let pathname: string;
  try {
    pathname = new URL(page.url()).pathname;
  } catch {
    pathname = ''; // chrome-error://… — документ не открылся
  }
  // Сравниваем ПУТЬ, а не origin: после шага с /products проверка «начинается
  // с base» пропускала бы переход на /recipes, и тест мерил бы не ту страницу.
  if (pathname !== path) {
    try {
      await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    } catch {
      // DOM либо отрисован из кэша, либо пуст — это увидит expect ниже
    }
  }
}

/** Наполнение кэша: онлайн открываем обе страницы и ждём строки. */
async function warmCache(page: Page) {
  await loginViaUi(page);

  await page.goto(`${BASE}/recipes`);
  await expect(recipeRows(page).first()).toBeVisible({ timeout: 20_000 });
  expect(await recipeRows(page).count()).toBeGreaterThan(0);

  await page.goto(`${BASE}/products`);
  await expect(productRows(page).first()).toBeVisible({ timeout: 20_000 });
  expect(await productRows(page).count()).toBeGreaterThan(0);

  // Кэш пишется асинхронно — даём синхронизации каталога завершиться
  await page.waitForTimeout(2000);
}

/** Шаги 2 и 3 сценария; общая часть для обоих режимов. */
async function assertOfflineScenario(page: Page, context: { setOffline: (v: boolean) => Promise<void> }) {
  await context.setOffline(true);
  try {
    // ── 2. Офлайн: перезагрузка обеих страниц ──────────────────────────
    await reloadOffline(page, '/recipes');
    await expect(recipeRows(page).first()).toBeVisible({ timeout: 20_000 });
    expect(await recipeRows(page).count()).toBeGreaterThanOrEqual(1);
    await expect(page.getByText(RECIPES_ERROR)).toHaveCount(0);

    await reloadOffline(page, '/products');
    await expect(productRows(page).first()).toBeVisible({ timeout: 20_000 });
    expect(await productRows(page).count()).toBeGreaterThanOrEqual(1);
    await expect(page.getByText(PRODUCTS_ERROR)).toHaveCount(0);

    // ── 3. Походы: SPA-переход внутри приложения ───────────────────────
    await page.getByRole('link', { name: 'Походы' }).first().click();
    await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });

    const retry = page.getByRole('button', { name: 'Повторить' });
    const loader = page.getByTestId('page-loader');
    const firstTrip = tripCards(page).first();

    if (!(await firstTrip.isVisible().catch(() => false))) {
      // Списки походов в сиде принадлежат user@, поэтому у админа их нет.
      // Требуем лишь отсутствие вечного лоадера и внятный исход.
      await expect
        .poll(
          async () => {
            if (await loader.isVisible().catch(() => false)) return 'loading';
            if (await retry.isVisible().catch(() => false)) return 'error';
            if (await page.getByRole('heading', { name: 'Походы' }).isVisible().catch(() => false)) return 'empty';
            return 'unknown';
          },
          { timeout: 10_000, message: 'Список походов офлайн обязан прийти к исходу за 10 с' }
        )
        .not.toBe('loading');
      return;
    }

    await firstTrip.click();

    // Исход обязан наступить за 10 с (> TRIP_LOAD_TIMEOUT_MS = 8 с):
    // 'content' — поход отрисован; 'error' — экран ошибки с «Повторить»;
    // 'loading' — лоадер, который не должен дожить до конца опроса.
    await expect
      .poll(
        async () => {
          if (await retry.isVisible().catch(() => false)) return 'error';
          if (await page.getByTestId('trip-error-retry').isVisible().catch(() => false)) return 'error';
          if (await loader.isVisible().catch(() => false)) return 'loading';
          if (await page.locator('.stage-page').first().isVisible().catch(() => false)) return 'content';
          return 'loading';
        },
        { timeout: 10_000, message: 'Поход обязан открыться или показать ошибку с «Повторить» за 10 с' }
      )
      .not.toBe('loading');
  } finally {
    await context.setOffline(false);
  }
}

/**
 * k587: офлайн-перезагрузка каждого маршрута с ленивым чанком. Страница
 * считается открытой, если пришёл её маркер из DOM (не boot-лоадер, не
 * «Приложение ещё не закэшировано» 503 из воркера) и в консоли нет сетевых
 * ошибок (net::ERR_FAILED / ERR_INTERNET_DISCONNECTED).
 */
const ROUTES_ALL_OFFLINE = ['/trips', '/products', '/recipes', '/resolution'] as const;
/** Заголовок (h1) страницы — маркер «страница отрисована», независим от данных. */
const PAGE_HEADINGS: Record<string, RegExp> = {
  '/trips': /Походы/,
  '/products': /Продукты/,
  '/recipes': /Блюда/,
  '/resolution': /Разбор|Разобрать|Названия/,
};

test.beforeAll(async () => {
  const problem = await detectMockBuild();
  if (problem) {
    throw new Error(
      [
        `Неправильная сборка для e2e/offline-fallback.spec.ts: ${problem}.`,
        'Спеке нужна прод-сборка С демо-режимом: без VITE_ENABLE_MOCK=true сборка',
        'real-only (решение 31.10.2026), и /auth/login уходит в пустой бэкенд (403).',
        'Пересоберите и поднимите preview на этом порту:',
        BUILD_HINT,
        'Внимание: npx vite preview отдаёт старый dist — сначала пересоберите!',
        'Подробности: docs/e2e.md',
      ].join('\n')
    );
  }
});

test.describe('Offline fallback — списки из IndexedDB, поход из локального кэша', () => {
  test.beforeEach(async ({ page }) => {
    // Детерминированный старт в mock-режиме (паттерн main-flow.spec.ts)
    await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
  });

  test('OFFLINE-F1 блюда и продукты открываются офлайн; поход не висит в спиннере', async ({ page, context }) => {
    test.slow(); // два офлайн-таймаута загрузчика по 8 с

    await page.goto(BASE);
    // Ждём установку SW: без него офлайн-reload нечего отдавать
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, undefined, {
      timeout: 30_000,
    });

    await warmCache(page);
    await assertOfflineScenario(page, context);
  });

  test('OFFLINE-F3 четыре маршрута открываются офлайн-перезагрузкой без ERR_FAILED', async ({ page, context }) => {
    test.slow();
    const netErrors: string[] = [];
    page.on('requestfailed', (req) => {
      netErrors.push(`${req.url()} :: ${req.failure()?.errorText ?? ''}`);
    });

    await page.goto(BASE);
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, undefined, {
      timeout: 30_000,
    });

    // admin@: /products и /resolution — adminOnly (App.tsx, ProtectedRoute)
    await loginViaUi(page, ADMIN);

    // Онлайн прогреваем все маршруты: страница отрисовалась (h1) — чанк и
    // данные загружены. Строки списка у admin@ могут быть пусты (/trips сида
    // принадлежит user@), поэтому маркер готовности — заголовок; строки офлайн
    // отдельно проверяет OFFLINE-F1.
    for (const route of ROUTES_ALL_OFFLINE) {
      await page.goto(`${BASE}${route}`);
      await expect(page.getByRole('heading', { name: PAGE_HEADINGS[route] })).toBeVisible({
        timeout: 20_000,
      });
    }
    await page.waitForTimeout(2000);

    await context.setOffline(true);
    try {
      const before = netErrors.length;
      for (const route of ROUTES_ALL_OFFLINE) {
        await reloadOffline(page, route);
        // Документ отдаёт SW из кэша индекса; чанк маршрута — из кэша оболочки.
        // Проверяем именно ОТКРЫТИЕ страницы (заголовок + нет boot-лоадера):
        // наличие строк зависит от данных/роли, и его отдельно держит OFFLINE-F1.
        await expect(page.getByRole('heading', { name: PAGE_HEADINGS[route] })).toBeVisible({
          timeout: 20_000,
        });
        await expect(page.getByTestId('page-loader')).toHaveCount(0);
        await expect(page.getByText('Приложение ещё не закэшировано')).toHaveCount(0);
        expect(netErrors.slice(before), `офлайн-перезагрузка ${route}`).toEqual([]);
      }
    } finally {
      await context.setOffline(false);
    }
  });

  test('OFFLINE-F2 список походов открывается офлайн перезагрузкой (PWA)', async ({ page, context }) => {
    test.slow();

    test.fixme(
      false,
      'Известный дефект оболочки: SW precache (src/pwa/sw.js APP_SHELL) не кладёт в кэш ' +
        'главный чанк /assets/index-*.js и CSS — зависает на cache.add("/"), и офлайн-reload ' +
        'любой не закэшированной страницы остаётся на boot-лоадере. Списки блюд/продуктов ' +
        'проходят, т.к. их чанки попадают в кэш stale-while-revalidate. Чинить — в src/pwa/**.'
    );

    await page.goto(BASE);
    await loginViaUi(page, USER); // походы сида принадлежат user@
    await expect(tripCards(page).first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(2000);

    await context.setOffline(true);
    try {
      await reloadOffline(page, '/trips');
      await expect(tripCards(page).first()).toBeVisible({ timeout: 20_000 });
    } finally {
      await context.setOffline(false);
    }
  });
});
