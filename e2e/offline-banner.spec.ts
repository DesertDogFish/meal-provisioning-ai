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
