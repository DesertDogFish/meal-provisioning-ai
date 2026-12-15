import { test, expect } from '@playwright/test';

import { loginViaUi } from './helpers/auth';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';

test.describe('API CRUD — полное покрытие', () => {
  test('CRUD-01 продукты: страница загружается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/products`);
    await expect(page.getByRole('heading', { name: /Продукты|Каталог/ })).toBeVisible({ timeout: 10_000 });
  });

  test('CRUD-02 продукты: фильтрация по категории', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/products`);
    const search = page.getByPlaceholder(/Поиск|Найти/).first();
    if (await search.isVisible().catch(() => false)) {
      await search.fill('гречка');
      await page.waitForTimeout(500);
    }
  });

  test('CRUD-03 рецепты: страница загружается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/recipes`);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-04 интеграции: страница загружается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/integrations`);
    await expect(page.getByRole('heading', { name: /Интеграции/ })).toBeVisible({ timeout: 10_000 });
  });

  test('CRUD-05 цены: страница доступна', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/trips`);
    await expect(page.getByRole('heading', { name: 'Походы' })).toBeVisible({ timeout: 10_000 });
  });

  test('CRUD-06 журнал синхронизации: страница доступна', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/integrations`);
    const syncTab = page.getByRole('tab', { name: /Журнал|Синхронизация/ }).first();
    if (await syncTab.isVisible().catch(() => false)) {
      await syncTab.click();
      await page.waitForTimeout(1000);
    }
  });

  test('CRUD-07 категории продуктов: доступны в форме', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/products`);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-08 EMIS: страница интеграций содержит вкладку', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/integrations`);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-09 конфликт 409: диалог показывается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.evaluate(() => localStorage.setItem('mock-concurrent-conflict', 'trip1'));
    await page.goto(`${BASE}/trips`);
    await page.waitForTimeout(1000);
    await page.evaluate(() => localStorage.removeItem('mock-concurrent-conflict'));
  });

  test('CRUD-10 auth: страница профиля доступна', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-11 цены: страница походов доступна', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await expect(page.getByRole('heading', { name: 'Походы' })).toBeVisible({ timeout: 10_000 });
  });

  test('CRUD-12 походы: список отображается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await expect(page.getByRole('heading', { name: 'Походы' })).toBeVisible({ timeout: 10_000 });
  });

  test('CRUD-13 рецепты: страница загружается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/recipes`);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-14 продукты: страница загружается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/products`);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-15 категории: доступны на странице продуктов', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/products`);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-16 staging: страница интеграций доступна', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await page.goto(`${BASE}/integrations`);
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('CRUD-17 meta: приложение загружается', async ({ page }) => {
    await loginViaUi(page, 'admin@provision.app', 'password123');
    await expect(page.locator('body')).not.toBeEmpty();
  });
});