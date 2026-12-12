import { test, expect, type Page } from '@playwright/test';

/**
 * k1730: деталь похода в mock-режиме загружается, а не висит на загрузчике.
 * Появился из разбора N-2 (страница была на «ПРОВИАНТ» без ошибок в консоли).
 */
const USER = { email: 'user@provision.app', password: 'password123' };

async function login(page: Page, creds = USER) {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(creds.email);
  await page.getByPlaceholder('••••••••').fill(creds.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('деталь похода в mock-режиме загружается без ошибок страницы', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text());
  });
  await login(page);
  await page.goto('/trips/trip1?stage=menu');
  await expect(page.getByTestId('trip-page-head')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('trip-stage-menu')).toBeVisible();
  expect(errors, 'ошибки страницы/консоли').toEqual([]);
});
