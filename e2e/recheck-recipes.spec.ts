/// <reference types="node" />
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { test, expect, type Page } from '@playwright/test';

const BACKEND = process.env.E2E_BACKEND_URL || 'http://localhost:8080';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';

test.use({ serviceWorkers: 'block' });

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
  test.skip(!standReady, 'нужен живой стенд :8080 (перепроверка k3456)');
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
  throw new Error('.env: нет ' + key);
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

let adminToken: { value: string } = { value: '' };
async function api(pathname: string, init: RequestInit = {}, token = ''): Promise<Response> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> || {}) };
  if (token) headers.authorization = 'Bearer ' + token;
  return fetch(BACKEND + '/api/v1' + pathname, { ...init, headers });
}
async function ensureToken(): Promise<string> {
  if (adminToken.value) return adminToken.value;
  const res = await api('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@provision.app', password: envValue('ADMIN_PASSWORD') }),
  });
  const j = await res.json();
  adminToken.value = j.accessToken;
  return adminToken.value;
}
async function clearFavorites(): Promise<void> {
  const t = await ensureToken();
  const res = await api('/recipes?favorite=true&size=1000', {}, t);
  const list = await res.json();
  for (const r of (Array.isArray(list) ? list : list.content || [])) {
    await api('/recipes/' + r.id + '/favorite', { method: 'DELETE' }, t);
  }
}
async function favoriteIds(): Promise<string[]> {
  const t = await ensureToken();
  const res = await api('/recipes?favorite=true&size=1000', {}, t);
  const list = await res.json();
  return (Array.isArray(list) ? list : list.content || []).map((r: { id: string }) => String(r.id));
}
function nums(text: string): number[] {
  return (text.match(/\d[\d\s\u00a0]*/g) ?? []).map((s) => Number(s.replace(/[\s\u00a0]/g, '')));
}
function log(where: string, data: Record<string, unknown>): void {
  process.stdout.write('[CHECK] ' + where + ' ' + JSON.stringify(data) + '\n');
}
test('k3456 recipes web: витрина, категории, поиск, виды, избранное', async ({ page }) => {
  test.setTimeout(180_000);
  await clearFavorites();
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/recipes');
  await expect(page.getByTestId('recipe-categories')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });

  const summary = await page.getByTestId('recipe-categories-summary').innerText();
  const tiles = await page.locator('.rm-tiles a.rm-cat').count();
  const newBtn = await page.getByRole('button', { name: 'Новое блюдо' }).count();
  const importBtn = await page.getByTestId('recipe-import-open').count();
  const search = page.getByTestId('dish-search');
  const favFilter = page.getByTestId('favorite-filter');
  const viewSwitch = await page.locator('.rm-switch, [data-testid^=market-view-]').count();
  log('recipes.web.head', { summary, tiles, newBtn, importBtn, search: await search.count(), favFilter: await favFilter.count(), viewSwitch });

  const firstTile = page.locator('.rm-tiles a.rm-cat').first();
  const tileDishes = nums(await firstTile.innerText())[0];
  await firstTile.click();
  await expect(page.locator('[data-testid^=recipe-category-screen-]')).toBeVisible();
  await expect(page.locator('.rm-dish').first()).toBeVisible({ timeout: 30_000 });
  const catDishes = await page.locator('.rm-dish').count();
  const catLabel = await page.locator('.rm-label').first().innerText();
  log('recipes.web.category', { tileDishes, catDishes, catLabel });
  expect(catDishes).toBe(tileDishes);
  await page.getByTestId('recipe-category-back').click();
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible();

  await search.fill('борщ');
  await expect(page.locator('.rm-label', { hasText: 'Найдено' })).toBeVisible();
  const foundLabel = await page.locator('.rm-label', { hasText: 'Найдено' }).innerText();
  const foundDishes = await page.locator('.rm-dish').count();
  log('recipes.web.search', { foundLabel, foundDishes });
  expect(nums(foundLabel)[0]).toBe(foundDishes);
  expect(foundDishes).toBeGreaterThan(0);
  await search.fill('');

  await page.getByTestId('market-view-rail').click();
  await expect(page.getByTestId('market-rail-layout')).toBeVisible();
  const railDishes = await page.locator('.rm-dish').count();
  log('recipes.web.rail', { railDishes });
  await page.getByTestId('market-view-tiles').click();
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible();

  await page.getByTestId('market-view-list').click();
  await expect(page.locator('.rm-dish-row').first()).toBeVisible({ timeout: 30_000 });
  const listCount = await page.locator('.rm-dish-row').count();
  const listLabel = await page.locator('.rm-label').first().innerText();
  log('recipes.web.list', { listCount, listLabel });

  const firstRow = page.locator('.rm-dish-row').first();
  const firstIdAttr = await firstRow.locator('[data-testid^=dish-fav-]').first().getAttribute('data-testid');
  const dishId = (firstIdAttr || '').replace('dish-fav-', '');
  const heart = page.getByTestId('dish-fav-' + dishId);
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  const filledAfterClick = await heart.locator('svg').getAttribute('fill');
  await page.evaluate(() => (window as unknown as { __provisionForceSync?: () => Promise<unknown> }).__provisionForceSync?.());
  await expect.poll(async () => (await favoriteIds()).includes(dishId), { timeout: 15_000 }).toBe(true);
  const favOnServer = await favoriteIds();
  log('recipes.web.favOn', { dishId, favOnServer, filledAfterClick });
  await page.reload();
  await expect(page.locator('.rm-dish-row').first()).toBeVisible({ timeout: 30_000 });
  const heartAfterReload = page.getByTestId('dish-fav-' + dishId);
  await expect(heartAfterReload).toHaveAttribute('aria-pressed', 'true');
  log('recipes.web.favReload', { pressed: await heartAfterReload.getAttribute('aria-pressed') });

  await page.getByTestId('favorite-filter').click();
  await expect(page).toHaveURL(/fav=1/);
  await expect(page.locator('.rm-label').first()).toContainText('Любимые');
  const favLabel = await page.locator('.rm-label').first().innerText();
  const favRows = await page.locator('.rm-dish-row').count();
  log('recipes.web.favFilter', { favLabel, favRows });
  expect(nums(favLabel)[0]).toBe(favRows);
  expect(favRows).toBe(1);

  await page.getByTestId('favorite-filter').click();
  await expect(page).not.toHaveURL(/fav=1/);

  await page.getByTestId('dish-fav-' + dishId).click();
  await expect(page.getByTestId('dish-fav-' + dishId)).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => (window as unknown as { __provisionForceSync?: () => Promise<unknown> }).__provisionForceSync?.());
  await expect.poll(async () => (await favoriteIds()).length, { timeout: 15_000 }).toBe(0);
  log('recipes.web.favOff', { left: (await favoriteIds()).length });
  await clearFavorites();
});
test('k3456 recipe editor web: поля, валидация, создание, правка, удаление', async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const name = 'K3456 Тест редактора ' + stamp;
  const editedName = name + ' (изм)';
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/recipes');
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Новое блюдо' }).click();
  await expect(page.locator('#recipe-editor')).toBeVisible({ timeout: 10_000 });
  const title = await page.locator('#re-title').innerText();
  const cols = await page.locator('#recipe-editor .re-col').count();
  const mealBtns = await page.locator('#recipe-editor .seg-btn').count();
  const steppers = await page.locator('#recipe-editor .re-stepper').count();
  const imageAdmin = await page.getByTestId('recipe-image-admin').count();
  const searchField = await page.getByRole('combobox', { name: 'Найти и добавить продукт' }).count();
  const stepsField = await page.getByTestId('recipe-instructions-input').count();
  const closeBtn = await page.getByRole('button', { name: 'Закрыть редактор' }).count();
  const cancelBtn = await page.getByRole('button', { name: 'Отмена' }).count();
  log('editor.web.open', { title, cols, mealBtns, steppers, imageAdmin, searchField, stepsField, closeBtn, cancelBtn });

  await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
  const errors = await page.locator('#recipe-editor .re-errors li').allInnerTexts();
  log('editor.web.validation', { errors });
  expect(errors.length).toBeGreaterThan(0);
  await expect(page.locator('#recipe-editor')).toBeVisible();

  await page.locator('#recipe-name').fill(name);
  await page.locator('#recipe-editor .seg-btn', { hasText: 'Ужин' }).click();
  await page.locator('#recipe-editor .dd-btn').click();
  const ddItems = await page.locator('#recipe-editor .dd-item').count();
  await page.keyboard.press('Escape');
  const ddClosedByEsc = await page.locator('#recipe-editor .dd-item').count();
  await page.locator('#recipe-editor .dd-btn').click();
  await page.locator('#recipe-editor .dd-item').nth(1).click();
  const catChosen = await page.locator('#recipe-editor .dd-btn span').first().innerText();
  await page.getByRole('button', { name: 'Больше минут' }).click();
  await page.getByRole('button', { name: 'Больше порций' }).click();
  const cook = await page.locator('#recipe-cook').inputValue();
  const serv = await page.locator('#recipe-servings').inputValue();
  await page.getByTestId('recipe-description-input').fill('Описание k3456');
  await page.locator('#recipe-image-url').fill('https://example.com/k3456.jpg');
  const zoomBefore = await page.locator('#recipe-editor .re-img-zoom.is-on').count();
  await page.locator('#recipe-editor .re-img-tile').hover();
  const zoomAfter = await page.locator('#recipe-editor .re-img-zoom.is-on').count();
  await page.mouse.move(5, 5);
  const zoomAfterLeave = await page.locator('#recipe-editor .re-img-zoom.is-on').count();
  await page.locator('#recipe-image-url').fill('');
  const prodSearch = page.getByRole('combobox', { name: 'Найти и добавить продукт' });
  await prodSearch.click();
  await expect(page.locator('#recipe-editor .re-sug')).toBeVisible();
  const initialSugs = await page.locator('#recipe-editor .re-sug-item').count();
  await prodSearch.fill('zzz-нет-такого');
  const freeCreate = await page.getByTestId('recipe-create-product').count();
  const noHitFoot = await page.locator('#recipe-editor .re-sug-foot').innerText();
  await prodSearch.fill('картоф');
  await expect.poll(async () => page.locator('#recipe-editor .re-sug-item').count()).toBeGreaterThan(0);
  const filteredSugs = await page.locator('#recipe-editor .re-sug-item').count();
  const filteredNames = await page.locator('#recipe-editor .re-sug-item span').allInnerTexts();
  await page.locator('#recipe-editor .re-sug-item').first().click();
  const rows = await page.locator('#recipe-editor .re-row').count();
  const amountInput = page.locator('#recipe-editor .re-row .re-amt input').first();
  await amountInput.fill('1');
  await prodSearch.click();
  await prodSearch.fill('рис');
  await expect(page.locator('#recipe-editor .re-sug')).toBeVisible();
  await page.locator('#recipe-editor .re-sug-item').first().click();
  const rowsTwo = await page.locator('#recipe-editor .re-row').count();
  await page.locator('#recipe-editor .re-del').last().click();
  const rowsAfterDel = await page.locator('#recipe-editor .re-row').count();
  const kcalText = await page.locator('#recipe-editor .re-kcal').innerText();
  await page.getByTestId('recipe-instructions-input').fill('Шаг один\nШаг два');
  const stepsCount = await page.locator('#recipe-editor .re-count').last().innerText();
  const summaryFoot = await page.locator('#recipe-editor .re-sum').innerText();
  log('editor.web.filled', {
    ddItems, ddClosedByEsc, catChosen, cook, serv, zoomBefore, zoomAfter, zoomAfterLeave,
    initialSugs, freeCreate, noHitFoot, filteredSugs, filteredNames: filteredNames.slice(0, 3),
    rows, rowsTwo, rowsAfterDel, kcalText, stepsCount, summaryFoot,
  });
  await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
  await expect(page.locator('#recipe-editor')).toHaveCount(0, { timeout: 20_000 });

  const t = await ensureToken();
  const listRes = await api('/recipes?size=1000', {}, t);
  const list = await listRes.json();
  const arr = Array.isArray(list) ? list : list.content || [];
  const created = arr.find((r: { name?: string }) => r.name === name);
  log('editor.web.created', { found: !!created, id: created?.id, mealType: created?.mealType, cookMinutes: created?.cookMinutes, baseServings: created?.baseServings, ingredients: created?.ingredients?.length });
  expect(created).toBeTruthy();

  const resFresh = await api('/recipes/' + created.id, {}, t);
  const fresh = await resFresh.json();
  log('editor.web.createdDetail', { name: fresh.name, instructions: fresh.instructions, description: fresh.description, ingredients: fresh.ingredients?.length });
  expect(fresh.instructions).toContain('Шаг один');

  await page.goto(BASE + '/recipes');
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('dish-search').fill(name);
  await expect(page.locator('.rm-dish, .rm-dish-row').first()).toBeVisible({ timeout: 15_000 });
  await page.locator('.rm-dish .rm-dish-name').first().click();
  await expect(page.getByRole('dialog', { name: 'Блюдо: ' + name })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Редактировать рецепт' }).click();
  await expect(page.locator('#recipe-editor')).toBeVisible();
  const editTitle = await page.locator('#re-title').innerText();
  const prefilled = await page.locator('#recipe-name').inputValue();
  const editSaveLabel = await page.getByRole('button', { name: 'Сохранить изменения' }).count();
  log('editor.web.edit', { editTitle, prefilled, editSaveLabel });
  await page.locator('#recipe-name').fill(editedName);
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.locator('#recipe-editor')).toHaveCount(0, { timeout: 20_000 });
  const afterEdit = await (await api('/recipes/' + created.id, {}, t)).json();
  log('editor.web.edited', { name: afterEdit.name });
  expect(afterEdit.name).toBe(editedName);

  await page.goto(BASE + '/recipes');
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('dish-search').fill(editedName);
  await expect(page.locator('.rm-dish .rm-dish-name').first()).toBeVisible({ timeout: 15_000 });
  await page.locator('.rm-dish .rm-dish-name').first().click();
  await expect(page.getByRole('dialog', { name: 'Блюдо: ' + editedName })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Удалить рецепт' }).click();
  const confirmDelete = page.getByRole('button', { name: 'Удалить блюдо' });
  await expect(confirmDelete).toBeVisible({ timeout: 10_000 });
  await confirmDelete.click();
  await expect(page.getByRole('dialog', { name: 'Блюдо: ' + editedName })).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(async () => {
    const res = await api('/recipes/' + created.id, {}, t);
    return res.status;
  }, { timeout: 15_000 }).not.toBe(200);
  log('editor.web.deleted', { id: created.id });

  await api('/admin/recipes/' + created.id, { method: 'DELETE' }, t).catch(() => undefined);
});

test('k3456 recipe import web: кнопка, модалка, валидация, живой импорт, дубль', async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const fixturePath = '/recipe-k3456-' + stamp + '.html';
  const recipeName = 'K3456 Импортный суп ' + stamp;
  const ld = { '@context': 'https://schema.org', '@type': 'Recipe', name: recipeName, image: 'https://example.com/k3456.jpg',
    recipeIngredient: ['500 г Картофель свежий', '5 г Соль'], recipeInstructions: ['Почистить картофель', 'Сварить суп'] };
  const html = '<!doctype html><html><head><title>K3456</title><script type="application/ld+json">' + JSON.stringify(ld)
    + '</' + 'script></head><body>recipe</body></html>';
  const server: Server = createServer((req, res) => {
    if (req.url === '/robots.txt') { res.writeHead(404); res.end(); return; }
    if (req.url === fixturePath) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); return; }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const url = 'http://127.0.0.1:' + port + fixturePath;

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await wireStand(page);
    await login(page);
    await page.goto(BASE + '/recipes');
    await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });
    const importBtn = page.getByTestId('recipe-import-open');
    await expect(importBtn).toBeVisible();
    const importLabel = await importBtn.getAttribute('aria-label');
    await importBtn.click();
    const modal = page.getByTestId('recipe-import-modal');
    await expect(modal).toBeVisible();
    const modalTitle = await modal.locator('h2').innerText();
    const urlInput = page.getByTestId('recipe-import-url');
    await urlInput.fill('ftp://bad');
    await page.getByTestId('recipe-import-submit').click();
    const validation = await page.getByTestId('recipe-import-error').innerText();
    log('import.web.validation', { importLabel, modalTitle, validation });
    await expect(modal).toBeVisible();

    await urlInput.fill(url);
    await page.getByTestId('recipe-import-submit').click();
    await expect(page.getByTestId('recipe-import-report')).toBeVisible({ timeout: 30_000 });
    const reportText = (await page.getByTestId('recipe-import-report').innerText()).replace(/\s+/g, ' ').trim();
    const importedName = await page.getByTestId('recipe-import-name').innerText();
    const matchedCount = await page.locator('[data-testid=recipe-import-matched] > div').count();
    const sourceHref = await page.getByTestId('recipe-import-source').getAttribute('href');
    log('import.web.report', { importedName, matchedCount, sourceHref, reportText: reportText.slice(0, 300) });
    expect(importedName).toBe(recipeName);
    expect(sourceHref).toBe(url);

    await page.getByTestId('recipe-import-again').click();
    await expect(page.getByTestId('recipe-import-url')).toBeVisible();
    await page.getByTestId('recipe-import-url').fill(url);
    await page.getByTestId('recipe-import-submit').click();
    await expect(page.getByTestId('recipe-import-report')).toBeVisible({ timeout: 30_000 });
    const dupText = (await page.getByTestId('recipe-import-report').innerText()).replace(/\s+/g, ' ').trim();
    log('import.web.duplicate', { dupText: dupText.slice(0, 220) });
    expect(dupText).toContain('Этот URL уже импортирован');
    await page.getByRole('button', { name: 'Закрыть', exact: true }).last().click();
    await expect(modal).toHaveCount(0);

    const t = await ensureToken();
    const stagingRes = await api('/admin/staging', {}, t);
    const staging = await stagingRes.json();
    const drafts = (Array.isArray(staging) ? staging : []).filter((s: { suggestedName?: string; rawPayload?: { name?: string } }) =>
      s.suggestedName === recipeName || s.rawPayload?.name === recipeName);
    log('import.web.staging', { drafts: drafts.length, ids: drafts.map((d: { id?: number }) => d.id) });
    for (const d of drafts) {
      await api('/admin/staging/' + d.id + '/reject', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: 'k3456 recheck cleanup' }),
      }, t);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('k3456 recipes mobile: шапка, редактор, избранное', async ({ page }) => {
  test.setTimeout(180_000);
  await clearFavorites();
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/recipes');
  await expect(page.getByTestId('recipes-page-head')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });

  const headBox = await page.getByTestId('recipes-page-head').boundingBox();
  const h1 = page.getByTestId('recipes-page-head').getByRole('heading', { name: 'Блюда' });
  const h1Box = await h1.boundingBox();
  const importBtn = page.getByTestId('recipe-import-open');
  const importCount = await importBtn.count();
  const newCount = await page.getByTestId('recipes-new').count();
  const switchCount = await page.getByTestId('market-view-switch-mobile').count();
  const catsLink = await page.getByTestId('recipes-categories-link').count();
  const tiles = await page.locator('.rm-tiles a.rm-cat').count();
  log('m-recipes.head', {
    headWidth: Math.round(headBox?.width ?? 0),
    h1Width: Math.round(h1Box?.width ?? 0),
    importCount, newCount, switchCount, catsLink, tiles,
  });
  expect(importCount).toBe(1);

  await importBtn.click();
  await expect(page.getByTestId('recipe-import-modal')).toBeVisible();
  log('m-recipes.importModal', { visible: true });
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.getByTestId('recipe-import-modal')).toHaveCount(0);

  await page.getByTestId('recipes-new').click();
  await expect(page.locator('[data-recipe-editor]')).toBeVisible({ timeout: 10_000 });
  const title = await page.locator('[data-recipe-editor] .re-title').innerText();
  const back = await page.getByRole('button', { name: 'Назад' }).count();
  const closeEditor = await page.getByRole('button', { name: 'Закрыть редактор' }).count();
  const cancel = await page.getByRole('button', { name: 'Отмена' }).count();
  const save = await page.getByRole('button', { name: 'Сохранить блюдо' }).count();
  const cols = await page.locator('[data-recipe-editor] .re-col').count();
  const fields = {
    name: await page.locator('#recipe-name').count(),
    seg: await page.locator('[data-recipe-editor] .seg-btn').count(),
    dd: await page.locator('[data-recipe-editor] .dd-btn').count(),
    steppers: await page.locator('[data-recipe-editor] .re-stepper').count(),
    image: await page.getByTestId('recipe-image-admin').count(),
    search: await page.getByRole('combobox', { name: 'Найти и добавить продукт' }).count(),
    steps: await page.getByTestId('recipe-instructions-input').count(),
  };
  log('m-recipe-editor.open', { title, back, closeEditor, cancel, save, cols, fields });
  expect(closeEditor).toBe(0);
  expect(cancel).toBe(0);
  expect(save).toBe(1);

  await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
  const errors = await page.locator('[data-recipe-editor] .re-errors li').allInnerTexts();
  log('m-recipe-editor.validation', { errors });
  expect(errors.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page.locator('[data-recipe-editor]')).toHaveCount(0);

  await page.getByTestId('market-view-list').click();
  await expect(page.locator('.rm-dish-row').first()).toBeVisible({ timeout: 15_000 });
  const row = page.locator('.rm-dish-row').first();
  const favTestId = await row.locator('[data-testid^=dish-fav-]').first().getAttribute('data-testid');
  const dishId = (favTestId || '').replace('dish-fav-', '');
  const heart = page.getByTestId('dish-fav-' + dishId);
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  const toast = await page.locator('.toast__msg').last().innerText().catch(() => '');
  await page.evaluate(() => (window as unknown as { __provisionForceSync?: () => Promise<unknown> }).__provisionForceSync?.());
  await expect.poll(async () => (await favoriteIds()).includes(dishId), { timeout: 15_000 }).toBe(true);
  await page.getByTestId('favorite-filter').click();
  await expect(page).toHaveURL(/fav=1/);
  const favRows = await page.locator('.rm-dish-row').count();
  const favLabel = await page.locator('.rm-label').first().innerText();
  log('m-recipes.favorites', { dishId, toast, favRows, favLabel });
  expect(favRows).toBe(1);
  await page.getByTestId('favorite-filter').click();
  await page.getByTestId('dish-fav-' + dishId).click();
  await expect(page.getByTestId('dish-fav-' + dishId)).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => (window as unknown as { __provisionForceSync?: () => Promise<unknown> }).__provisionForceSync?.());
  await expect.poll(async () => (await favoriteIds()).length, { timeout: 15_000 }).toBe(0);
  await clearFavorites();
});

test('k3456 favorites в модалке «Добавить блюдо» (без записи в поход)', async ({ page }) => {
  test.setTimeout(120_000);
  await clearFavorites();
  const t = await ensureToken();
  const all = await (await api('/recipes?size=1000', {}, t)).json();
  const list = Array.isArray(all) ? all : all.content || [];
  const target = list.find((x: { name?: string }) => typeof x.name === 'string' && x.name.toLowerCase().includes('борщ')) ?? list[0];
  await api('/recipes/' + target.id + '/favorite', { method: 'PUT' }, t);
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await wireStand(page);
    await login(page);
    await page.goto(BASE + '/trips/34?stage=menu');
    await expect(page.locator('[data-testid^="trip-day-"]').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Добавить блюдо' }).first().click();
    const overlay = page.locator('.modal-overlay');
    await expect(overlay.locator('.modal-title')).toHaveText('Добавить блюдо');
    await expect(page.getByTestId('add-meal-option-' + target.id)).toBeVisible({ timeout: 15_000 });
    const totalOptions = await page.locator('[data-testid^=add-meal-option-]').count();
    const favToggle = page.locator('#m-fav');
    await favToggle.click();
    await expect(page.locator('#m-fav')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('add-meal-option-' + target.id)).toBeVisible();
    const favOptions = await page.locator('[data-testid^=add-meal-option-]').count();
    await favToggle.click();
    await expect(page.locator('#m-fav')).toHaveAttribute('aria-pressed', 'false');
    const restored = await page.locator('[data-testid^=add-meal-option-]').count();
    log('favorites.addMeal', { target: target.name, totalOptions, favOptions, restored });
    expect(favOptions).toBeLessThan(totalOptions);
    expect(restored).toBe(totalOptions);
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
  } finally {
    await clearFavorites();
  }
});
