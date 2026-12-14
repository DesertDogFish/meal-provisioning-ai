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
  const boxCount = await markAllBought(page);
  // Предусловие сброса: PUT «Отметить всё» уже лёг в документ мока. Иначе сброс
  // (он чистит IndexedDB) гоняется с недописанным PUT, и тот возвращает отметки
  // после очистки (k2577: воспроизведено 3/3; с ожиданием ниже - 3/3 зелено).
  await expect.poll(async () => (await persistedState(page))?.bought, { timeout: 15_000 }).toBe(boxCount);

  // команда из консоли WebView: чистит сохранённое состояние и перезагружает страницу.
  // reload обрывает evaluate, поэтому промис команды не ждём; но ждём ИМЕННО событие
  // загрузки перезагруженной страницы: waitForLoadState('load') сразу возвращается на
  // уже загруженной старой странице, и goto успевал уехать до сброса (k2577).
  const reloaded = page.waitForEvent('load', { timeout: 20_000 }).catch(() => undefined);
  await page.evaluate(() => {
    void (window as unknown as { __pvMockReset?: () => Promise<boolean> }).__pvMockReset?.();
  }).catch(() => undefined);

  await reloaded;
  await page.goto(`/trips/${TRIP}?stage=store`);
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 20_000 });
  // после сброса отметки «куплено» сняты (сохранённый документ удалён)
  await expect(page.getByRole('checkbox', { name: BOUGHT }).first()).not.toBeChecked();
});

/* =====================================================================
 * k1646 — усиление записи и каталога (ревью k1645).
 * ===================================================================== */

/** Полный документ состояния мока из IndexedDB (null — не записан). */
async function persistedRow(page: Page): Promise<{
  schemaVersion: number;
  seedVersion: number;
  data: { products: Array<{ id: string; name: string }>; checklistBought: Record<string, unknown[]> };
} | null> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase | null>((resolve) => {
      const req = indexedDB.open('ProvisionMockDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
    if (!db) return null;
    const row = await new Promise<unknown>((resolve) => {
      const req = db.transaction('state', 'readonly').objectStore('state').get('main');
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return row as {
      schemaVersion: number;
      seedVersion: number;
      data: { products: Array<{ id: string; name: string }>; checklistBought: Record<string, unknown[]> };
    } | null;
  });
}

test('k1646: 10 быстрых отметок без reload → после перезагрузки все 10 на месте', async ({ page }) => {
  await login(page);
  await page.goto(`/trips/${TRIP}?stage=store`);
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 20_000 });

  const boxes = page.getByRole('checkbox', { name: BOUGHT });
  await expect(boxes.first()).toBeVisible({ timeout: 15_000 });
  expect(await boxes.count()).toBeGreaterThanOrEqual(10);

  // «быстрые клики»: 10 отметок подряд, без пауз и без ожидания записи в тесте.
  // Гарантия k1646: ответ на мутацию приходит ТОЛЬКО после записи в IndexedDB,
  // поэтому UI с 10 галочками = 10 записей уже в документе.
  for (let i = 0; i < 10; i += 1) {
    await boxes.nth(i).click();
  }
  await expect(page.getByRole('checkbox', { name: BOUGHT, checked: true })).toHaveCount(10, { timeout: 20_000 });

  // RELOAD сразу после последней галочки — то, что делает убийство WebView
  await page.reload();
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('checkbox', { name: BOUGHT, checked: true })).toHaveCount(10, { timeout: 20_000 });

  const row = await persistedState(page);
  expect(row?.bought).toBe(10);
});

test('k1646: новый демо-сид обновляет каталог, правки пользователя целы', async ({ page }) => {
  await login(page);
  const boxCount = await markAllBought(page);
  expect(boxCount).toBeGreaterThan(0);
  // Дожидаемся, пока «Отметить всё» дописано в IndexedDB: иначе отложенная
  // запись приложения перетрёт документ «прошлого релиза», который вносит тест.
  await expect.poll(async () => (await persistedState(page))?.bought ?? 0, { timeout: 15_000 }).toBe(boxCount);

  // «документ из прошлого релиза»: у сидового продукта старое имя, seedVersion не было,
  // плюс созданная вручную позиция (должна пережить обновление каталога).
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('ProvisionMockDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('state', 'readwrite');
      const store = tx.objectStore('state');
      const get = store.get('main');
      get.onsuccess = () => {
        const row = get.result as {
          key: string;
          data: { products: Array<{ id: string; name: string; unit: string }> };
          schemaVersion: number;
        };
        row.data.products = row.data.products.map((p) =>
          p.id === 'ing1' ? { ...p, name: 'УСТАРЕВШЕЕ ИМЯ' } : p,
        );
        row.data.products.push({ id: 'ing-manual-e2e', name: 'Аптечка', unit: 'PCS' });
        // seedVersion отсутствует у документов до k1646 — пишем ровно такой документ
        store.put({ ...row, key: 'main', seedVersion: 0, savedAt: new Date().toISOString() });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });

  // reload → гидратация видит старый seedVersion и пересобирает каталог из сида
  await page.reload();
  await page.goto(`/trips/${TRIP}?stage=store`);
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 20_000 });

  // правки целы: все отметки «куплено» на месте
  await expect(page.getByRole('checkbox', { name: BOUGHT, checked: true })).toHaveCount(boxCount, { timeout: 20_000 });

  // каталог обновился: сидовые продукты вернулись (больше 2), ручная позиция сохранена,
  // документ перезаписан с текущей версией сида
  await expect.poll(async () => (await persistedRow(page))?.seedVersion ?? 0, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  const row = await persistedRow(page);
  expect(row?.data.products.length).toBeGreaterThan(2);
  expect(row?.data.products.some((p) => p.id === 'ing-manual-e2e')).toBe(true);
  expect(row?.data.products.some((p) => p.name === 'УСТАРЕВШЕЕ ИМЯ')).toBe(false);
  expect(row?.data.checklistBought[TRIP]?.length).toBe(boxCount);
});

test('k1646: неизвестный токен в /auth/me → 401, а не users[0] (admin)', async ({ page }) => {
  await login(page);
  const status = await page.evaluate(async () => {
    // тот же экземпляр модуля, что у приложения (Vite dev отдаёт один граф)
    const mod = (await import('/src/api/mockServer.ts' as string)) as {
      mockServer: { handleRequest: (m: string, p: string) => unknown };
    };
    localStorage.setItem('accessToken', 'mock-access-token-999');
    try {
      mod.mockServer.handleRequest('GET', '/auth/me');
      return 0;
    } catch (e) {
      return (e as { status?: number }).status ?? -1;
    }
  });
  expect(status).toBe(401);
});
