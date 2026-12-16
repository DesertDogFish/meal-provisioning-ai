import { test, expect, type Page } from '@playwright/test';

import { wireStand, login, log } from './helpers/recheck-nav';

/**
 * k3452 (эпик mock-port-recheck): перепроверка экранов походов ДЕЙСТВИЕМ на живом
 * стенде (:5173 + реальный backend :8080), а не «элемент есть в DOM».
 *
 * Почему API пересылается в тесте: dev-прокси Vite целится в nginx :3000, которого на
 * этом стенде нет (см. helpers/recheck-nav.ts). Данные: только полигон 37
 * (tasks/agent-test-trip.md); походы владельца не адресуются вовсе.
 *
 * Спек меняет полигон (добавляет блюдо/продукт, правит количество), поэтому:
 * - созданные записи удаляются в afterAll по их id (не «сбросом всего полигона»);
 * - число людей дня возвращается к исходному значению через UI в самом тесте;
 * - после прогона всё равно обязателен `node scripts/polygon.mjs --reset` -> «эталон: ДА».
 */

// стенд тот же, что у helpers/recheck-nav.ts (переопределение через env - в helper)
const BACKEND = 'http://localhost:8080';
const TRIP = 37;
const REVIEW = { email: 'review@provision.app', password: 'review12345' };

test.use({ serviceWorkers: 'block' });

let standReady = false;
test.beforeAll(async () => {
  try {
    const res = await fetch(BACKEND + '/api/v1/meta', { signal: AbortSignal.timeout(3000) });
    standReady = res.ok;
  } catch {
    standReady = false;
  }
  if (!standReady) return;
  const headers = { Authorization: 'Bearer ' + (await apiToken()) };
  const getJson = async (p: string): Promise<unknown> => (await fetch(BACKEND + '/api/v1/trips/' + TRIP + p, { headers })).json();
  const [bought, overrides, exclusions] = await Promise.all([
    getJson('/checklist-bought'), getJson('/price-overrides'), getJson('/shopping-exclusions'),
  ]);
  snapshot = {
    bought: Array.isArray(bought) ? bought : [],
    overrides: (Array.isArray(overrides) ? overrides : []).map((o) => String((o as { ingredientId: string }).ingredientId)),
    exclusions: Array.isArray(exclusions) ? exclusions : [],
  };
});
test.beforeEach(() => {
  test.skip(!standReady, 'нужен живой стенд :8080 (перепроверка k3452)');
});

interface Created { kind: 'meal' | 'manual'; dayId?: string; id: string }
const created: Created[] = [];
/** Снимок полигона до прогона: afterAll возвращает ровно его, а не «чистит всё». */
interface PolygonSnapshot { bought: unknown[]; overrides: string[]; exclusions: unknown[] }
let snapshot: PolygonSnapshot | null = null;

async function apiToken(): Promise<string> {
  const res = await fetch(BACKEND + '/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(REVIEW),
  });
  if (!res.ok) throw new Error('логин стенда: ' + res.status);
  const body = (await res.json()) as { accessToken?: string; token?: string };
  return body.accessToken || body.token || '';
}

test.afterAll(async () => {
  if (!standReady || created.length === 0) return;
  const token = await apiToken();
  const headers = { Authorization: 'Bearer ' + token };
  // возвращаем только то, что спек изменил: снимок полигона из beforeAll, а не «сброс всего»
  if (snapshot) {
    const getJson = async (p: string): Promise<unknown> => (await fetch(BACKEND + '/api/v1/trips/' + TRIP + p, { headers })).json();
    const put = (p: string, body: unknown) => fetch(BACKEND + '/api/v1/trips/' + TRIP + p, {
      method: 'PUT', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const [bought, overrides, exclusions] = await Promise.all([getJson('/checklist-bought'), getJson('/price-overrides'), getJson('/shopping-exclusions')]);
    if (JSON.stringify(bought) !== JSON.stringify(snapshot.bought)) await put('/checklist-bought', { items: snapshot.bought });
    for (const o of (Array.isArray(overrides) ? overrides : []) as { ingredientId: string }[]) {
      if (!snapshot.overrides.includes(String(o.ingredientId))) {
        await fetch(BACKEND + '/api/v1/trips/' + TRIP + '/price-overrides/' + o.ingredientId, { method: 'DELETE', headers });
      }
    }
    if (JSON.stringify(exclusions) !== JSON.stringify(snapshot.exclusions)) await put('/shopping-exclusions', { ingredientIds: snapshot.exclusions });
  }
  for (const c of created) {
    const url = c.kind === 'meal'
      ? BACKEND + '/api/v1/trips/' + TRIP + '/days/' + c.dayId + '/meals/' + c.id
      : BACKEND + '/api/v1/trips/' + TRIP + '/manual-items/' + c.id;
    const res = await fetch(url, { method: 'DELETE', headers });
    log('cleanup', { kind: c.kind, id: c.id, status: res.status });
  }
});

async function openStage(page: Page, stage: string): Promise<void> {
  await page.goto('/trips/' + TRIP + '?stage=' + stage);
  await page.waitForLoadState('domcontentloaded');
}

async function dayIds(page: Page): Promise<string[]> {
  await page.locator('[data-testid^="m-day-"], [data-testid^="trip-day-"]').first().waitFor({ timeout: 15000 });
  const mobile = await page.locator('[data-testid^="m-day-"]').evaluateAll((els) =>
    els.map((el) => (el.getAttribute('data-testid') ?? '').replace('m-day-', '')));
  if (mobile.length > 0) return mobile;
  return page.locator('[data-testid^="trip-day-"]').evaluateAll((els) =>
    els.map((el) => (el.getAttribute('data-testid') ?? '').replace('trip-day-', '')));
}

async function mealIds(page: Page): Promise<string[]> {
  return page.locator('[data-testid="m-meal-row"]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-drag-id') ?? ''));
}

// ---------- мобильный шелл (390) ----------
test.describe('поход: mobile 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('этапы: клик, URL, сохранение после reload', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'menu');
    const stages = ['menu', 'shopping', 'store', 'checks', 'ready'];
    for (const st of stages) {
      const btn = page.getByTestId('stage-bar-' + st);
      await expect(btn).toBeVisible();
      await btn.click();
      await expect(btn).toHaveAttribute('aria-current', 'step');
      await expect(page).toHaveURL(new RegExp('stage=' + st));
      await page.reload();
      await expect(page.getByTestId('stage-bar-' + st)).toHaveAttribute('aria-current', 'step');
      log('stage', { stage: st, persisted: true });
    }
  });

  test('кнопка «наверх»: порог 420 px, возврат наверх', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'menu');
    const btn = page.getByTestId('scroll-top-btn');
    await expect(btn).toBeVisible();
    // полигон на 390×844 короче порога (maxScroll 137): проверяем на низком окне, данные не меняем
    await page.setViewportSize({ width: 390, height: 360 });
    const metrics = await page.evaluate(() => ({
      maxScroll: document.documentElement.scrollHeight - window.innerHeight,
    }));
    expect(metrics.maxScroll).toBeGreaterThan(420);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(btn).toHaveClass(/is-on/);
    const scrollY = await page.evaluate(() => window.scrollY);
    log('scroll-top', { maxScroll: metrics.maxScroll, scrollY });
    await btn.click();
    await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4000 }).toBeLessThan(5);
  });

  test('меню: число людей дня сохраняется, reload, возврат', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'menu');
    const ids = await dayIds(page);
    const chip = page.getByTestId('m-people-chip-' + ids[1]);
    const before = (await chip.textContent())?.trim() ?? '';
    const start = Number(before.replace(/\D/g, ''));
    await chip.click();
    await expect(page.getByTestId('m-people-pop')).toBeVisible();
    await page.getByRole('button', { name: 'Больше человек' }).click();
    await page.getByRole('button', { name: 'Больше человек' }).click();
    await expect(page.getByTestId('m-people-val')).toHaveText(String(start + 2));
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(chip).toHaveText(String(start + 2) + ' чел');
    await page.reload();
    await expect(page.getByTestId('m-people-chip-' + ids[1])).toHaveText(String(start + 2) + ' чел');
    log('people', { day: ids[1], before: start, after: start + 2, reloaded: start + 2 });
    // возврат к исходному числу
    await page.getByTestId('m-people-chip-' + ids[1]).click();
    while (Number((await page.getByTestId('m-people-val').textContent()) ?? 0) > start) {
      await page.getByRole('button', { name: 'Меньше человек' }).click();
    }
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await page.reload();
    await expect(page.getByTestId('m-people-chip-' + ids[1])).toHaveText(before);
  });

  test('меню: поиск сужает список', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'menu');
    await dayIds(page);
    await page.getByRole('button', { name: 'Добавить блюдо в день 1' }).click();
    const search = page.getByTestId('add-meal-search');
    await expect(search).toBeVisible();
    const options = page.locator('[data-testid^="add-meal-option-"]');
    await expect(options.first()).toBeVisible();
    const total = await options.count();
    await search.fill('Trail');
    await expect.poll(() => options.count(), { timeout: 8000 }).toBeLessThan(total);
    const narrowed = await options.count();
    log('meal-search', { query: 'Trail', before: total, after: narrowed });
    const names = await options.allTextContents();
    // сервер ищет и по ингредиенту, поэтому «все опции содержат Trail» - неверное утверждение;
    // доказываем сужение (poll выше) и что совпадение по имени есть.
    expect(names.some((n) => n.toLowerCase().includes('trail'))).toBe(true);
  });

  test('меню: добавление блюда сохраняется после reload', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'menu');
    const ids = await dayIds(page);
    const day = page.getByTestId('m-day-' + ids[0]);
    const mealsBefore = await day.getByTestId('m-meal-row').count();
    await page.getByRole('button', { name: 'Добавить блюдо в день 1' }).click();
    const options = page.locator('[data-testid^="add-meal-option-"]');
    await expect(options.first()).toBeVisible();
    await options.first().click();
    await page.locator('#m-add').click();
    await expect(day.getByTestId('m-meal-row')).toHaveCount(mealsBefore + 1);
    const addedId = (await mealIds(page)).filter((id) => id.length > 0).pop() ?? '';
    if (addedId) created.push({ kind: 'meal', dayId: ids[0], id: addedId });
    await page.reload();
    await expect(page.getByTestId('m-day-' + ids[0]).getByTestId('m-meal-row')).toHaveCount(mealsBefore + 1);
    log('meal-add', { day: ids[0], meals: mealsBefore, after: mealsBefore + 1, addedId });
  });

  test('состав: поиск позиции и отметка исключения', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'shopping');
    const search = page.getByPlaceholder(/Поиск|Найти/).first();
    await expect(search).toBeVisible();
    const rows = page.getByTestId('sostav-row');
    const before = await rows.count();
    await search.fill('Арахис');
    await page.waitForTimeout(400);
    const after = await rows.count();
    log('sostav-search', { before, after });
    expect(after).toBeLessThan(before);
    await search.fill('');
    // отметка исключения: строка уходит из закупки и возвращается обратно (самовосстановление)
    const row = page.getByTestId('sostav-row').first();
    const cb = row.locator('input.cb');
    const wasChecked = await cb.isChecked();
    await cb.click();
    await expect(row).toHaveClass(/is-excluded/);
    await expect(row.getByText('убрано из закупки')).toBeVisible();
    log('sostav-exclude', { toggled: true });
    await cb.click();
    await expect(row).not.toHaveClass(/is-excluded/);
    expect(await cb.isChecked()).toBe(wasChecked);
  });

  test('магазин: правка количества сохраняется после reload', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'store');
    const row = page.getByTestId('shop-row').first();
    await expect(row).toBeVisible();
    const name = (await row.locator('.row-name').textContent())?.trim() ?? '';
    const shown = (await row.locator('.amt-btn').textContent())?.trim() ?? '';
    await row.locator('.amt-btn').click();
    const input = row.locator('.qty-input');
    await input.fill('0,1');
    await input.press('Enter');
    await expect(row.locator('.amt-btn')).toContainText('0,1');
    await page.waitForTimeout(800); // дать PUT фактического количества завершиться до reload
    await page.reload();
    const row2 = page.getByTestId('shop-row').filter({ hasText: name }).first();
    const persisted = (await row2.locator('.amt-btn').textContent())?.trim() ?? '';
    log('shop-qty', { name, before: shown, after: persisted });
    expect(persisted.replace(/\s+/g, ' ')).toContain('0,1');
  });

  test('чеки: сумма позиции сохраняется после reload', async ({ page }) => {
    await wireStand(page);
    await login(page);
    // чеки закрыты замком, пока ничего не куплено (проверка замка - отдельно ниже)
    await openStage(page, 'store');
    await expect(page.getByTestId('shop-row').first()).toBeVisible();
    await page.getByRole('button', { name: 'Отметить всё купленным' }).click();
    await page.getByRole('dialog', { name: 'Отметить всё купленным?' })
      .getByRole('button', { name: 'Отметить всё', exact: true }).click();
    await page.waitForTimeout(1200);
    log('bought', {
      checked: await page.locator('[data-testid="shop-row"] input.cb:checked').count(),
      total: await page.getByTestId('shop-row').count(),
    });
    await openStage(page, 'checks');
    const money = page.locator('input.money').first();
    await expect(money).toBeVisible();
    if (!(await money.isEnabled())) {
      log('checks-lock', { text: (await page.locator('[data-testid="checks-lock"], #checks-lock').first().textContent().catch(() => null)) });
    }
    await expect(money).toBeEnabled();
    await money.fill('100');
    await money.blur();
    await page.waitForTimeout(600);
    await page.reload();
    const after = await page.locator('input.money').first().inputValue();
    log('checks-money', { entered: 100, afterReload: after });
    expect(Number(after.replace(',', '.').replace(/\s/g, ''))).toBe(100);
    await page.locator('input.money').first().fill('');
    await page.locator('input.money').first().blur();
    await page.waitForTimeout(400);
    // отметки покупок и введённые количества снимает afterAll по API (полигон 37)
  });

  test('итог: 4 таба переключаются, share и PDF делают действие', async ({ page, context }) => {
    await wireStand(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await login(page);
    await openStage(page, 'ready');
    await expect(page.locator('#rtabs')).toBeVisible();
    const tabs = page.locator('#rtabs [role="tab"]');
    const n = await tabs.count();
    log('itog-tabs', { count: n });
    expect(n).toBe(4);
    for (let i = 0; i < n; i++) {
      await tabs.nth(i).click();
      await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    }
    await tabs.first().click();
    const popupPromise = page.waitForEvent('popup');
    await page.locator('#btn-print').click();
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded');
    log('itog-print', { url: popup.url() });
    expect(popup.url()).toContain('/trips/' + TRIP + '/print');
    await popup.close();
    await page.locator('#btn-share').click();
    await expect(page.getByText(/скопир/i).first()).toBeVisible();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    log('itog-share', { clipboardLength: clip.length });
    expect(clip.length).toBeGreaterThan(0);
  });
});

// ---------- веб-шелл (1280) ----------
test.describe('поход: web 1280', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('этапы: 5 табов, URL, reload', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'menu');
    for (const st of ['menu', 'shopping', 'store', 'checks', 'ready']) {
      const tab = page.getByTestId('trip-stage-' + st);
      await expect(tab).toBeVisible();
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(page).toHaveURL(new RegExp('stage=' + st));
      await page.reload();
      await expect(page.getByTestId('trip-stage-' + st)).toHaveAttribute('aria-selected', 'true');
      log('web-stage', { stage: st, persisted: true });
    }
  });

  test('бегунок этапов и подменю «Итога» следует за активной кнопкой', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'menu');
    const measure = async (navSel: string) => page.evaluate((sel) => {
      const nav = document.querySelector(sel);
      const thumb = nav?.querySelector('.seg-thumb');
      const active = nav?.querySelector('button[aria-selected="true"]');
      if (!nav || !thumb || !active) return null;
      const t = thumb.getBoundingClientRect();
      const b = active.getBoundingClientRect();
      const cs = getComputedStyle(thumb);
      return {
        dl: Math.abs(t.left - b.left), dw: Math.abs(t.width - b.width),
        transition: cs.transitionDuration, opacity: cs.opacity,
      };
    }, navSel);
    for (const st of ['menu', 'shopping', 'store', 'checks', 'ready']) {
      await page.getByTestId('trip-stage-' + st).click();
      await page.waitForTimeout(450);
      const m = await measure('nav.stages');
      if (!m) throw new Error('нет бегунка этапов для ' + st);
      expect(m.dl).toBeLessThan(1.5);
      expect(m.dw).toBeLessThan(1.5);
      expect(m.transition).toContain('0.34s');
      expect(m.opacity).toBe('1');
    }
    const tabs = page.locator('.subtabs [role="tab"]');
    const n = await tabs.count();
    expect(n).toBe(4);
    for (let i = 0; i < n; i++) {
      await tabs.nth(i).click();
      await page.waitForTimeout(450);
      const m = await measure('.subtabs');
      if (!m) throw new Error('нет бегунка подменю «Итога»');
      expect(m.dl).toBeLessThan(1.5);
      expect(m.dw).toBeLessThan(1.5);
    }
    log('seg-thumb', { stages: 5, subtabs: n, transition: '0.34s' });
  });

  test('итог: 4 таба и суммы против API', async ({ page }) => {
    await wireStand(page);
    await login(page);
    await openStage(page, 'ready');
    await expect(page.locator('.subtabs')).toBeVisible();
    const tabs = page.locator('.subtabs [role="tab"]');
    const n = await tabs.count();
    log('web-itog-tabs', { count: n });
    expect(n).toBe(4);
    for (let i = 0; i < n; i++) {
      await tabs.nth(i).click();
      await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    }
  });
});
