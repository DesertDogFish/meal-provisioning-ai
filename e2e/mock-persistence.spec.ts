import { test, expect, type Page } from '@playwright/test';

/**
 * k1645: мок — БАЗА Android-приложения (WebView), а не тестовый стенд, поэтому
 * отметки «куплено», чеки и утверждения обязаны переживать reload.
 *
 * Сценарий (mock-режим, сид-поход trip1 у user@provision.app):
 *   «Отметить всё купленным» + сумма чека целиком → reload →
 *   отметки на месте, сумма чека на месте, замок «Чеки пока закрыты»
 *   (`checks-lock`, мобильный этап ④) НЕ вернулся.
 *
 * Почему проверяем и IndexedDB напрямую: в mock-режиме нет сетевых запросов,
 * поэтому ждать «ответа сервера» нечего — факт сохранения читаем из БД мока
 * (`ProvisionMockDB`), иначе тест зависел бы от `waitForTimeout`.
 */

const USER = { email: 'user@provision.app', password: 'password123' }; // сид-походы trip1/trip2 принадлежат ему
const TRIP = 'trip1';
const BOUGHT = /^Куплено: /;

async function login(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(USER.email);
  await page.getByPlaceholder('••••••••').fill(USER.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

/** Отметить всё купленным на этапе ③ (кнопка + брендовое подтверждение). */
async function markAllBought(page: Page) {
  await page.goto(`/trips/${TRIP}?stage=store`);
  await expect(page.getByRole('button', { name: 'Отметить всё купленным' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Отметить всё купленным' }).click();
  await page.getByRole('button', { name: 'Отметить всё', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: BOUGHT }).first()).toBeChecked({ timeout: 15_000 });
  return page.getByRole('checkbox', { name: BOUGHT }).count();
}

/** Сохранённое состояние мока из IndexedDB (null — документ ещё не записан). */
async function persistedState(page: Page): Promise<{ grand: number | null; bought: number } | null> {
  return page.evaluate(async (tripId) => {
    const db = await new Promise<IDBDatabase | null>((resolve) => {
      const req = indexedDB.open('ProvisionMockDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
    if (!db) return null;
    const row = await new Promise<{
      data?: {
        trips?: Array<{ id: string; checksGrandTotal?: number | null }>;
        checklistBought?: Record<string, unknown[]>;
      };
    } | null>((resolve) => {
      const req = db.transaction('state', 'readonly').objectStore('state').get('main');
      req.onsuccess = () => resolve((req.result as never) ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    if (!row?.data) return null;
    const trip = (row.data.trips ?? []).find((t) => t.id === tripId);
    return {
      grand: trip?.checksGrandTotal ?? null,
      bought: (row.data.checklistBought?.[tripId] ?? []).length,
    };
  }, TRIP);
}

test.beforeEach(async ({ page }) => {
  // Детерминированный старт (паттерн main-flow/navigation): mock-режим до загрузки
  // бандла; чистый контекст Playwright = пустая IndexedDB = демо-сид.
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('k1645 (desktop): «куплено» и сумма чека переживают reload', async ({ page }) => {
  await login(page);
  const boxCount = await markAllBought(page);
  expect(boxCount).toBeGreaterThan(0);

  // ④ Чеки: вводим сумму чека целиком
  await page.goto(`/trips/${TRIP}?stage=checks`);
  await expect(page.getByTestId('trip-checks')).toBeVisible({ timeout: 15_000 });
  const grand = page.getByLabel('Общая сумма чека');
  await grand.fill('5000');
  await grand.blur();
  await expect(grand).toHaveValue('5000');
  await expect.poll(() => persistedState(page), { timeout: 15_000 }).toMatchObject({ grand: 5000 });
  expect((await persistedState(page))?.bought).toBe(boxCount);

  // RELOAD — то, что делает перезапуск WebView
  await page.reload();
  await expect(page.getByTestId('trip-checks')).toBeVisible({ timeout: 20_000 });

  // сумма чека на месте
  await expect(page.getByLabel('Общая сумма чека')).toHaveValue('5000');

  // отметки «куплено» на месте: все чекбоксы ③ снова отмечены
  await page.goto(`/trips/${TRIP}?stage=store`);
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.getByRole('checkbox', { name: BOUGHT }).count(), { timeout: 15_000 }).toBe(boxCount);
  await expect(page.getByRole('checkbox', { name: BOUGHT }).first()).toBeChecked();
});

test.describe('мобильный этап ④ (WebView-ширина)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('k1645 (mobile): после reload замок «Чеки пока закрыты» не возвращается', async ({ page }) => {
    await login(page);
    await markAllBought(page);

    await page.goto(`/trips/${TRIP}?stage=checks`);
    await expect(page.getByTestId('m-trip-checks')).toBeVisible({ timeout: 15_000 });
    // всё куплено → замок не показан
    await expect(page.getByTestId('checks-lock')).toHaveCount(0);
    const grand = page.getByLabel('Сумма чека целиком');
    await grand.fill('5000');
    await grand.blur();
    await expect.poll(() => persistedState(page), { timeout: 15_000 }).toMatchObject({ grand: 5000 });

    await page.reload();
    await expect(page.getByTestId('m-trip-checks')).toBeVisible({ timeout: 20_000 });

    // главное: замок не вернулся (отметки «куплено» восстановлены из IndexedDB)
    await expect(page.getByTestId('checks-lock')).toHaveCount(0);
    await expect(page.getByLabel('Сумма чека целиком')).toHaveValue('5000');
  });
});

test('k1645: window.__pvMockReset сбрасывает мок к демо-сиду', async ({ page }) => {
  await login(page);
  await markAllBought(page);
  await expect.poll(() => persistedState(page), { timeout: 15_000 }).not.toBeNull();

  // команда из консоли WebView: чистит сохранённое состояние и перезагружает страницу.
  // reload обрывает evaluate, поэтому промис команды не ждём.
  await page.evaluate(() => {
    void (window as unknown as { __pvMockReset?: () => Promise<boolean> }).__pvMockReset?.();
  }).catch(() => undefined);

  await page.waitForLoadState('load');
  await page.goto(`/trips/${TRIP}?stage=store`);
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 20_000 });
  // после сброса отметки «куплено» сняты (сохранённый документ удалён)
  await expect(page.getByRole('checkbox', { name: BOUGHT }).first()).not.toBeChecked();
});
