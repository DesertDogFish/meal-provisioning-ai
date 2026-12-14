import { test, expect } from '@playwright/test';

/**
 * k862/k706: mock `/summary/shopping` отдаёт estimated/estimatedTotal, UI показывает
 * «≈» и подпись «примерно, часть цен не введена».
 *
 * k1677 (dcaf4598): TripSummaryPanel вместе с `estimated-hint` удалён по решению
 * владельца, поэтому проверяем этап ③ «Магазин», где оценка осталась видимой:
 * у позиций без введённой цены подпись «примерно», итоговая сумма с «≈».
 */
test('E2E-EST-01 закупка с неполными ценами: ≈ и «примерно»', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill('user@provision.app');
  await page.getByPlaceholder('••••••••').fill('password123');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });

  await page.goto('/trips/trip1?stage=checks');
  await expect(page.getByTestId('trip-checks')).toBeVisible({ timeout: 15_000 });
  // ни одного введённого чека → плановая оценка: сумма «≈ … ₽» и подписи «примерно»
  await expect(page.getByText(/≈ .*₽/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('примерно', { exact: true }).first()).toBeVisible();
});
