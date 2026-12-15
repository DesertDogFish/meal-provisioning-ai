import { test, expect } from '@playwright/test';

import { loginViaUi } from './helpers/auth';

test.describe('API TOKEN — логин с API, потом без API', () => {
  test('TOKEN-01 логин с API (real/mock) → токен сохранён', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    const token = await page.evaluate(() => localStorage.getItem('accessToken'));
    expect(token).toBeTruthy();
    expect(token).toContain('mock-access-token');
  });

  test('TOKEN-02 перезагрузка страницы → автологин по токену', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.reload();
    await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'Походы' })).toBeVisible({ timeout: 10_000 });
  });

  test('TOKEN-03 логин со старым токеном без API (офлайн)', async ({ page, context }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    const token = await page.evaluate(() => localStorage.getItem('accessToken'));
    expect(token).toBeTruthy();

    await context.setOffline(true);
    await page.waitForTimeout(500);

    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
    await page.waitForTimeout(2000);
    await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });
    await context.setOffline(false);
  });

  test('TOKEN-04 выход → токен очищен', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    const logoutBtn = page.getByRole('button', { name: /Выйти|Logout|Выход/ }).first();
    if (await logoutBtn.isVisible().catch(() => false)) {
      await logoutBtn.click();
      await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
      const token = await page.evaluate(() => localStorage.getItem('accessToken'));
      expect(token).toBeNull();
    }
  });
});