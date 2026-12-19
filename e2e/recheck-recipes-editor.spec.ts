/// <reference types="node" />
import { test, expect } from '@playwright/test';

import { BACKEND, BASE, log, login, probeStand, wireStand } from './helpers/recheck-nav';

/**
 * k3450 / S5: перепроверка редактора блюда ДЕЙСТВИЕМ (веб + мобильный).
 * Отдельный файл, чтобы max-lines основного recheck-recipes.spec.ts не рос;
 * стендовые помощники (wireStand/login/log) - общие из helpers/recheck-nav.
 */

test.use({ serviceWorkers: 'block' });

let standReady = false;
test.beforeAll(async () => {
  standReady = await probeStand();
});
test.beforeEach(() => {
  test.skip(!standReady, 'нужен живой стенд :8080 (перепроверка k3450)');
});

const ADMIN_EMAIL = 'admin@provision.app';
let adminToken = '';

async function api(pathname: string, init: RequestInit = {}, token = ''): Promise<Response> {
  const headers: Record<string, string> = { ...((init.headers as Record<string, string>) || {}) };
  if (token) headers.authorization = 'Bearer ' + token;
  return fetch(BACKEND + '/api/v1' + pathname, { ...init, headers });
}

async function ensureToken(): Promise<string> {
  if (adminToken) return adminToken;
  const res = await api('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD || '' }),
  });
  const json = await res.json() as { accessToken: string };
  adminToken = json.accessToken;
  return adminToken;
}

async function loginAdmin(page: Parameters<typeof login>[0]): Promise<void> {
  await login(page, ADMIN_EMAIL, process.env.ADMIN_PASSWORD || '');
}

test('k3450 recipe editor web extra: категории/Esc, границы степперов, 500, офлайн, отмена удаления', async ({ page }) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const name = 'K3450 Тест S5 ' + stamp;
  const t = await ensureToken();
  let createdId: number | string | undefined;
  let failSave = true;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await wireStand(page);
    await page.route('**/api/v1/admin/recipes', async (route) => {
      if (route.request().method() === 'POST' && failSave) {
        failSave = false;
        await route.fulfill({
          status: 500,
          contentType: 'application/problem+json',
          body: JSON.stringify({ title: 'Внутренняя ошибка', detail: 'Сервер не принял блюдо (тест)' }),
        });
        return;
      }
      await route.fallback();
    });
    await loginAdmin(page);
    await page.goto(BASE + '/recipes');
    await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Новое блюдо' }).click();
    await expect(page.locator('#recipe-editor')).toBeVisible({ timeout: 10_000 });

    // 1. категории: опций = категории API + «Без категории»; Esc закрывает только дропдаун
    const cats = await (await api('/recipe-categories', {}, t)).json();
    const catCount = (Array.isArray(cats) ? cats : cats.content || []).length;
    await page.locator('#recipe-editor .dd-btn').click();
    const ddItems = await page.locator('#recipe-editor .dd-item').count();
    await page.keyboard.press('Escape');
    const ddClosedByEsc = await page.locator('#recipe-editor .dd-item').count();
    const editorAfterEsc = await page.locator('#recipe-editor').count();
    log('editor.web.categories', { catCount, ddItems, ddClosedByEsc, editorAfterEsc });
    expect(ddItems).toBe(catCount + 1);
    expect(ddClosedByEsc).toBe(0);
    expect(editorAfterEsc).toBe(1);

    // 2. границы степперов
    const lessMin = page.getByRole('button', { name: 'Меньше минут' });
    const lessServ = page.getByRole('button', { name: 'Меньше порций' });
    await lessMin.click();
    await lessMin.click();
    const cookMin = await page.locator('#recipe-cook').inputValue();
    await lessServ.click();
    const servMin = await page.locator('#recipe-servings').inputValue();
    await page.getByRole('button', { name: 'Больше минут' }).click();
    await page.getByRole('button', { name: 'Больше порций' }).click();
    const cookPlus = await page.locator('#recipe-cook').inputValue();
    const servPlus = await page.locator('#recipe-servings').inputValue();
    log('editor.web.stepperBounds', { cookMin, servMin, cookPlus, servPlus });
    expect(cookMin).toBe('0');
    expect(servMin).toBe('1');
    expect(cookPlus).toBe('1');
    expect(servPlus).toBe('2');

    // 3. валидное блюдо; отрицательное время - ошибка без запроса
    await page.locator('#recipe-name').fill(name);
    const prodSearch = page.getByRole('combobox', { name: 'Найти и добавить продукт' });
    await prodSearch.fill('картоф');
    await expect(page.locator('#recipe-editor .re-sug-item').first()).toBeVisible();
    await page.locator('#recipe-editor .re-sug-item').first().click();
    await page.locator('#recipe-editor .re-row .re-amt input').first().fill('1');
    await page.locator('#recipe-cook').fill('-5');
    await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
    const negErrors = await page.locator('#recipe-editor .re-errors li').allInnerTexts();
    log('editor.web.negativeCook', { negErrors });
    expect(negErrors.some((e) => e.includes('Время готовки'))).toBe(true);
    await page.locator('#recipe-cook').fill('0');

    // 4. сервер 500: ошибка показана, редактор и введённые данные целы
    await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
    await expect(page.locator('.toast__msg').last()).toContainText('Сервер не принял блюдо', { timeout: 10_000 });
    const editorAfter500 = await page.locator('#recipe-editor').count();
    const nameAfter500 = await page.locator('#recipe-name').inputValue();
    const rowsAfter500 = await page.locator('#recipe-editor .re-row').count();
    log('editor.web.server500', { editorAfter500, nameAfter500, rowsAfter500 });
    expect(editorAfter500).toBe(1);
    expect(nameAfter500).toBe(name);
    expect(rowsAfter500).toBe(1);

    // 5. офлайн: запрос падает, редактор и строки целы, на сервере записи нет
    const netLog: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/admin/recipes') && r.method() === 'POST') netLog.push('request'); });
    page.on('requestfailed', (r) => { if (r.url().includes('/admin/recipes')) netLog.push('failed:' + (r.failure()?.errorText ?? '')); });
    await page.context().setOffline(true);
    await page.route('**/api/v1/admin/recipes', (route) => route.abort('internetdisconnected'));
    const toastsBefore = await page.locator('.toast__msg').allInnerTexts();
    await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
    await expect(page.locator('#recipe-editor')).toBeVisible();
    await page.waitForTimeout(1200);
    const toastsAfter = await page.locator('.toast__msg').allInnerTexts();
    const offlineRows = await page.locator('#recipe-editor .re-row').count();
    const afterOffline = await (await api('/recipes?size=1000', {}, t)).json();
    const offlineSaved = (Array.isArray(afterOffline) ? afterOffline : afterOffline.content || [])
      .filter((r: { name?: string }) => r.name === name).length;
    log('editor.web.offline', { netLog, toastsBefore, toastsAfter, offlineRows, offlineSaved });
    expect(netLog.filter((x) => x === 'request').length).toBe(1);
    expect(offlineRows).toBe(1);
    expect(offlineSaved).toBe(0);
    await page.unroute('**/api/v1/admin/recipes');
    await page.context().setOffline(false);

    // 6. после online повторное сохранение проходит
    await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
    await expect(page.locator('#recipe-editor')).toHaveCount(0, { timeout: 20_000 });
    const all = await (await api('/recipes?size=1000', {}, t)).json();
    const created = (Array.isArray(all) ? all : all.content || []).find((r: { name?: string }) => r.name === name);
    createdId = created?.id;
    log('editor.web.createdAfterRetry', { found: !!created, id: created?.id });
    expect(created).toBeTruthy();

    // 7. отмена удаления: блюдо остаётся на сервере
    await page.goto(BASE + '/recipes');
    await expect(page.locator('.rm-tiles a.rm-cat').first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('dish-search').fill(name);
    await expect(page.locator('.rm-dish .rm-dish-name').first()).toBeVisible({ timeout: 15_000 });
    await page.locator('.rm-dish .rm-dish-name').first().click();
    await expect(page.getByRole('dialog', { name: 'Блюдо: ' + name })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Удалить рецепт' }).click();
    const confirmDelete = page.getByRole('button', { name: 'Удалить блюдо' });
    await expect(confirmDelete).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Отмена' }).click();
    await expect(confirmDelete).toHaveCount(0);
    const statusAfterCancel = (await api('/recipes/' + createdId, {}, t)).status;
    log('editor.web.deleteCancel', { statusAfterCancel });
    expect(statusAfterCancel).toBe(200);
  } finally {
    await page.unroute('**/api/v1/admin/recipes').catch(() => undefined);
    await page.context().setOffline(false).catch(() => undefined);
    if (createdId != null) await api('/admin/recipes/' + createdId, { method: 'DELETE' }, t).catch(() => undefined);
  }
});

test('k3450 recipe editor mobile: сохранение и reload', async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const name = 'K3450 Моб S5 ' + stamp;
  const t = await ensureToken();
  let createdId: number | string | undefined;
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await wireStand(page);
    await loginAdmin(page);
    await page.goto(BASE + '/recipes');
    await expect(page.getByTestId('recipes-page-head')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('recipes-new').click();
    await expect(page.locator('[data-recipe-editor]')).toBeVisible({ timeout: 10_000 });
    await page.locator('#recipe-name').fill(name);
    const prodSearch = page.getByRole('combobox', { name: 'Найти и добавить продукт' });
    await prodSearch.fill('картоф');
    await expect(page.locator('[data-recipe-editor] .re-sug-item').first()).toBeVisible();
    await page.locator('[data-recipe-editor] .re-sug-item').first().click();
    await page.locator('[data-recipe-editor] .re-row .re-amt input').first().fill('1');
    await page.getByTestId('recipe-instructions-input').fill('Шаг один');
    await page.getByRole('button', { name: 'Сохранить блюдо' }).click();
    await expect(page.locator('[data-recipe-editor]')).toHaveCount(0, { timeout: 20_000 });

    const all = await (await api('/recipes?size=1000', {}, t)).json();
    const created = (Array.isArray(all) ? all : all.content || []).find((r: { name?: string }) => r.name === name);
    createdId = created?.id;
    expect(created).toBeTruthy();

    // reload-эквивалент: редактор по deep link ?edit=<id> показывает значения с сервера
    await page.goto(BASE + '/recipes?edit=' + createdId);
    await expect(page.locator('[data-recipe-editor]')).toBeVisible({ timeout: 15_000 });
    const reloadedName = await page.locator('#recipe-name').inputValue();
    const reloadedRows = await page.locator('[data-recipe-editor] .re-row').count();
    const reloadedSteps = await page.getByTestId('recipe-instructions-input').inputValue();
    log('m-recipe-editor.reload', { reloadedName, reloadedRows, reloadedSteps });
    expect(reloadedName).toBe(name);
    expect(reloadedRows).toBe(1);
    expect(reloadedSteps).toBe('Шаг один');
    await page.getByRole('button', { name: 'Назад' }).click();
    await expect(page.locator('[data-recipe-editor]')).toHaveCount(0);
  } finally {
    if (createdId != null) await api('/admin/recipes/' + createdId, { method: 'DELETE' }, t).catch(() => undefined);
  }
});
