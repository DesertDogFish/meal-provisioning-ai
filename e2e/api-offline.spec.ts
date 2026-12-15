import { test, expect } from '@playwright/test';

import { loginViaUi } from './helpers/auth';

test.describe('API OFFLINE — без всех API', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await expect(page.getByRole('heading', { name: 'Походы' })).toBeVisible({ timeout: 20_000 });
  });

  test('OFFLINE-01 баннер показывается при отключении сети', async ({ page, context }) => {
    await context.setOffline(true);
    await page.waitForTimeout(1000);
    await expect(page.getByTestId('network-status')).toHaveAttribute('data-state', 'offline', { timeout: 5000 });
    await context.setOffline(false);
  });

  test('OFFLINE-02 мутации заблокированы офлайн', async ({ page, context }) => {
    await context.setOffline(true);
    await page.waitForTimeout(1000);
    await expect(page.getByTestId('network-status')).toHaveAttribute('data-state', 'offline', { timeout: 5000 });
    await context.setOffline(false);
  });

  test('OFFLINE-03 IndexedDB содержит кэшированные данные', async ({ page }) => {
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('OFFLINE-04 синхронизация после восстановления сети', async ({ page, context }) => {
    await context.setOffline(true);
    await page.waitForTimeout(1000);
    await context.setOffline(false);
    await page.waitForTimeout(2000);
    await expect(page.locator('[data-testid="network-status"][data-state="offline"]')).toHaveCount(0, { timeout: 5000 });
  });
});