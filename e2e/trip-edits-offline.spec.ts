import { test, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * k1716: офлайн-правка экранов похода → online → применилась ОДИН раз.
 *
 * ЧТО ПРОВЕРЯЕТСЯ (и для чего этот спек):
 *  - клиентская развилка «нет сети»: правка применяется локально мгновенно,
 *    а не ждёт сервер (navigator.onLine + событие offline);
 *  - ровно ОДИН элемент общей очереди SyncQueue на каждую правку
 *    (amountOverride / shopping / checksGrand / priceOverride);
 *  - досылка после online: очередь пустеет, мутация уходит в mock-API;
 *  - контракт mock-API: серверное состояние содержит введённое значение;
 *  - отсутствие повтора: второй forceSync при пустой очереди не шлёт мутаций.
 *
 * ЧЕГО НЕ ПРОВЕРЯЕТСЯ (честно):
 *  - реальный обрыв сети/транспорт: dev без service worker не даёт офлайн-перезагрузки,
 *    поэтому офлайн моделируется `context.setOffline` + явным событием (см. setNetwork);
 *  - service worker и офлайн-reload: для этого нужен prod-стенд (e2e/offline-real.spec.ts);
 *  - серверная идемпотентность: mockServer не читает Idempotency-Key; «один раз»
 *    доказывается отсутствием повторной отправки после опустения очереди;
 *  - 409/конфликты версий и правки с двух устройств: это unit/интерактив (k1717).
 *
 * Изоляция: mock-режим, свой браузерный контекст на каждый тест (свежие
 * ProvisionDB и ProvisionMockDB), по ходу теста создаётся и удаляется Dexie-база
 * контекста. Походы владельца (1, 2) и полигон 37 не используются вообще.
 */

const USER = { email: 'user@provision.app', password: 'password123' }; // сид-походы trip1/trip2
const TRIP = 'trip1';

/** Типы очереди, которые ставит правка экранов похода (src/db/schema.ts:76-79). */
const EDIT_TYPES = new Set(['amountOverride', 'shopping', 'checksGrand', 'priceOverride']);

test.use({ viewport: { width: 390, height: 844 } }); // мобильные ②/④: useIsMobile = max-width 767

test.beforeEach(async ({ page }) => {
  // Детерминированный старт: mock-режим до загрузки бандла (как bought-kill/mock-persistence).
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

async function login(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(USER.email);
  await page.getByPlaceholder('••••••••').fill(USER.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

async function openStage(page: Page, stage: 'shopping' | 'store' | 'checks'): Promise<void> {
  await page.goto(`/trips/${TRIP}?stage=${stage}`);
}

/**
 * Офлайн/онлайн для приложения.
 *
 * `context.setOffline` действительно отключает сеть браузера и меняет
 * navigator.onLine. Событие `offline`/`online` дополнительно рассылается явно:
 * NetworkMonitor принимает решение по событию (src/sync/NetworkMonitor.ts:45-48),
 * а доставка события в headless-браузере не гарантирована. Это симулирует
 * переход сети для приложения, а не проверяет транспорт (см. шапку).
 */
async function setNetwork(page: Page, context: BrowserContext, offline: boolean): Promise<void> {
  await context.setOffline(offline);
  await page.evaluate((off) => window.dispatchEvent(new Event(off ? 'offline' : 'online')), offline);
}

/* ============================ чтение состояния ============================ */

interface QueueRow {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  payload: Record<string, unknown>;
  idempotencyKey?: string;
}

/** Очередь синка прямо из ProvisionDB (нативный IndexedDB API, без import('/src/...')). */
function readQueue(page: Page): Promise<QueueRow[]> {
  return page.evaluate((): Promise<QueueRow[]> => new Promise((resolve, reject) => {
    const open = indexedDB.open('ProvisionDB');
    open.onerror = () => reject(open.error ?? new Error('indexedDB.open: ProvisionDB'));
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
      const req = tx.objectStore('syncQueue').getAll();
      req.onsuccess = () => resolve((req.result ?? []) as QueueRow[]);
      req.onerror = () => reject(req.error ?? new Error('getAll(syncQueue): failed'));
      tx.oncomplete = () => conn.close();
    };
  }));
}

/** Только правки экранов похода: служебные элементы (пометки состава и т.п.) не мешают. */
async function editQueue(page: Page): Promise<QueueRow[]> {
  return (await readQueue(page)).filter((i) => EDIT_TYPES.has(i.entityType));
}

async function editQueueSummary(page: Page): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const item of await editQueue(page)) out[item.entityType] = (out[item.entityType] ?? 0) + 1;
  return out;
}

/** Ждём КОНКРЕТНЫЙ набор правок: enqueue асинхронный, читать один раз нельзя. */
async function expectEditQueue(page: Page, expected: Record<string, number>): Promise<void> {
  await expect
    .poll(() => editQueueSummary(page), { timeout: 20_000, message: 'правки в общей очереди: по одному элементу' })
    .toEqual(expected);
}

/** Ждём, что очередь синка пуста (после online или после предусловия). */
async function expectQueueDrained(page: Page): Promise<void> {
  await expect
    .poll(async () => (await readQueue(page)).length, { timeout: 30_000, message: 'очередь синка пуста' })
    .toBe(0);
}

interface MockTripState {
  id: string;
  amountOverrides?: Record<string, number>;
  checksGrandTotal?: number | null;
}

interface MockState {
  trips: MockTripState[];
  shoppingExcluded: Record<string, string[]>;
  priceOverrides: Record<string, Record<string, { actualPrice?: number }>>;
}

/** Состояние «сервера» (mock) из ProvisionMockDB: документ state/main. */
function readMockState(page: Page): Promise<MockState | null> {
  return page.evaluate((): Promise<MockState | null> => new Promise((resolve) => {
    const open = indexedDB.open('ProvisionMockDB');
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      const conn = open.result;
      let tx: IDBTransaction;
      try {
        tx = conn.transaction('state', 'readonly');
      } catch {
        conn.close();
        resolve(null);
        return;
      }
      const req = tx.objectStore('state').get('main');
      req.onsuccess = () => {
        const row = req.result as { data?: MockState } | undefined;
        resolve(row?.data ?? null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => conn.close();
    };
  }));
}

function readLocal(page: Page, key: string): Promise<string | null> {
  return page.evaluate((k) => localStorage.getItem(k), key);
}

/* ===================== журнал мутаций на границе мока ===================== */

/**
 * Оборачиваем mockServer.handleRequestAsync, чтобы считать МУТАЦИИ, реально
 * дошедшие до «сервера». Это внешнее доказательство «применилась один раз»:
 * журнал приложения (syncJournal) пишет сам SyncManager, а здесь — точка входа
 * API. Скрипт строкой: в e2e-конфиге нет типов для import('/src/...').
 */
async function instrumentMock(page: Page): Promise<void> {
  await page.evaluate(`
    (async () => {
      const mod = await import('/src/api/mockServer.ts');
      const srv = mod.mockServer;
      if (srv.__k1716Wrapped) return;
      const orig = srv.handleRequestAsync.bind(srv);
      window.__mockMutations = [];
      srv.handleRequestAsync = async (method, path, body) => {
        if (method !== 'GET') window.__mockMutations.push(method + ' ' + path);
        return orig(method, path, body);
      };
      srv.__k1716Wrapped = true;
    })()
  `);
}

function readMutations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __mockMutations?: string[] }).__mockMutations ?? []);
}

async function resetMutations(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __mockMutations?: string[] }).__mockMutations = [];
  });
}

/** Явный прогон очереди (k1055): window.__provisionForceSync из src/sync/SyncManager.ts:585. */
function forceSync(page: Page): Promise<{ reason?: string } | null> {
  return page.evaluate(async () => {
    const w = window as unknown as { __provisionForceSync?: () => Promise<unknown> };
    return ((await w.__provisionForceSync?.()) ?? null) as { reason?: string } | null;
  });
}

/* ================================ сценарии ================================ */

test('k1716: ② количество и исключение офлайн → online → по одной мутации', async ({ page, context }) => {
  await login(page);
  await openStage(page, 'shopping');
  await expect(page.getByTestId('m-trip-sostav')).toBeVisible({ timeout: 20_000 });

  const names = (await page.locator('[data-testid="sostav-row"] .sostav-name').allTextContents()).map((n) => n.trim());
  expect(names.length, 'в «Составе» есть строки').toBeGreaterThanOrEqual(2);
  const [name1, name2] = names;

  await instrumentMock(page);
  await setNetwork(page, context, true);
  expect(await page.evaluate(() => navigator.onLine), 'браузер в офлайн-состоянии').toBe(false);

  // ② правка количества: локально сразу, без ожидания сервера.
  await page.getByLabel(`Изменить количество: ${name1}`).click();
  const qtyInput = page.getByLabel(`Количество: ${name1}`);
  await qtyInput.fill('0,2');
  await qtyInput.blur();
  await expect(page.getByLabel(`Изменить количество: ${name1}`)).toContainText('0,2');
  await expect(page.getByLabel(`Сбросить к расчёту: ${name1}`)).toBeVisible();

  // ② исключение: локально сразу.
  await page.getByLabel(`В закупке: ${name2}`).click();
  await expect(page.getByText('убрано из закупки')).toHaveCount(1);

  await expectEditQueue(page, { amountOverride: 1, shopping: 1 });
  const queued = await editQueue(page);
  const amountItem = queued.find((i) => i.entityType === 'amountOverride');
  const shoppingItem = queued.find((i) => i.entityType === 'shopping');
  expect(amountItem, 'элемент очереди amountOverride').toBeTruthy();
  expect(shoppingItem, 'элемент очереди shopping').toBeTruthy();
  const ingredientId = String(amountItem!.entityId.split('/')[1]);
  const excludedIds = ((shoppingItem!.payload.items ?? []) as Array<{ ingredientId: string | number }>)
    .map((i) => String(i.ingredientId));
  expect(excludedIds, 'исключён ровно один продукт').toHaveLength(1);
  // У каждой правки свой ключ идемпотентности (k704) — повтор не склеится с другой правкой.
  expect(amountItem!.idempotencyKey).toBeTruthy();
  expect(shoppingItem!.idempotencyKey).toBeTruthy();
  expect(amountItem!.idempotencyKey).not.toBe(shoppingItem!.idempotencyKey);

  // Локальный стейдж переживает reload до досылки (пишется сразу, синхронно).
  const amountStage = JSON.parse((await readLocal(page, `trip-amount-overrides-${TRIP}`)) ?? '{}');
  expect(amountStage[ingredientId]).toBeCloseTo(0.2, 6);

  // Сеть вернулась: очередь досылается сама.
  await setNetwork(page, context, false);
  await expectQueueDrained(page);

  const mutations = await readMutations(page);
  expect(mutations.filter((m) => m.includes(`/amount-overrides/${ingredientId}`)))
    .toEqual([`PUT /trips/${TRIP}/amount-overrides/${ingredientId}`]);
  expect(mutations.filter((m) => m.includes('/shopping-exclusions')))
    .toEqual([`PUT /trips/${TRIP}/shopping-exclusions`]);

  // «Сервер» получил ровно введённые значения.
  await expect.poll(async () => {
    const state = await readMockState(page);
    const trip = state?.trips.find((t) => t.id === TRIP);
    return { amount: trip?.amountOverrides?.[ingredientId] ?? null, excluded: state?.shoppingExcluded[TRIP] ?? [] };
  }, { timeout: 10_000, message: 'mock-API сохранил правки' }).toEqual({ amount: 0.2, excluded: excludedIds });

  // Повторный forceSync при пустой очереди не шлёт ничего (идемпотентность клиента).
  await resetMutations(page);
  const second = await forceSync(page);
  expect(second?.reason, 'повторный прогон: отправлять нечего').toBe('empty');
  expect(await readMutations(page), 'повторных мутаций нет').toEqual([]);
  expect(await editQueue(page), 'очередь по-прежнему пуста').toEqual([]);

  // После reload значения приходят от «сервера», а не из локального стейджа.
  await page.reload();
  await expect(page.getByTestId('m-trip-sostav')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(`Изменить количество: ${name1}`)).toContainText('0,2');
  await expect(page.getByLabel(`Сбросить к расчёту: ${name1}`)).toBeVisible();
  await expect(page.getByText('убрано из закупки')).toHaveCount(1);
});

test('k1716: ④ общая сумма чека офлайн → online → одна мутация и сумма на сервере', async ({ page, context }) => {
  await login(page);
  await markAllBought(page);
  await openStage(page, 'checks');
  await expect(page.getByTestId('m-trip-checks')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('checks-lock'), 'закупка закрыта: чеки доступны').toHaveCount(0);

  await instrumentMock(page);
  await setNetwork(page, context, true);

  const grand = page.getByLabel('Сумма чека целиком');
  await grand.fill('5000');
  await grand.blur();
  // Локально сумма применена сразу: итог считает её же (один конвейер ②/④/⑤).
  await expect(page.getByTestId('checks-total')).toContainText('5 000');

  await expectEditQueue(page, { checksGrand: 1 });
  const grandStage = JSON.parse((await readLocal(page, `trip-checks-grand-${TRIP}`)) ?? 'null');
  expect(grandStage).toEqual({ value: 5000 });

  await setNetwork(page, context, false);
  await expectQueueDrained(page);

  expect((await readMutations(page)).filter((m) => m.includes('/checks-grand')))
    .toEqual([`PUT /trips/${TRIP}/checks-grand`]);
  await expect.poll(async () => (await readMockState(page))?.trips.find((t) => t.id === TRIP)?.checksGrandTotal ?? null,
    { timeout: 10_000, message: 'mock-API сохранил сумму чека' }).toBe(5000);

  await resetMutations(page);
  expect((await forceSync(page))?.reason, 'повторный прогон: отправлять нечего').toBe('empty');
  expect(await readMutations(page), 'повторных мутаций нет').toEqual([]);

  await page.reload();
  await expect(page.getByTestId('m-trip-checks')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel('Сумма чека целиком')).toHaveValue('5000');
  await expect(page.getByTestId('checks-total')).toContainText('5 000');
});

test('k1716: ④ чек по позиции офлайн → online → одна мутация и чек на сервере', async ({ page, context }) => {
  await login(page);
  await markAllBought(page);
  await openStage(page, 'checks');
  await expect(page.getByTestId('m-trip-checks')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('checks-lock'), 'закупка закрыта: чеки доступны').toHaveCount(0);

  const checkName = (await page.locator('[data-testid="check-row"] .row-name').first().textContent())?.trim();
  expect(checkName, 'в чеках есть строка').toBeTruthy();
  const priceInput = page.getByLabel(`Сумма: ${checkName}`);

  await instrumentMock(page);
  await setNetwork(page, context, true);

  await priceInput.fill('350');
  await priceInput.blur();
  await expect(priceInput).toHaveValue('350');

  await expectEditQueue(page, { priceOverride: 1 });
  const priceItem = (await editQueue(page)).find((i) => i.entityType === 'priceOverride');
  expect(priceItem, 'элемент очереди priceOverride').toBeTruthy();
  const ingredientId = String(priceItem!.entityId.split('/')[1]);

  await setNetwork(page, context, false);
  await expectQueueDrained(page);

  expect((await readMutations(page)).filter((m) => m.includes(`/price-overrides/${ingredientId}`)))
    .toEqual([`PUT /trips/${TRIP}/price-overrides/${ingredientId}`]);
  // Мок нормализует ключ оверрайда ('ing1' → '1', mockTripsPart3.ts:352-353) и хранит
  // ЦЕНУ ЗА ЕДИНИЦУ (total → unit делает приложение), поэтому проверяем запись и
  // положительную цену, а введённую сумму 350 сверяем по UI после reload ниже.
  const overrideKey = ingredientId.replace(/^ing/, '');
  const priceKey = `priceOverrides.${TRIP}.${overrideKey}.actualPrice`;
  await expect.poll(async () => {
    const state = await readMockState(page);
    return state?.priceOverrides[TRIP]?.[overrideKey]?.actualPrice ?? null;
  }, { timeout: 10_000, message: `mock-API сохранил чек по позиции (${priceKey})` }).not.toBeNull();
  const savedUnitPrice = (await readMockState(page))?.priceOverrides[TRIP]?.[overrideKey]?.actualPrice;
  expect(savedUnitPrice, `${priceKey} > 0`).toBeGreaterThan(0);

  await resetMutations(page);
  expect((await forceSync(page))?.reason, 'повторный прогон: отправлять нечего').toBe('empty');
  expect(await readMutations(page), 'повторных мутаций нет').toEqual([]);

  await page.reload();
  await expect(page.getByTestId('m-trip-checks')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel(`Сумма: ${checkName}`)).toHaveValue('350');
});

/** Все позиции «куплены» онлайн: этап ④ разблокирован (как mock-persistence.spec.ts:30-37). */
async function markAllBought(page: Page): Promise<void> {
  await openStage(page, 'store');
  await expect(page.getByTestId('m-trip-shop')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Отметить всё купленным' }).click();
  await page.getByRole('button', { name: 'Отметить всё', exact: true }).click();
  await expect(page.locator('.list-counter')).toHaveText(/(\d+) из \1 куплено/);
  // Отметки уходят своим каналом (tripStaging) + страховочной записью в очередь:
  // до офлайна очередь должна быть пуста, иначе «ровно один элемент» не про нашу правку.
  await expectQueueDrained(page);
}
