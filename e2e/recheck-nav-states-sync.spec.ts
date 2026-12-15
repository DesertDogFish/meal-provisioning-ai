import { test, expect } from '@playwright/test';

import { wireStand, login, log, forward, apiJson, reviewToken, BACKEND, BASE } from './helpers/recheck-nav';

/**
 * k3460 (эпик mock-port-recheck): синхронизация (веб/мобильный/очередь) и
 * четыре состояния экранов — проверка ДЕЙСТВИЕМ на живом стенде (:5173 + :8080).
 * Записи — только полигон 37 (review, review@provision.app), всё откатывается.
 */

test.use({ serviceWorkers: 'block' });

let standReady = false;
test.beforeAll(async () => {
  try {
    const res = await fetch(BACKEND + '/api/v1/meta', { signal: AbortSignal.timeout(3000) });
    standReady = res.ok;
  } catch {
    standReady = false;
  }
});
test.beforeEach(() => {
  test.skip(!standReady, 'нужен живой стенд :8080 (перепроверка k3460)');
});

/* ------------------------------------------------------------------ */
/* 4. Синхронизация, веб и мобильный                                   */
/* ------------------------------------------------------------------ */

test('k3460 sync web: empty, журнал (persist), помощь, проверка, настройки', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/sync');
  await expect(page.getByTestId('sync-hero-title')).toHaveText('Всё отправлено', { timeout: 20_000 });

  const headH1 = await page.locator('[data-testid=sync-page-head] h1').innerText();
  const headSub = await page.locator('[data-testid=sync-page-head] .head-sub').innerText();
  const heroSub = await page.locator('.sync-hero-sub').innerText();
  const runLabel = await page.getByTestId('sync-run').innerText();
  const journalCount = await page.getByTestId('sync-journal-count').innerText();
  const sets = await page.locator('.sync-settings-link, [data-testid=sync-settings-link]').getAttribute('href');
  const journal = page.getByTestId('sync-journal');
  const toggle = page.getByTestId('sync-journal-toggle');
  const initialHidden = await journal.getAttribute('hidden');
  const initialToggle = (await toggle.innerText()).trim();
  log('sync.web.empty', { headH1, headSub, heroSub, runLabel, journalCount, settingsHref: sets, initialHidden: initialHidden !== null, initialToggle });
  expect(headH1).toBe('Синхронизация');
  expect(journalCount).toBe('0');

  // «Проверить снова» → тост «Отправлять нечего: очередь пуста» и время последней отправки.
  await page.getByTestId('sync-run').click();
  await expect(page.locator('.toast')).toContainText('Отправлять нечего: очередь пуста', { timeout: 10_000 });
  const heroSubAfter = await page.locator('.sync-hero-sub').innerText();
  log('sync.web.checkAgain', { toast: (await page.locator('.toast').innerText()).replace(/\s+/g, ' ').slice(0, 120), heroSubAfter });

  // Журнал: Показать → виден, Скрыть → скрыт; состояние переживает reload.
  await toggle.click();
  await expect(toggle).toHaveText('Скрыть');
  const journalVisible = await journal.isVisible();
  const journalEmpty = (await journal.innerText()).replace(/\s+/g, ' ').slice(0, 80);
  await page.reload();
  await expect(page.getByTestId('sync-journal-toggle')).toHaveText('Скрыть', { timeout: 20_000 });
  const persisted = await page.getByTestId('sync-journal').isVisible();
  await page.getByTestId('sync-journal-toggle').click();
  await expect(page.getByTestId('sync-journal-toggle')).toHaveText('Показать');
  log('sync.web.journal', { journalVisible, journalEmpty, persistedAfterReload: persisted });

  // «Что происходит само»: свёрнуто → открывается, 3 пункта.
  const help = page.locator('.sync-help');
  const helpOpenBefore = await help.evaluate((el) => (el as HTMLDetailsElement).open);
  await help.locator('summary').click();
  const helpOpenAfter = await help.evaluate((el) => (el as HTMLDetailsElement).open);
  const helpItems = await help.locator('li').count();
  const helpLinks = await help.locator('a').count();
  const helpFirst = await help.locator('li').first().innerText();
  log('sync.web.help', { helpOpenBefore, helpOpenAfter, helpItems, helpLinks, helpFirst });

  // «Настройки» → /settings?sec=offline
  await page.getByTestId('sync-settings-link').click();
  await expect(page).toHaveURL(/\/settings\?sec=offline/, { timeout: 15_000 });
  log('sync.web.settings', { url: page.url() });
});

test('k3460 sync mobile: шапка, назад→/more, настройки→/settings, журнал', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/sync');
  await expect(page.getByTestId('m-sync')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('sync-hero-title')).toHaveText('Всё отправлено', { timeout: 20_000 });
  const topbar = await page.locator('.sync-m .topbar h1').innerText();
  const runLabel = await page.getByTestId('sync-run').innerText();
  const journalCount = await page.getByTestId('sync-journal-count').innerText();
  const toggle = page.getByTestId('sync-journal-toggle');
  await toggle.click();
  const openText = (await toggle.innerText()).trim();
  await toggle.click();
  const closedText = (await toggle.innerText()).trim();
  log('sync.mobile.empty', { topbar, runLabel, journalCount, openText, closedText });

  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page).toHaveURL(/\/more(\?|$)/, { timeout: 15_000 });
  log('sync.mobile.back', { url: page.url() });

  await page.goto(BASE + '/sync');
  await expect(page.getByTestId('sync-settings-link')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('sync-settings-link').click();
  await expect(page).toHaveURL(/\/settings(\?|$)/, { timeout: 15_000 });
  log('sync.mobile.settings', { url: page.url() });
});

test('k3460 sync queue: офлайн-правка → ждут отправки → 422 → застряло → Снять (откат)', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  let boughtMode: 'abort' | 'reject422' = 'reject422';
  await page.context().route('**/api/v1/trips/37/checklist-bought', async (route) => {
    if (route.request().method() !== 'PUT') { await forward(route); return; }
    if (boughtMode === 'abort') { await route.abort(); return; }
    await route.fulfill({
      status: 422, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 422, title: 'Unprocessable', detail: 'Сервер не принял данные (422)' }),
    });
  });
  await login(page);
  await page.goto(BASE + '/trips/37?stage=store');
  await expect(page.getByTestId('m-trip-shop')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('shop-row').first()).toBeVisible({ timeout: 30_000 });
  const rows = await page.getByTestId('shop-row').count();
  const firstCb = page.getByTestId('shop-row').first().locator('input[type=checkbox]');
  const cbLabel = await firstCb.getAttribute('aria-label');
  await firstCb.click();
  await expect(firstCb).toBeChecked();
  await page.waitForTimeout(800);
  log('sync.queue.offlineEdit', { rows, cbLabel, checked: await firstCb.isChecked() });

  // Экран синхронизации: правка в «Ждут отправки».
  await page.goto(BASE + '/sync');
  await expect(page.getByTestId('sync-page')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('sync-hero-title')).toHaveText('Ждут отправки', { timeout: 20_000 });
  const pendingRows = await page.locator('.sync-row[data-kind=pending]').count();
  const pendingTitle = await page.locator('.sync-row[data-kind=pending] .sync-row-title').first().innerText();
  const heroPending = await page.getByTestId('sync-pending-count').innerText();
  log('sync.queue.pending', { pendingRows, pendingTitle, heroPending });

  // Раскрытие строки: детали «Действие/Тип», ссылка «Открыть поход».
  await page.locator('.sync-row[data-kind=pending] .sync-row-head').first().click();
  const rowOpen = await page.locator('.sync-row[data-kind=pending]').first().getAttribute('class');
  const details = await page.locator('.sync-row[data-kind=pending] .sync-diff li').allInnerTexts();
  log('sync.queue.rowExpand', { isOpen: (rowOpen ?? '').includes('is-open'), details: details.map((d) => d.replace(/\s+/g, ' ')) });

  // Офлайн: hero «Нет связи».
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('sync-hero-title')).toHaveText('Нет связи', { timeout: 10_000 });
  const offlineSub = await page.locator('.sync-hero-sub').innerText();
  log('sync.queue.offlineHero', { title: await page.getByTestId('sync-hero-title').innerText(), sub: offlineSub });
  // Возврат в онлайн: событие 'online' само запускает синк; PUT получает 422 →
  // правка «застряла» (карантин), hero «Нужно решение».
  boughtMode = 'reject422';
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('sync-hero-title')).toHaveText('Нужно решение', { timeout: 25_000 });
  const stuckRows = await page.locator('.sync-row[data-kind=stuck]').count();
  const stuckTitle = await page.locator('.sync-row[data-kind=stuck] .sync-row-title').first().innerText();
  const stuckError = (await page.locator('.sync-row[data-kind=stuck] .sync-err').first().innerText()).replace(/\s+/g, ' ');
  const retryBtns = await page.locator('.sync-row[data-kind=stuck] [data-act=retry]').count();
  const removeBtns = await page.locator('.sync-row[data-kind=stuck] [data-act=remove]').count();
  log('sync.queue.stuck', { stuckRows, stuckTitle, stuckError, retryBtns, removeBtns });

  // «Снять» → подтверждение; сначала «Оставить» — строка на месте.
  await page.locator('.sync-row[data-kind=stuck] [data-act=remove]').first().click();
  const confirm = page.locator('[role=alertdialog]');
  await expect(confirm).toBeVisible();
  const confirmText = (await confirm.innerText()).replace(/\s+/g, ' ');
  await page.getByTestId('confirm-cancel').click();
  await expect(confirm).toHaveCount(0);
  const stuckAfterCancel = await page.locator('.sync-row[data-kind=stuck]').count();
  log('sync.queue.removeCancel', { confirmText, stuckAfterCancel });

  // Подтверждение «Снять» → строка уходит, запись в журнале, очередь пуста.
  await page.locator('.sync-row[data-kind=stuck] [data-act=remove]').first().click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.locator('.sync-row')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('sync-hero-title')).toHaveText('Всё отправлено', { timeout: 20_000 });
  const journalCount = await page.getByTestId('sync-journal-count').innerText();
  await page.getByTestId('sync-journal-toggle').click();
  const journalText = (await page.getByTestId('sync-journal').innerText()).replace(/\s+/g, ' ').slice(0, 200);
  log('sync.queue.removed', { journalCount, journalText });

  // Полигон не изменился на сервере.
  const token = await reviewToken();
  const bought = await apiJson(token, '/api/v1/trips/37/checklist-bought');
  log('sync.queue.serverAfter', { bought });
  expect(Array.isArray(bought) ? bought.length : -1).toBe(0);
});

/* ------------------------------------------------------------------ */
/* 5. Четыре состояния экранов                                         */
/* ------------------------------------------------------------------ */

test('k3460 screen states: загрузка/ошибка/пусто/офлайн (Походы, Продукты, Блюда, Разбор)', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);
  await login(page);

  // --- Походы: загрузка ---
  let tripsDelay = true;
  await page.route('**/api/v1/trips', async (route) => {
    if (route.request().method() === 'GET' && tripsDelay) {
      tripsDelay = false;
      await new Promise((r) => setTimeout(r, 1500));
    }
    await forward(route);
  });
  const nav = page.goto(BASE + '/trips');
  await page.waitForTimeout(500);
  const tripsLoading = {
    pageLoader: await page.getByTestId('page-loader').count(),
    skeleton: await page.getByTestId('screen-skeleton').count(),
    head: await page.locator('.page-head h1').count(),
  };
  await nav;
  await expect(page.locator('[data-testid^=trip-card-]').first()).toBeVisible({ timeout: 20_000 });
  const tripsCount = await page.locator('[data-testid^=trip-card-]').count();
  log('states.trips.loading', { ...tripsLoading, tripCardsAfter: tripsCount });
  expect(tripsLoading.skeleton).toBeGreaterThan(0);
  expect(tripsLoading.pageLoader).toBe(0);

  // --- Походы: ошибка + «Повторить» (кэш trips-cache-v1 снимаем, иначе приложение честно показывает кэш) ---
  await page.unroute('**/api/v1/trips');
  await page.evaluate(() => localStorage.removeItem('trips-cache-v1'));
  let failTrips = true;
  await page.route('**/api/v1/trips', async (route) => {
    if (route.request().method() === 'GET' && failTrips) {
      await route.fulfill({ status: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ detail: 'boom' }) });
      return;
    }
    await forward(route);
  });
  await page.goto(BASE + '/trips');
  await expect(page.getByTestId('screen-error')).toBeVisible({ timeout: 20_000 });
  const errText = (await page.getByTestId('screen-error').innerText()).replace(/\s+/g, ' ');
  failTrips = false;
  await page.getByTestId('screen-error').getByRole('button', { name: 'Повторить' }).click();
  await expect(page.locator('[data-testid^=trip-card-]').first()).toBeVisible({ timeout: 20_000 });
  const tripsAfterRetry = await page.locator('[data-testid^=trip-card-]').count();
  log('states.trips.error', { errText: errText.slice(0, 120), tripsAfterRetry });

  // --- Походы: пусто + действие ---
  await page.unroute('**/api/v1/trips');
  await page.route('**/api/v1/trips', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: '[]' });
      return;
    }
    await forward(route);
  });
  await page.goto(BASE + '/trips');
  await expect(page.getByTestId('trips-empty')).toBeVisible({ timeout: 20_000 });
  const emptyText = (await page.getByTestId('trips-empty').innerText()).replace(/\s+/g, ' ');
  await page.getByTestId('trips-empty').getByRole('button').click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  log('states.trips.empty', { emptyText: emptyText.slice(0, 120), ctaOpensDialog: true });
  await page.unroute('**/api/v1/trips');

  // --- Походы: офлайн-баннер, список не прячется ---
  await page.goto(BASE + '/trips');
  await expect(page.locator('[data-testid^=trip-card-]').first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('screen-offline')).toBeVisible();
  const offlineText = await page.getByTestId('screen-offline').innerText();
  const cardsUnderBanner = await page.locator('[data-testid^=trip-card-]').count();
  log('states.trips.offline', { offlineText: offlineText.replace(/\s+/g, ' '), cardsUnderBanner });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('screen-offline')).toHaveCount(0);

  // --- Продукты (веб): загрузка (скелетон) ---
  let prodDelay = true;
  await page.context().route('**/api/v1/admin/products**', async (route) => {
    if (prodDelay) { prodDelay = false; await new Promise((r) => setTimeout(r, 1500)); }
    await forward(route);
  });
  const prodNav = page.goto(BASE + '/products');
  await page.waitForTimeout(500);
  const prodLoading = {
    skeleton: await page.getByTestId('screen-skeleton').count(),
    head: await page.locator('.page-head h1').innerText().catch(() => ''),
  };
  await prodNav;
  await expect(page.getByTestId('product-row').first()).toBeVisible({ timeout: 30_000 });
  const prodRows = await page.getByTestId('product-row').count();
  log('states.products.loading', { ...prodLoading, rows: prodRows });
  expect(prodLoading.skeleton).toBeGreaterThan(0);
  await page.context().unroute('**/api/v1/admin/products**');

  // --- Продукты (веб, чистое устройство без локального кэша): ошибка + «Повторить» ---
  const webCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const webErr = await webCtx.newPage();
  await wireStand(webErr);
  let failProd = true;
  await webCtx.route('**/api/v1/admin/products**', async (route) => {
    if (failProd) {
      failProd = false;
      await route.fulfill({ status: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ detail: 'boom' }) });
      return;
    }
    await forward(route);
  });
  await login(webErr);
  await webErr.goto(BASE + '/products');
  const retryBtn = webErr.getByRole('button', { name: 'Повторить' });
  await expect(retryBtn).toBeVisible({ timeout: 20_000 });
  await retryBtn.click();
  await expect(webErr.getByTestId('product-row').first()).toBeVisible({ timeout: 30_000 });
  const prodRowsAfterRetry = await webErr.getByTestId('product-row').count();
  log('states.products.error', { retryVisible: true, rowsAfterRetry: prodRowsAfterRetry });
  await webCtx.close();

  // --- Блюда (веб): офлайн-баннер, контент остаётся ---
  await page.goto(BASE + '/recipes');
  await expect(page.getByTestId('recipe-categories')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('screen-offline')).toBeVisible();
  const recipesStill = await page.getByTestId('recipe-categories').count();
  log('states.recipes.offline', { contentVisible: recipesStill === 1 });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('screen-offline')).toHaveCount(0);

  // --- Разбор (мобильный): офлайн-баннер ---
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + '/resolution');
  await expect(page.getByTestId('resolution-page')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('screen-offline')).toBeVisible();
  const resOfflineText = await page.getByTestId('screen-offline').innerText();
  log('states.resolution.offline', { offlineText: resOfflineText.replace(/\s+/g, ' ') });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));

  // --- Продукты (мобильный, чистое устройство): ошибка + «Повторить» ---
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const mErr = await mCtx.newPage();
  await wireStand(mErr);
  let failProdM = true;
  await mCtx.route('**/api/v1/admin/products**', async (route) => {
    if (failProdM) {
      failProdM = false;
      await route.fulfill({ status: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ detail: 'boom' }) });
      return;
    }
    await forward(route);
  });
  await login(mErr);
  await mErr.goto(BASE + '/products');
  const mRetry = mErr.getByRole('button', { name: 'Повторить' });
  await expect(mRetry).toBeVisible({ timeout: 20_000 });
  await mRetry.click();
  await expect(mErr.getByTestId('product-row').first()).toBeVisible({ timeout: 30_000 });
  const mobileRows = await mErr.getByTestId('product-row').count();
  log('states.productsMobile.error', { retryVisible: true, rowsAfterRetry: mobileRows });
  await mCtx.close();
});
