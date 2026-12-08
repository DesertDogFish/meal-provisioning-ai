import { test, expect } from '@playwright/test';

/**
 * k862: mock `/summary/shopping` отдаёт estimated/estimatedTotal — UI k706
 * показывает «≈» и подпись «примерно, часть цен не введена».
 */
test('E2E-EST-01 закупка с неполными ценами: ≈ и hint', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill('user@provision.app');
  await page.getByPlaceholder('••••••••').fill('password123');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
  await page.locator('.trip-card').first().click();
  // Сводка подтягивает /summary/shopping best effort — ждём появления оценки.
  await expect(page.getByTestId('estimated-hint')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('estimated-hint')).toContainText('примерно');
  const cost = page.locator('.stat').nth(2);
  await expect(cost).toContainText('≈');
});
