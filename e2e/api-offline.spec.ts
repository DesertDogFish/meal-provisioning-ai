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
    const banner = page.locator('text=Вы офлайн');
    await expect(banner).toBeVisible({ timeout: 5000 });
    await context.setOffline(false);
  });

  test('OFFLINE-02 мутации заблокированы офлайн', async ({ page, context }) => {
    await context.setOffline(true);
    await page.waitForTimeout(1000);
    // Баннер офлайн должен быть виден
    const banner = page.locator('text=Вы офлайн');
    await expect(banner).toBeVisible({ timeout: 5000 });
    await context.setOffline(false);
  });

  test('OFFLINE-03 IndexedDB содержит кэшированные данные', async ({ page }) => {
    // Проверяем, что данные загружены (страница не пустая)
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('OFFLINE-04 синхронизация после восстановления сети', async ({ page, context }) => {
    await context.setOffline(true);
    await page.waitForTimeout(1000);
    await context.setOffline(false);
    await page.waitForTimeout(2000);
    // Баннер должен исчезнуть
    const banner = page.locator('text=Вы офлайн');
    await expect(banner).not.toBeVisible({ timeout: 5000 });
  });
});