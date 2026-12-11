import { test, expect, type Page } from '@playwright/test';

/**
 * k1648: отметка «куплено» не теряется, если страницу закрыли сразу после клика.
 *
 * Чекбокс переключается оптимистично, а Dexie/PUT асинхронны. Синхронный WAL в
 * localStorage (`src/offline/boughtWal.ts`) переживает закрытие страницы, а
 * `hydrateChecklist` применяет его при следующем открытии.
 *
 * Проба честно измеряет прокси-обрыв: `page.close()` без ожиданий, затем новая
 * страница в том же контексте (localStorage и IndexedDB сохраняются).
 */

const USER = { email: 'user@provision.app', password: 'password123' };
const TRIP = 'trip1';
const BOUGHT = /^Куплено/;

async function login(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(USER.email);
  await page.getByPlaceholder('••••••••').fill(USER.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

async function openShop(page: Page) {
  await page.goto(`/trips/${TRIP}?stage=store`);
  await expect(page.getByRole('checkbox', { name: BOUGHT }).first()).toBeVisible({ timeout: 20_000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('k1648: клик → close в том же тике → отметка на месте после reopen (1/1)', async ({ page, context }) => {
  await login(page);
  await openShop(page);

  const box = page.getByRole('checkbox', { name: BOUGHT }).first();
  await box.click();
  const url = page.url();

  // обрыв в том же тике: без пауз, без ожидания записи в IndexedDB/ответа API
  await page.close({ runBeforeUnload: false });

  const reopened = await context.newPage();
  await reopened.goto(url);
  await expect(reopened.getByRole('checkbox', { name: BOUGHT }).first()).toBeChecked({ timeout: 20_000 });
});

test('k1648: 10 быстрых отметок → close сразу → после reopen все 10 на месте', async ({ page, context }) => {
  await login(page);
  await openShop(page);

  const boxes = page.getByRole('checkbox', { name: BOUGHT });
  expect(await boxes.count()).toBeGreaterThanOrEqual(10);
  for (let i = 0; i < 10; i += 1) {
    await boxes.nth(i).click();
  }
  const url = page.url();

  await page.close({ runBeforeUnload: false });

  const reopened = await context.newPage();
  await reopened.goto(url);
  await expect(reopened.getByRole('checkbox', { name: BOUGHT, checked: true })).toHaveCount(10, { timeout: 20_000 });
});
