import { readFileSync } from 'node:fs';
import path from 'node:path';

import { test, expect, type Page } from '@playwright/test';

/**
 * k3454 (эпик mock-port-recheck): перепроверка группы «продукты и каталог» ДЕЙСТВИЕМ
 * на живом стенде (:5173 + реальный backend :8080), а не «элемент есть в DOM».
 *
 * Почему запросы к API перенаправляются в тесте: dev-прокси Vite целится в nginx :3000
 * (docker compose), которого на этом стенде нет, и отдаёт 502. Пересылка из Node
 * обходит и прокси, и CORS, приложение при этом работает в честном real-режиме.
 *
 * Данные: только чтение каталога; никакие записи не создаются.
 */

const BACKEND = process.env.E2E_BACKEND_URL || 'http://localhost:8080';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';

test.use({ serviceWorkers: 'block' });

/**
 * Спека стендовая: без живого backend :8080 и пароля админа проверять нечего.
 * В обычном прогоне (mock/CI без стенда) она честно пропускается, а не краснеет.
 */
let standReady = false;
test.beforeAll(async () => {
  try {
    const res = await fetch(BACKEND + '/api/v1/meta', { signal: AbortSignal.timeout(3000) });
    standReady = res.ok;
  } catch {
    standReady = false;
  }
});
test.beforeEach(() => {
  test.skip(!standReady, 'нужен живой стенд :8080 (перепроверка k3454)');
});

function envValue(key: string): string {
  const fromEnv = process.env[key];
  if (fromEnv) return fromEnv;
  const text = readFileSync(path.resolve(process.cwd(), '.env'), 'utf8');
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.trim().startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    if (line.slice(0, i).trim() === key) return line.slice(i + 1).trim().replace(/^"|"$/g, '');
  }
  throw new Error(''.concat('.env: нет ', key));
}

async function wireStand(page: Page): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const headers: Record<string, string> = {};
    for (const k of ['authorization', 'content-type', 'accept', 'idempotency-key']) {
      const v = req.headers()[k];
      if (v) headers[k] = v;
    }
    const body = req.postData();
    const res = await fetch(BACKEND + u.pathname + u.search, {
      method: req.method(),
      headers,
      body: body === null ? undefined : body,
      redirect: 'manual',
    });
    const buf = Buffer.from(await res.arrayBuffer());
    const out: Record<string, string> = {};
    const ct = res.headers.get('content-type');
    if (ct) out['content-type'] = ct;
    await route.fulfill({ status: res.status, headers: out, body: buf });
  });
  await page.addInitScript(() => localStorage.setItem('apiMode', 'real'));
}

async function login(page: Page): Promise<void> {
  await page.goto(BASE + '/login');
  await page.getByPlaceholder('ivan@example.com').fill('admin@provision.app');
  await page.getByPlaceholder('••••••••').fill(envValue('ADMIN_PASSWORD'));
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 30_000 });
}

function nums(text: string): number[] {
  return (text.match(/\d[\d\s\u00a0]*/g) ?? []).map((s) => Number(s.replace(/[\s\u00a0]/g, '')));
}

function log(where: string, data: Record<string, unknown>): void {
  process.stdout.write('[CHECK] ' + where + ' ' + JSON.stringify(data) + '\n');
}

/* ------------------------------------------------------------------ */
/* 1. Продукты, веб-таблица                                            */
/* ------------------------------------------------------------------ */

test('k3454 products web: таблица, фильтры, поиск, формы', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/products');
  await expect(page.getByTestId('products-page-head')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('product-row').first()).toBeVisible({ timeout: 30_000 });

  const headSub = await page.locator('[data-testid=products-page-head] .head-sub').innerText();
  const total = nums(headSub)[0];
  const columns = await page.locator('.ptable-head > span').count();
  const rows = await page.getByTestId('product-row').count();
  const showMore = await page.getByRole('button', { name: /показать|загрузить|ещё/i }).count();
  log('products.web.table', { headSub, total, columns, rows, showMore });

  // k3454: таблица показывает весь каталог (было slice(0, 20) без пагинации).
  expect(rows).toBe(total);
  expect(columns).toBe(7);

  const firstRowName = (await page.getByTestId('product-row').first().locator('.ptable-name').innerText()).trim();
  const firstRowCells = await page.getByTestId('product-row').first().locator(':scope > div').count();

  // Цена с датой: в макете дата «07.12», приложение режет ISO-дату.
  const pricedRow = page.getByTestId('product-row').filter({ has: page.locator('.ptable-price small') }).first();
  const pricedCount = await pricedRow.count();
  const priceDateText = pricedCount ? (await pricedRow.locator('.ptable-price small').innerText()).trim() : '';
  const priceLabel = pricedCount ? (await pricedRow.locator('.ptable-price b').innerText()).trim() : '';
  log('products.web.row', { firstRowName, firstRowCells, priceLabel, priceDateText, pricedRowFound: pricedCount > 0 });

  // Дропдаун категорий: все + N категорий со счётчиками.
  await page.locator('.products-toolbar .dd-btn').click();
  const ddItems = page.locator('.products-toolbar .dd-menu .dd-item');
  await expect(ddItems.first()).toBeVisible();
  const ddCount = await ddItems.count();
  const ddLabels = await ddItems.allInnerTexts();
  log('products.web.dd', { ddCount, first: ddLabels[0], second: ddLabels[1] });

  // Берём категорию «прочее» (в реальном каталоге она самая большая).
  const target = ddItems.nth(1);
  const targetText = await target.innerText();
  const targetCount = nums(targetText)[0];
  const targetName = targetText.replace(/\d[\d\s\u00a0]*$/, '').trim();
  await target.click();
  await expect(page.locator('.products-toolbar .dd-btn')).toContainText('Категория:');
  const rowsAfterCat = await page.getByTestId('product-row').count();
  const resetVisible = await page.getByRole('button', { name: 'Сбросить' }).isVisible();
  log('products.web.category', { category: targetName, declared: targetCount, rows: rowsAfterCat, resetVisible });
  expect(rowsAfterCat).toBe(Math.min(20, targetCount));
  expect(resetVisible).toBe(true);

  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(page.getByRole('button', { name: 'Сбросить' })).toHaveCount(0);
  expect(await page.getByTestId('product-row').count()).toBe(total);

  // Поиск по имени: все строки содержат запрос.
  const search = page.locator('.products-toolbar input.search');
  await search.fill('Гречка');
  await expect.poll(async () => {
    const n = await page.getByTestId('product-row').count();
    if (n === 0) return false;
    const names = await page.getByTestId('product-row').locator('.ptable-name').allInnerTexts();
    return names.every((x) => x.toLowerCase().includes('гречка'));
  }).toBe(true);
  const searchRows = await page.getByTestId('product-row').count();
  log('products.web.search', { query: 'Гречка', rows: searchRows });

  // Поиск по штрихкоду.
  await search.fill('1797022220310');
  const bcRows = await page.getByTestId('product-row').count();
  log('products.web.searchBarcode', { query: '1797022220310', rows: bcRows });
  expect(bcRows).toBeGreaterThan(0);

  // Промах: пустое состояние + CTA сброса.
  await search.fill('zzz-такого-нет');
  await expect(page.locator('.ptable .empty')).toBeVisible();
  const emptyText = await page.locator('.ptable .empty').innerText();
  await page.getByTestId('products-empty-cta').click();
  await expect(search).toHaveValue('');
  expect(await page.getByTestId('product-row').count()).toBe(total);
  log('products.web.empty', { emptyText: emptyText.replace(/\s+/g, ' ').trim() });

  // Правка: модалка открывается с данными строки.
  await page.getByTestId('product-row').first().getByRole('button', { name: /^Изменить / }).click();
  const nameInput = page.locator('input[placeholder="Например: Гречка ядрица"]');
  await expect(nameInput).toBeVisible();
  const editName = await nameInput.inputValue();
  log('products.web.editModal', { prefilled: editName === firstRowName, editName });
  await page.getByRole('button', { name: 'Закрыть' }).click();

  // Создание: модалка с полями.
  await page.getByRole('button', { name: 'Новый продукт' }).click();
  await expect(page.getByRole('button', { name: 'Сохранить продукт' })).toBeVisible();
  const formInputs = await page.locator('.modal-sheet input').count();
  log('products.web.createModal', { inputs: formInputs });
  await page.getByRole('button', { name: 'Закрыть' }).click();

  // Удаление занятого продукта: отказ тостом, без диалога.
  const usedRow = page.getByTestId('product-row').filter({ has: page.locator('.ptable-use a') }).first();
  if (await usedRow.count()) {
    const usedName = (await usedRow.locator('.ptable-name').innerText()).trim();
    await usedRow.getByRole('button', { name: /^Удалить / }).click();
    const toast = page.locator('[class*=toast], [role=status]').filter({ hasText: /используется/ }).first();
    await expect(toast).toBeVisible({ timeout: 10_000 });
    log('products.web.deleteGuard', { product: usedName, toast: (await toast.innerText()).replace(/\s+/g, ' ').trim() });
  } else {
    log('products.web.deleteGuard', { skipped: 'в первых 20 строках нет продукта с usage' });
  }
});

/* ------------------------------------------------------------------ */
/* 2. Продукты, мобильный экран                                        */
/* ------------------------------------------------------------------ */

test('k3454 m-products: список, категория, связь, поиск, листы', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/products');
  await expect(page.getByTestId('m-products')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('product-row').first()).toBeVisible({ timeout: 30_000 });

  const rows = await page.getByTestId('product-row').count();
  log('m-products.list', { rows });

  // Категория: счётчик опции = число строк (мобильный список не режет).
  await page.getByRole('combobox', { name: 'Категория продукта' }).click();
  const option = page.getByRole('option', { name: /^Прочее/ }).first();
  const optionText = await option.innerText();
  const declared = nums(optionText)[0];
  await option.click();
  await expect.poll(() => page.getByTestId('product-row').count()).toBe(declared);
  const catRows = await page.getByTestId('product-row').count();
  log('m-products.category', { category: 'Прочее', declared, rows: catRows });
  expect(catRows).toBe(declared);

  await page.getByRole('combobox', { name: 'Категория продукта' }).click();
  await page.getByRole('option', { name: /^Все категории/ }).click();
  await expect.poll(() => page.getByTestId('product-row').count()).toBe(rows);

  // Связь с ЕМИСС: в отфильтрованном списке у каждой строки есть значок связи.
  await page.getByRole('combobox', { name: 'Связь с ЕМИСС' }).click();
  await page.getByRole('option', { name: 'привязаны к ЕМИСС' }).click();
  await expect.poll(async () => {
    const n = await page.getByTestId('product-row').count();
    if (n === 0) return false;
    return (await page.locator('[data-testid=product-row] .row-link').count()) === n;
  }).toBe(true);
  const boundRows = await page.getByTestId('product-row').count();
  const unboundText = await page.getByText('без привязки').count();
  log('m-products.bind', { bound: boundRows, rowsWithoutLink: unboundText });

  await page.getByRole('combobox', { name: 'Связь с ЕМИСС' }).click();
  await page.getByRole('option', { name: 'не привязаны' }).click();
  await expect.poll(async () => {
    const n = await page.getByTestId('product-row').count();
    if (n === 0) return false;
    return (await page.locator('[data-testid=product-row] .row-link').count()) === 0;
  }).toBe(true);
  const unboundRows = await page.getByTestId('product-row').count();
  log('m-products.unbind', { unbound: unboundRows });

  await page.getByRole('combobox', { name: 'Связь с ЕМИСС' }).click();
  await page.getByRole('option', { name: 'Связь: все' }).click();
  await expect.poll(() => page.getByTestId('product-row').count()).toBe(rows);

  // Поиск по имени первой строки.
  const firstName = (await page.getByTestId('product-row').first().locator('.row-name').innerText()).split('\n')[0].trim();
  const search = page.getByRole('textbox', { name: 'Поиск продукта' });
  await search.fill(firstName);
  await expect.poll(async () => {
    const n = await page.getByTestId('product-row').count();
    if (n === 0) return false;
    const names = await page.getByTestId('product-row').locator('.row-name').allInnerTexts();
    return names.every((x) => x.toLowerCase().includes(firstName.toLowerCase()));
  }).toBe(true);
  const searchRows = await page.getByTestId('product-row').count();
  log('m-products.search', { query: firstName.slice(0, 40), rows: searchRows });

  await search.fill('zzz-такого-нет');
  await expect(page.getByText('Ничего не найдено. Измените запрос или категорию.')).toBeVisible();
  await search.fill('');

  // Лист правки: поля заполнены данными строки.
  await page.getByTestId('product-row').first().getByRole('button', { name: 'Изменить' }).click();
  const sheetName = page.locator('#mp-f-name');
  await expect(sheetName).toBeVisible();
  const sheetValue = await sheetName.inputValue();
  log('m-products.editSheet', { prefilled: sheetValue === firstName, sheetValue });
  await page.getByRole('button', { name: 'Закрыть' }).click();

  // Новый продукт: пустая форма.
  await page.getByRole('button', { name: 'Новый продукт' }).click();
  await expect(sheetName).toBeVisible();
  log('m-products.newSheet', { nameValue: await sheetName.inputValue() });
  await page.getByRole('button', { name: 'Закрыть' }).click();

  // Лист удаления: заголовок + имя, отмена ничего не удаляет.
  const before = await page.getByTestId('product-row').count();
  await page.getByTestId('product-row').first().getByRole('button', { name: 'Удалить' }).click();
  const dialog = page.getByRole('dialog', { name: 'Удалить продукт?' });
  await expect(dialog).toBeVisible();
  const dialogText = (await dialog.innerText()).replace(/\s+/g, ' ').trim();
  await dialog.getByRole('button', { name: 'Оставить' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.getByTestId('product-row').count()).toBe(before);
  log('m-products.deleteSheet', { dialogText: dialogText.slice(0, 120), rowsBefore: before });
});

/* ------------------------------------------------------------------ */
/* 3. Блюда, веб-витрина                                              */
/* ------------------------------------------------------------------ */

test('k3454 market web: плитки, категория, поиск, виды, корзина', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/recipes');
  await expect(page.getByTestId('recipe-categories')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });

  const summary = await page.getByTestId('recipe-categories-summary').innerText();
  const tileCount = await page.locator('.rm-tiles a.rm-cat').count();
  log('market.web.tiles', { summary, tileCount });

  const firstTile = page.locator('.rm-tiles a.rm-cat').first();
  const tileText = (await firstTile.innerText()).replace(/\s+/g, ' ').trim();
  const tileDishes = nums(tileText)[0];
  await firstTile.click();
  await expect(page.locator('[data-testid^=recipe-category-screen-]')).toBeVisible();
  await expect(page.locator('.rm-dish').first()).toBeVisible({ timeout: 30_000 });
  const catDishes = await page.locator('.rm-dish').count();
  const catLabel = await page.locator('.rm-label').first().innerText();
  log('market.web.category', { tileText, tileDishes, catDishes, catLabel });
  expect(catDishes).toBe(tileDishes);

  await page.getByTestId('recipe-category-back').click();
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible();

  // Виды: рейка и список.
  await page.getByTestId('market-view-rail').click();
  await expect(page.getByTestId('market-rail-layout')).toBeVisible();
  const railItems = await page.locator('.rm-rail [data-testid^=market-rail-]').count();
  const railDishes = await page.locator('.rm-dish').count();
  log('market.web.rail', { railItems, railDishes });
  expect(railItems).toBe(tileCount + 1);

  // Сортировка в рейке.
  await page.getByTestId('dish-sort').selectOption('name');
  await expect(page).toHaveURL(/sort=name/);
  const sortDishes = await page.locator('.rm-dish').count();
  log('market.web.sort', { value: 'name', dishes: sortDishes });

  // Поиск: подпись «Найдено: N» = числу карточек (на экране категорий; в рейке подписи «Найдено» нет).
  await page.getByTestId('market-view-tiles').click();
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible();
  const search = page.getByTestId('dish-search');
  await search.fill('борщ');
  await expect(page.locator('.rm-label', { hasText: 'Найдено' })).toBeVisible();
  const foundLabel = await page.locator('.rm-label', { hasText: 'Найдено' }).innerText();
  const foundDishes = await page.locator('.rm-dish').count();
  log('market.web.search', { query: 'борщ', foundLabel, foundDishes });
  expect(nums(foundLabel)[0]).toBe(foundDishes);
  expect(foundDishes).toBeGreaterThan(0);
  await search.fill('');

  // Любимые: фильтр в адресе; в реальных данных любимых 0 — пустое состояние.
  await page.getByTestId('favorite-filter').click();
  await expect(page).toHaveURL(/fav=1/);
  await expect(page.locator('.rm-label').first()).toContainText('Любимые');
  const favLabel = await page.locator('.rm-label').first().innerText();
  const favDishes = await page.locator('.rm-dish-row, .rm-dish').count();
  const favEmpty = await page.getByTestId('dish-grid-empty-favorites').count();
  log('market.web.favorites', { favLabel, favDishes, emptyState: favEmpty });
  if (favEmpty === 1) {
    await page.getByTestId('dish-grid-empty-reset').click();
    await expect(page).not.toHaveURL(/fav=1/);
  }
  // Список (переходом: снимать фильтр повторным кликом ненадёжно из-за перерисовки).
  await page.goto(BASE + '/recipes?view=list');
  await expect(page).toHaveURL(/view=list/);
  await expect(page.locator('.rm-dish-row').first()).toBeVisible({ timeout: 30_000 });
  const listDishes = await page.locator('.rm-dish-row, .rm-dish').count();
  log('market.web.list', { dishes: listDishes });

  // Выбор блюда → корзина → лист «куда положить» (без записи).
  await page.getByTestId('market-view-tiles').click();
  await page.locator('.rm-tiles a.rm-cat').first().click();
  await expect(page.locator('.rm-dish').first()).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-testid^=dish-select-]').first().click();
  await expect(page.getByTestId('recipe-basket')).toBeVisible();
  const basketCount = await page.getByTestId('recipe-basket-count').innerText();
  await page.getByTestId('recipe-basket-go').click();
  await expect(page.getByTestId('recipe-target-step')).toBeVisible();
  await expect.poll(() => page.locator('[data-testid^=recipe-target-trip-]').count()).toBeGreaterThan(0);
  const tripOptions = await page.locator('[data-testid^=recipe-target-trip-]').count();
  const step = await page.getByTestId('recipe-target-step').innerText();
  await page.getByTestId('recipe-target-cancel').click();
  log('market.web.basket', { basketCount, tripOptions, step });
});

/* ------------------------------------------------------------------ */
/* 4. Блюда, мобильная витрина                                        */
/* ------------------------------------------------------------------ */

test('k3454 m-recipes-market: шапка, плитки, категория, поиск, редактор', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/recipes');
  await expect(page.getByTestId('recipes-page-head')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('recipe-categories')).toBeVisible({ timeout: 30_000 });

  const headBox = await page.getByTestId('recipes-page-head').boundingBox();
  const h1 = page.getByTestId('recipes-page-head').getByRole('heading', { name: 'Блюда' });
  const h1Box = await h1.boundingBox();
  const h1Clip = await h1.evaluate((el) => ({ client: el.clientWidth, scroll: el.scrollWidth, text: (el.textContent ?? '').trim() }));
  const actions = await page.getByTestId('recipes-page-head').getByRole('button').count();
  const switchVisible = await page.getByTestId('market-view-switch-mobile').isVisible();
  const catsLink = await page.getByTestId('recipes-categories-link').count();
  log('m-recipes-market.head', {
    headWidth: Math.round(headBox?.width ?? 0),
    h1Width: Math.round(h1Box?.width ?? 0),
    h1Clip,
    buttons: actions,
    switchVisible,
    catsLink,
  });

  const tiles = await page.locator('.rm-tiles a.rm-cat').count();
  const tileTexts = await page.locator('.rm-tiles a.rm-cat').allInnerTexts();
  log('m-recipes-market.tiles', { tiles, first: tileTexts[0]?.replace(/\s+/g, ' ').trim() });

  const firstTile = page.locator('.rm-tiles a.rm-cat').first();
  const tileDishes = nums((await firstTile.innerText()).replace(/\s+/g, ' '))[0];
  await firstTile.click();
  await expect(page.locator('[data-testid^=recipe-category-screen-]')).toBeVisible();
  await expect(page.locator('.rm-dish').first()).toBeVisible({ timeout: 30_000 });
  const catDishes = await page.locator('.rm-dish').count();
  log('m-recipes-market.category', { tileDishes, catDishes });
  expect(catDishes).toBe(tileDishes);
  await page.getByTestId('recipe-category-back').click();
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible();

  // Поиск на витрине.
  const search = page.getByTestId('dish-search');
  await search.fill('борщ');
  await expect(page.locator('.rm-label', { hasText: 'Найдено' })).toBeVisible();
  const foundLabel = await page.locator('.rm-label', { hasText: 'Найдено' }).innerText();
  const found = await page.locator('.rm-dish').count();
  log('m-recipes-market.search', { foundLabel, found });
  expect(nums(foundLabel)[0]).toBe(found);
  await search.fill('');

  // Новое блюдо открывает редактор (ничего не сохраняем).
  await page.getByTestId('recipes-new').click();
  await expect(page.locator('[data-recipe-editor]')).toBeVisible();
  const dialogTitle = await page.locator('.re-title').first().innerText().catch(() => '');
  log('m-recipes-market.editor', { dialogTitle: dialogTitle.trim() });
});

/* ------------------------------------------------------------------ */
/* 5. Блюда, мобильный список                                         */
/* ------------------------------------------------------------------ */

test('k3454 m-recipes list: список, поиск, категории', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/recipes?view=list');
  await expect(page.getByTestId('recipe-categories')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.rm-dish-row').first()).toBeVisible({ timeout: 30_000 });

  const allLabel = await page.locator('.rm-label').first().innerText();
  const allDishes = await page.locator('.rm-dish-row').count();
  log('m-recipes.list', { allLabel, allDishes });
  expect(nums(allLabel)[0]).toBe(allDishes);

  const search = page.getByTestId('dish-search');
  await search.fill('борщ');
  await expect(page.locator('.rm-label', { hasText: 'Найдено' })).toBeVisible();
  const foundLabel = await page.locator('.rm-label', { hasText: 'Найдено' }).innerText();
  const found = await page.locator('.rm-dish-row').count();
  log('m-recipes.search', { foundLabel, found });
  expect(nums(foundLabel)[0]).toBe(found);
  await search.fill('');

  // Чип категории ведёт на экран категории и назад (первый чип — «Все», не категория).
  const chip = page.getByTestId('recipe-category-segment').locator('a').nth(1);
  const chipText = (await chip.innerText()).trim();
  await chip.click();
  await expect(page.locator('[data-testid^=recipe-category-screen-]')).toBeVisible();
  const catDishes = await page.locator('.rm-dish-row, .rm-dish').count();
  const catLabel = await page.locator('.rm-label').first().innerText();
  log('m-recipes.category', { chipText, catLabel, catDishes });
  await page.getByTestId('recipe-category-back').click();
  // Чип категории ведёт в ?view=tiles, поэтому назад — плитки, а не список.
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible();
});
