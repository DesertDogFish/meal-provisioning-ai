import { test, expect, type BrowserContext, type Page } from '@playwright/test';

/**
 * k1699 п.5: офлайн-баннер над работающим контентом (② Состав).
 *
 * Что проверяется:
 *  - онлайн: баннера состояния экрана нет;
 *  - офлайн (navigator.onLine + событие offline): баннер screen-offline виден,
 *    экран и его счётчик остаются на месте (баннер не прячет контент);
 *  - снова онлайн: баннер исчезает.
 *
 * Чего не проверяет: реальный обрыв транспорта (dev без SW; офлайн моделируется
 * context.setOffline + явным событием, как в trip-edits-offline.spec.ts) и
 * офлайн-перезагрузку (нужен prod-стенд, e2e/offline-real.spec.ts).
 */
const USER = { email: 'user@provision.app', password: 'password123' }; // сид-походы trip1/trip2
const TRIP = 'trip1';

test.use({ viewport: { width: 390, height: 844 } }); // мобильные ②/④: useIsMobile = max-width 767

test.beforeEach(async ({ page }) => {
  // Детерминированный старт: mock-режим до загрузки бандла (как в других офлайн-спеках).
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

async function login(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(USER.email);
  await page.getByPlaceholder('••••••••').fill(USER.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

/** Офлайн/онлайн: setOffline меняет navigator.onLine, событие рассылаем явно (NetworkMonitor решает по событию). */
async function setNetwork(page: Page, context: BrowserContext, offline: boolean): Promise<void> {
  await context.setOffline(offline);
  await page.evaluate((off) => window.dispatchEvent(new Event(off ? 'offline' : 'online')), offline);
}

test('② Состав: офлайн-баннер виден, контент на месте; при онлайне баннера нет', async ({ page, context }) => {
  await login(page);
  await page.goto('/trips/' + TRIP + '?stage=shopping');
  const screen = page.getByTestId('m-trip-sostav');
  await expect(screen).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('screen-offline')).toHaveCount(0);

  await setNetwork(page, context, true);
  await expect(page.getByTestId('screen-offline')).toBeVisible();
  // баннер не заменяет экран: контент и счётчик позиций остаются
  await expect(screen).toBeVisible();
  await expect(page.getByTestId('sostav-counter')).toBeVisible();

  await setNetwork(page, context, false);
  await expect(page.getByTestId('screen-offline')).toHaveCount(0);
});

test('② очередь: офлайн-правка досылается при возврате сети без reload', async ({ page, context }) => {
  const queueCount = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('ProvisionDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return new Promise<number>((resolve, reject) => {
      const tx = db.transaction('syncQueue', 'readonly');
      const count = tx.objectStore('syncQueue').count();
      count.onsuccess = () => resolve(count.result);
      count.onerror = () => reject(count.error);
    });
  });

  await login(page);
  await page.goto('/trips/' + TRIP + '?stage=shopping');
  await expect(page.getByTestId('m-trip-sostav')).toBeVisible({ timeout: 15_000 });
  // маркер переживёт досылку, но не перезагрузку страницы
  await page.evaluate(() => { (window as Window & { __e2eNoReload?: string }).__e2eNoReload = 'marker'; });

  await setNetwork(page, context, true);
  await expect(page.getByTestId('screen-offline')).toBeVisible();

  const first = page.locator('[aria-label^="В закупке:"]').first();
  await expect(first).toBeChecked();
  await first.click();
  await expect(first).not.toBeChecked();

  const pendingOffline = await queueCount();
  console.log('QUEUE офлайн: ' + pendingOffline);

  await setNetwork(page, context, false);

  let pendingOnline = pendingOffline;
  for (let i = 0; i < 30 && pendingOnline > 0; i++) {
    await page.waitForTimeout(500);
    pendingOnline = await queueCount();
  }
  console.log('QUEUE после онлайна: ' + pendingOnline);
  expect(pendingOnline, 'очередь дослана автоматически').toBe(0);

  // без reload: маркер и локальная правка на месте
  expect(await page.evaluate(() => (window as Window & { __e2eNoReload?: string }).__e2eNoReload)).toBe('marker');
  await expect(first).not.toBeChecked();
});

