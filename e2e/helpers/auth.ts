import { expect, type Page } from '@playwright/test';

/**
 * Одна точка правды для входа в e2e (k1723).
 *
 * Почему пин мока обязателен: в dev-сборке `modeResolver` стартует в mock, но
 * при поднятом бэкенде авто-пинг `GET /meta` (200 JSON) переключает приложение в
 * real. Мок-креденшелы (`password123` из `src/api/mockState.ts`) в real-режиме
 * дают 401, страница остаётся на /login и тест падает по 20-секундному таймауту
 * URL. Эти спеки проверяют мок-контракт, поэтому режим фиксируется до загрузки
 * бандла, а не зависит от того, запущен ли бэкенд.
 */

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';

/** Зафиксировать mock-режим до загрузки бандла (localStorage читается на старте). */
export async function pinMockMode(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('apiMode', 'mock');
  });
}

/** Вход через форму в mock-режиме: пин мока → /login → креденшелы → /trips. */
export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await pinMockMode(page);
  await page.goto(`${BASE}/login`);
  await page.getByPlaceholder('ivan@example.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 20_000 });
}
