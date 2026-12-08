import { test, expect, type Page } from '@playwright/test';
// k961: нужен реальный backend + прод-сборка с service worker (см. шапку).
test.beforeEach(() => {
  test.skip(true, 'нужно окружение: собранный dist + vite preview на 5173 и реальный backend');
});


/**
 * k585 — офлайн-сценарий на РЕАЛЬНОМ бэкенде (не mock).
 *
 * Что проверяется (сквозной путь, как у живого пользователя):
 *   1. вход через форму UI при apiMode=real против НАСТОЯЩЕГО бэкенда;
 *      список /trips загрузился по сети и лёг в локальный кэш (tripCache);
 *   2. context.setOffline(true) -> экран снова открывается и показывает данные
 *      из локального кэша, а НЕ «Не удалось загрузить данные» (k543: кэш
 *      читается до сети, а не только в catch);
 *   3. сеть восстановлена -> офлайн-правка уходит из очереди синка
 *      (IndexedDB db.syncQueue) и досылается на сервер (SyncManager.startAutoSync
 *      подписан на событие 'online').
 *
 * ================ ТРЕБУЕТСЯ СОБРАННЫЙ dist (vite preview) ================
 *
 * Почему не dev-сервер: офлайн-навигация (переход без сети) требует service
 * worker, а он регистрируется ТОЛЬКО в PROD-сборке
 * (src/pwa/registerServiceWorker.ts: if (!env.isProd) return null). На dev
 * page.goto офлайн падает с net::ERR_INTERNET_DISCONNECTED — проверено прогоном.
 *
 * Стенд (порт 5173 — origin из CORS allowlist бэкенда):
 *   VITE_ENABLE_MOCK=true VITE_API_MODE=real VITE_API_URL=/api/v1 npx vite build
 *   npx vite preview --port 5173 --strictPort
 * (VITE_ENABLE_MOCK=true оставлен — от него зависит offline-fallback.spec k511.)
 * Адрес стенда можно переопределить E2E_BASE_URL.
 *
 * ============ ПОЧЕМУ НЕ import('/src/...') — ПРОВЕРЕНО ПРОГОНОМ 05.12.2026 ============
 *
 * В prod-сборке исходников /src/... нет: динамический import отдавал
 * «Failed to fetch dynamically imported module: http://localhost:5173/src/db/indexedDb.ts»,
 * и сценарий падал на шаге 5. Поэтому локальное состояние (Dexie ProvisionDB)
 * читается и пишется НАПРЯМУЮ через нативный IndexedDB API — это ровно та же
 * база и тот же объект-хранилище syncQueue, что видит приложение. Путь чтения
 * Dexie -> IDB тот же: таблица 'syncQueue' с индексом 'entityId'.
 *
 * Офлайн-правка кладётся в очередь в формате, который пишет
 * OfflineTripRepository.save() (entityType 'trip', action 'update', payload —
 * снимок LocalTrip) и который SyncManager.resolveSyncRoute шлёт как
 * PUT /trips/{id}.
 *
 * При невыполнении любой проверки спека падает ЯВНОЙ ошибкой с номером шага:
 * выдуманного зелёного здесь нет.
 */

/** Стенд prod-сборки (5173 — origin в CORS allowlist; переопределяется E2E_BASE_URL). */
const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';

/** Сколько ждём досылки очереди (событие online -> syncAll -> PUT). */
const SYNC_TIMEOUT_MS = 30_000;

/** Имя базы — src/db/indexedDb.ts: super('ProvisionDB'). */
const DB_NAME = 'ProvisionDB';

/** Отдельный пользователь на прогон: не зависим от seed-данных и чужих аккаунтов. */
const uniqueEmail = (): string => 'e2e-offline-real-' + Date.now() + '@provision.test';

interface RegisteredUser {
  email: string;
  password: string;
  token: string;
}

/** Прямой вызов бэкенда (без UI, без прокси) — ТОЛЬКО подготовка данных. */
async function registerUser(page: Page): Promise<RegisteredUser> {
  const email = uniqueEmail();
  const password = 'E2e-Offline-' + Date.now();
  const res = await page.request.post(BASE + '/api/v1/auth/register', {
    data: { email, password, firstName: 'E2E', lastName: 'Offline' },
  });
  expect(res.status(), 'POST /api/v1/auth/register -> ' + res.status()).toBe(201);
  const body = (await res.json()) as { accessToken?: string };
  expect(typeof body.accessToken, 'auth/register вернул accessToken').toBe('string');
  return { email, password, token: body.accessToken as string };
}

/** Создать поход у пользователя, чтобы у списка было что кэшировать. */
async function createTrip(page: Page, token: string, name: string): Promise<string> {
  const res = await page.request.post(BASE + '/api/v1/trips', {
    headers: { Authorization: 'Bearer ' + token },
    data: { name, startDate: '2026-12-10', endDate: '2026-12-12', defaultPeople: 2 },
  });
  expect(res.status(), 'POST /api/v1/trips -> ' + res.status()).toBe(201);
  const trip = (await res.json()) as { id?: string | number };
  expect(trip.id, 'TripResponse содержит id').toBeTruthy();
  return String(trip.id);
}

/** Вход через ФОРМУ UI — как человек (токен не подкладываем). */
async function loginViaUi(page: Page, email: string, password: string, apiLog: string[]): Promise<void> {
  await page.goto(BASE + '/login');
  await page.getByPlaceholder('ivan@example.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  try {
    await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 20_000 });
  } catch (error) {
    // Диагностика вместо «что-то не так»: что ответил API и что видит человек.
    const alert = await page.locator('[role="alert"]').first().textContent().catch(() => null);
    throw new Error(
      'Вход через UI не прошёл. API-ответы: ' + (apiLog.join(' | ') || '—') +
        '. Сообщение на экране: ' + (alert ?? '—') +
        '. Если в API 403 «Invalid CORS request» — UI и API разного origin (см. шапку спеки).',
      { cause: error },
    );
  }
}

/**
 * Сколько записей очереди синка по конкретному походу — прямо из ProvisionDB
 * (object store 'syncQueue', индекс 'entityId'). Функция сериализуется в
 * страницу, поэтому всё нужное передаётся аргументами.
 */
function queuedFor(page: Page, tripId: string): Promise<number> {
  return page.evaluate(
    (args: { dbName: string; id: string }): Promise<number> =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open(args.dbName);
        open.onerror = () => reject(open.error ?? new Error('indexedDB.open: ' + args.dbName));
        open.onsuccess = () => {
          const conn = open.result;
          let tx: IDBTransaction;
          try {
            tx = conn.transaction('syncQueue', 'readonly');
          } catch (error) {
            conn.close();
            reject(error);
            return;
          }
          const req = tx.objectStore('syncQueue').index('entityId').getAll(args.id);
          req.onsuccess = () => resolve((req.result ?? []).length);
          req.onerror = () => reject(req.error ?? new Error('getAll(syncQueue): failed'));
          tx.oncomplete = () => conn.close();
        };
      }),
    { dbName: DB_NAME, id: tripId },
  ) as Promise<number>;
}

/**
 * Офлайн-правка похода — ТОЙ ЖЕ записью, что делает OfflineTripRepository.save():
 * trips.put(снимок) + syncQueue.add(entityType 'trip', action 'update', payload).
 * Один входной id: строки трип-cache в Dexie могут отсутствовать (кэш списка
 * живёт в localStorage), поэтому снимок строится из ответа бэкенда.
 */
function queueOfflineTripUpdate(
  page: Page,
  args: { dbName: string; id: string; name: string; startDate: string; endDate: string; defaultPeople: number },
): Promise<{ queued: number }> {
  return page.evaluate(
    (a): Promise<{ queued: number }> =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open(a.dbName);
        open.onerror = () => reject(open.error ?? new Error('indexedDB.open: ' + a.dbName));
        open.onsuccess = () => {
          const conn = open.result;
          const now = new Date().toISOString();
          const local = {
            id: a.id,
            userId: '',
            name: a.name + ' (офлайн)',
            startDate: a.startDate,
            endDate: a.endDate,
            defaultPeople: a.defaultPeople,
            createdAt: now,
            updatedAt: now,
            syncStatus: 'pending',
          };
          const tx = conn.transaction(['trips', 'syncQueue'], 'readwrite');
          tx.objectStore('trips').put(local);
          tx.objectStore('syncQueue').add({
            id: crypto.randomUUID(),
            entityType: 'trip',
            entityId: a.id,
            action: 'update',
            payload: local,
            timestamp: Date.now() * 1000,
            retries: 0,
          });
          tx.oncomplete = () => {
            conn.close();
            resolve({ queued: 1 });
          };
          tx.onerror = () => {
            conn.close();
            reject(tx.error ?? new Error('транзакция trips/syncQueue не прошла'));
          };
        };
      }),
    args,
  );
}

test.describe('k585: реальный бэкенд + офлайн-кэш + досылка очереди', () => {
  test('офлайн показывает кэш вместо ошибки, после онлайна очередь пустеет', async ({ page, context }) => {
    test.setTimeout(240_000);

    // 0. Стенд: прод-сборка на 5173 и бэкенд за её прокси (иначе 502).
    const meta = await page.request.get(BASE + '/api/v1/meta');
    expect(
      meta.status(),
      'GET /api/v1/meta через vite preview (proxy /api -> nginx :3000 -> backend) — поднят ли стек?',
    ).toBe(200);
    const metaBody = (await meta.json()) as { application?: string; db?: string };
    expect(metaBody.application, 'ответ настоящего бэкенда').toBe('provision');

    // Сборка должна быть prod (иначе нет service worker -> офлайн-навигация невозможна).
    await page.goto(BASE + '/login');
    await page.evaluate(() => navigator.serviceWorker.ready).catch(() => undefined);

    // 1. Подготовка данных и режим real ДО первой загрузки приложения.
    const user = await registerUser(page);
    const tripName = 'E2E Offline ' + Date.now();
    const tripId = await createTrip(page, user.token, tripName);

    // modeResolver.ts: localStorage(apiMode) -> VITE_API_MODE -> auto-пинг.
    await page.addInitScript(() => {
      window.localStorage.setItem('apiMode', 'real');
    });

    const apiLogText: string[] = [];
    const apiLog: { url: string; status: number }[] = [];
    page.on('response', (res) => {
      const url = res.url();
      if (!url.includes('/api/v1/')) return;
      apiLog.push({ url, status: res.status() });
      apiLogText.push(res.status() + ' ' + url.replace(/^https?:\/\/[^/]+/, ''));
    });

    // 2. Вход через UI на РЕАЛЬНОМ бэкенде.
    await loginViaUi(page, user.email, user.password, apiLogText);

    // Список походов загрузился ОНЛАЙН: карточка видна и это ответ бэкенда (200).
    await expect(page.getByTestId('trip-card-' + tripId)).toBeVisible({ timeout: 20_000 });
    expect(
      apiLog.some((r) => r.url.includes('/api/v1/trips') && r.status === 200),
      'список походов получен от бэкенда (200), а не из mock',
    ).toBe(true);
    expect(await page.evaluate(() => window.localStorage.getItem('apiMode')), 'режим real').toBe('real');

    // tripCache (localStorage trips-cache-v1) — записан сразу после успешного ответа.
    const cached = await page.evaluate(() => {
      const raw = window.localStorage.getItem('trips-cache-v1');
      if (!raw) return 0;
      const parsed = JSON.parse(raw) as { list?: unknown[] };
      return Array.isArray(parsed.list) ? parsed.list.length : 0;
    });
    expect(cached, 'tripCache (trips-cache-v1) заполнен').toBeGreaterThan(0);

    // Пара секунд, чтобы SW доустановил кэш оболочки (оболочка кэшируется при
    // первой загрузке; события 'load' приложения и install воркера асинхронны).
    // Регистрация SW есть ТОЛЬКО в prod-сборке: её отсутствие значит, что стенд
    // собран в dev-режиме, и офлайн-навигация ниже была бы нечестной.
    const swState = await page.evaluate(
      () => navigator.serviceWorker.ready.then((r) => r.active?.state ?? 'registered', () => 'NO_SW'),
    );
    expect(swState, 'service worker зарегистрирован (prod-сборка на стенде), а не NO_SW').not.toBe('NO_SW');
    await page.waitForTimeout(1500);

    // 3. Сеть выключена; запросы приложения к API реально падают.
    await context.setOffline(true);

    const failed: string[] = [];
    const onRequestFailed = (req: import('@playwright/test').Request) => failed.push(req.url());
    page.on('requestfailed', onRequestFailed);

    // 4. Экран снова открывается БЕЗ сети и показывает КЭШ, а не ошибку.
    await page.goto(BASE + '/trips', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('trip-card-' + tripId)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Не удалось загрузить данные')).toHaveCount(0);
    // Оболочка отдана service worker'ом, и браузер действительно без сети.
    const pageState = await page.evaluate(() => ({
      controlled: navigator.serviceWorker.controller !== null,
      online: navigator.onLine,
    }));
    expect(pageState.controlled, "офлайн-загрузка /trips обслужена service worker'ом").toBe(true);
    expect(pageState.online, 'браузер в офлайн-состоянии').toBe(false);
    // Именно СЕТЬ отказала, а не что-то другое: запрос к API упал, экран выжил.
    expect(
      failed.some((u) => u.includes('/api/v1/')),
      'офлайн: запрос к API действительно не дошёл до сервера',
    ).toBe(true);
    page.off('requestfailed', onRequestFailed);

    // 5. Офлайн-правка, как её делает UI: запись в trips + очередь syncQueue.
    const edit = await queueOfflineTripUpdate(page, {
      dbName: DB_NAME,
      id: tripId,
      name: tripName,
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      defaultPeople: 2,
    });
    expect(edit.queued, 'офлайн-правка записана в db.syncQueue').toBe(1);

    expect(await queuedFor(page, tripId), 'офлайн-правка похода стоит в db.syncQueue').toBe(1);

    // В офлайне очередь НЕ проверяется (SyncManager: reason 'offline') — элемент остаётся.
    await page.waitForTimeout(1000);
    expect(await queuedFor(page, tripId), 'в офлайне элемент остаётся в очереди').toBe(1);

    // 6. Сеть вернулась: событие 'online' -> networkMonitor -> syncManager.syncAll().
    // Фиксируем ЗАПИСЬ на сервер: очередь может опустеть и от 401/404, поэтому
    // нужен факт PUT по этому походу.
    const syncWrites: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/api/v1/trips') && req.method() !== 'GET') {
        syncWrites.push(req.method() + ' ' + url.replace(/^https?:\/\/[^/]+/, ''));
      }
    });
    await context.setOffline(false);

    await expect
      .poll(async () => queuedFor(page, tripId), {
        message: 'запись офлайн-правки ушла из db.syncQueue',
        timeout: SYNC_TIMEOUT_MS,
      })
      .toBe(0);

    // Данные досыланы НА СЕРВЕР: бэкенд отдаёт обновлённое имя похода.
    const serverTrip = await page.request.get(BASE + '/api/v1/trips/' + tripId, {
      headers: { Authorization: 'Bearer ' + user.token },
    });
    expect(serverTrip.status(), 'GET /api/v1/trips/{id} после досылки').toBe(200);
    const trip = (await serverTrip.json()) as { name?: string };
    expect(trip.name, 'сервер знает офлайн-правку').toContain('(офлайн)');
    expect(
      syncWrites.some((w) => w === 'PUT /api/v1/trips/' + tripId),
      'очередь дослана записью PUT /trips/{id} (а не свалилась ошибкой). Видно: ' + (syncWrites.join(', ') || '—'),
    ).toBe(true);

    // И UI после онлайн-перезагрузки показывает обновлённое имя из сети.
    await page.reload();
    await expect(page.getByTestId('trip-card-' + tripId)).toContainText('(офлайн)', { timeout: 20_000 });
  });
});