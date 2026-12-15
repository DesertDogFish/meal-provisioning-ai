import { test, expect } from '@playwright/test';

import { wireStand, login, log, navigateInSession, apiJson, reviewToken, BACKEND, BASE } from './helpers/recheck-nav';

/**
 * k3460 (эпик mock-port-recheck): 404 (веб/мобильный), мобильное меню похода и
 * итог похода (summary) — проверка ДЕЙСТВИЕМ на живом стенде (:5173 + :8080).
 * Записи — только полигон 37 (review), всё возвращается отменой; в конце — polygon reset.
 */

function nums(text: string): number[] {
  return (text.match(/\d[\d\s\u00a0]*/g) ?? []).map((s) => Number(s.replace(/[\s\u00a0]/g, '')));
}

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
  test.skip(!standReady, 'нужен живой стенд :8080 (перепроверка k3460)');
});

/* ------------------------------------------------------------------ */
/* 1. 404 web                                                          */
/* ------------------------------------------------------------------ */

test('k3460 not-found web: 404, адрес, CTA, назад, подсказки, холодный старт, гость', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);

  // гость → /login (защищённый маршрут)
  await page.goto(BASE + '/trips/osen-2026/plan?tab=wrong');
  await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
  const guestLogin = await page.locator('#login-email, input[placeholder="ivan@example.com"]').count();
  log('not-found.web.guest', { url: page.url(), loginInputs: guestLogin });

  await login(page);
  // холодный старт неизвестного URL → /trips
  await page.goto(BASE + '/trips/osen-2026/plan?tab=wrong');
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
  const coldCards = await page.locator('[data-testid^=trip-card-]').count();
  log('not-found.web.coldStart', { url: page.url(), tripCards: coldCards });

  await navigateInSession(page);
  const heading = await page.getByRole('heading', { name: 'Такой страницы нет' }).innerText();
  const eyebrow = await page.locator('.nf-eyebrow').innerText();
  const chip = await page.locator('.nf-url b').innerText();
  const code = await page.locator('.nf-code').innerText();
  const hints = await page.locator('.nf-hint a').allInnerTexts();
  const hintLabel = await page.locator('.nf-hint span').innerText();
  const ctaText = await page.getByTestId('not-found-cta').innerText();
  const backText = await page.getByTestId('not-found-back').innerText();
  log('not-found.web.content', { code, eyebrow: eyebrow.trim(), heading, chip, ctaText, backText, hintLabel, hints });
  expect(chip).toBe('/trips/osen-2026/plan?tab=wrong');
  expect(hints).toHaveLength(4);
  expect(code).toBe('404');

  // подсказка «Продукты» → /products
  await page.locator('.nf-hint a', { hasText: 'Продукты' }).click();
  await expect(page).toHaveURL(/\/products(\?|$)/, { timeout: 15_000 });
  const afterHint = page.url();
  log('not-found.web.hintClick', { url: afterHint });

  // «Вернуться назад» возвращает на предыдущий экран (404)
  await navigateInSession(page, '/no-such-page');
  await page.getByTestId('not-found-back').click();
  await expect(page).toHaveURL(/\/products(\?|$)/, { timeout: 15_000 });
  log('not-found.web.back', { url: page.url() });

  // CTA «К списку походов» → /trips
  await navigateInSession(page, '/no-such-page-2');
  await page.getByTestId('not-found-cta').click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
  const tripsAfterCta = await page.locator('[data-testid^=trip-card-]').count();
  log('not-found.web.cta', { url: page.url(), tripCards: tripsAfterCta });
});

/* ------------------------------------------------------------------ */
/* 2. 404 mobile                                                       */
/* ------------------------------------------------------------------ */

test('k3460 not-found mobile: без топбара/часто нужно, док, CTA, назад, размеры tap', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await navigateInSession(page);

  const root = page.getByTestId('not-found-page');
  const rootBox = await root.boundingBox();
  const heading = await page.getByRole('heading', { name: 'Такой страницы нет' }).innerText();
  const chip = await page.locator('.nf-url b').innerText();
  const ctaText = await page.getByTestId('not-found-cta').innerText();
  const hintCount = await page.getByText('Часто нужно').count();
  const dockItems = await page.locator('.app-dock__item').count();
  const topbarCount = await page.locator('.topbar').count();
  const ctaBox = await page.getByTestId('not-found-cta').boundingBox();
  const backBox = await page.getByTestId('not-found-back').boundingBox();
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  log('not-found.mobile.layout', {
    heading, chip, ctaText, hintCount, dockItems, topbarCount,
    width: Math.round(rootBox?.width ?? 0), ctaH: Math.round(ctaBox?.height ?? 0),
    backH: Math.round(backBox?.height ?? 0), overflowX,
  });
  expect(hintCount).toBe(0);
  expect(dockItems).toBe(4);
  expect(topbarCount).toBe(0);
  expect(ctaBox!.height).toBeGreaterThanOrEqual(44);
  expect(backBox!.height).toBeGreaterThanOrEqual(44);

  await page.getByTestId('not-found-back').click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
  log('not-found.mobile.back', { url: page.url() });

  await navigateInSession(page, '/no-such-mobile');
  await page.getByTestId('not-found-cta').click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
  log('not-found.mobile.cta', { url: page.url() });
});

/* ------------------------------------------------------------------ */
/* 3. Мобильное меню похода                                            */
/* ------------------------------------------------------------------ */

test('k3460 mobile menu: дни, поповер людей, удаление, модалки, офлайн, этапы', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/trips/37?stage=menu');
  await expect(page.getByTestId('m-trip-menu')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('m-meal-row').first()).toBeVisible({ timeout: 30_000 });

  const days = await page.locator('.m-trip-menu .day-wrap').count();
  const meals = await page.getByTestId('m-meal-row').count();
  const mealName = await page.getByTestId('m-meal-row').first().locator('.meal-name').innerText();
  const addMealBtns = await page.getByRole('button', { name: /^Добавить блюдо в день/ }).count();
  const addProductBtns = await page.getByRole('button', { name: /^Добавить продукт в день/ }).count();
  const stageBtns = await page.locator('.stage-bar__btn').count();
  log('menu.mobile.screen', { days, meals, mealName, addMealBtns, addProductBtns, stageBtns });
  expect(days).toBe(3);
  expect(meals).toBe(1);
  expect(addMealBtns).toBe(3);
  expect(addProductBtns).toBe(3);
  expect(stageBtns).toBe(5);

  // Поповер людей: + → 5, «Отмена» — число не меняется; + → «Сохранить» — 5, затем вернуть 4.
  const chip = page.locator('[data-testid^=m-people-chip-]').first();
  const dayId = (await chip.getAttribute('data-testid'))!.replace('m-people-chip-', '');
  const initialPeopleText = (await chip.innerText()).trim();
  const initialPeople = nums(initialPeopleText)[0];
  await chip.click();
  const pop = page.getByTestId('m-people-pop');
  await expect(pop).toBeVisible();
  const popTitle = (await pop.innerText()).replace(/\s+/g, ' ');
  await pop.getByRole('button', { name: 'Больше человек' }).click();
  const draftVal = await page.getByTestId('m-people-val').innerText();
  await pop.getByRole('button', { name: 'Отмена' }).click();
  await expect(pop).toHaveCount(0);
  const afterCancel = (await chip.innerText()).trim();
  log('menu.mobile.peopleCancel', { dayId, initialPeopleText, popTitle, draftVal, afterCancel });
  expect(afterCancel).toBe(initialPeopleText);

  await chip.click();
  await page.getByRole('button', { name: 'Больше человек' }).click();
  await page.getByTestId('m-people-pop').getByRole('button', { name: 'Сохранить' }).click();
  await expect.poll(async () => (await chip.innerText()).trim()).toBe((initialPeople + 1) + ' чел');
  const token = await reviewToken();
  const dayAfter = await apiJson(token, '/api/v1/trips/37') as { days: { id: string; peopleOverride?: number | null; meals?: unknown[] }[] };
  const savedDay = dayAfter.days.find((d) => String(d.id) === dayId);
  log('menu.mobile.peopleSave', { chip: (await chip.innerText()).trim(), dayId, apiPeopleOverride: savedDay?.peopleOverride });

  // вернуть исходное число людей дня
  await chip.click();
  await page.getByRole('button', { name: 'Меньше человек' }).click();
  await page.getByTestId('m-people-pop').getByRole('button', { name: 'Сохранить' }).click();
  await expect.poll(async () => (await chip.innerText()).trim()).toBe(initialPeopleText);
  log('menu.mobile.peopleRestore', { chip: (await chip.innerText()).trim() });

  // Удаление блюда: диалог с подтверждением, «Оставить» ничего не удаляет.
  await page.locator('.meal-del').first().click();
  const delDialog = page.locator('[role=alertdialog]');
  await expect(delDialog).toBeVisible();
  const delText = (await delDialog.innerText()).replace(/\s+/g, ' ');
  await page.getByTestId('confirm-cancel').click();
  await expect(delDialog).toHaveCount(0);
  const mealsAfterCancel = await page.getByTestId('m-meal-row').count();
  log('menu.mobile.deleteCancel', { dialog: delText.slice(0, 140), mealsAfterCancel });
  expect(mealsAfterCancel).toBe(1);

  // Открытие состава блюда кликом по строке (не по крестику).
  await page.getByTestId('m-meal-row').first().click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('dialog')).toContainText('На приём', { timeout: 10_000 });
  const compText = (await page.getByRole('dialog').innerText()).replace(/\s+/g, ' ');
  const compRows = await page.getByRole('dialog').locator('.crow, .comp-row, .composition-row').count();
  log('menu.mobile.composition', { textTail: compText.slice(0, 180), rows: compRows });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // «Добавить блюдо» → модалка с поиском, закрыть Escape.
  await page.getByRole('button', { name: 'Добавить блюдо в день 2' }).click();
  const mealDialog = page.getByRole('dialog');
  await expect(mealDialog).toBeVisible({ timeout: 10_000 });
  await expect(mealDialog.getByText('Показать ещё')).toBeVisible({ timeout: 10_000 });
  const mealDialogTitle = (await mealDialog.innerText()).replace(/\s+/g, ' ').slice(0, 160);
  const mealDialogSearch = await mealDialog.locator('input').count();
  await page.keyboard.press('Escape');
  await expect(mealDialog).toHaveCount(0);
  log('menu.mobile.addMealModal', { opened: true, searchInputs: mealDialogSearch, head: mealDialogTitle });

  // «Добавить продукт» → модалка, закрыть Escape.
  await page.getByRole('button', { name: 'Добавить продукт в день 2' }).click();
  await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 10_000 });
  const prodDialogText = (await page.getByRole('dialog').first().innerText()).replace(/\s+/g, ' ').slice(0, 160);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  log('menu.mobile.addProductModal', { opened: true, head: prodDialogText });

  // Офлайн-баннер: экран продолжает работать.
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  const banner = page.getByTestId('screen-offline');
  await expect(banner).toBeVisible();
  const bannerText = await banner.innerText();
  const mealsOffline = await page.getByTestId('m-meal-row').count();
  log('menu.mobile.offline', { bannerText: bannerText.replace(/\s+/g, ' '), mealsStillVisible: mealsOffline });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(banner).toHaveCount(0);

  // Переход на этап «Итог» нижним таб-баром и назад к списку.
  await page.getByTestId('stage-bar-ready').click();
  await expect(page).toHaveURL(/stage=ready/, { timeout: 10_000 });
  await expect(page.getByTestId('m-trip-itog')).toBeVisible({ timeout: 15_000 });
  log('menu.mobile.stageNav', { url: page.url() });
  await page.getByTestId('trip-back').click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
  log('menu.mobile.back', { url: page.url() });
});

/* ------------------------------------------------------------------ */
/* 6. Итог похода (summary)                                            */
/* ------------------------------------------------------------------ */

test('k3460 summary mobile: сводка, табы, PDF, нет .trip-strip', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/trips/37?stage=ready');
  await expect(page.getByTestId('m-trip-itog')).toBeVisible({ timeout: 30_000 });

  const stripCount = await page.locator('.trip-strip').count();
  const token = await reviewToken();
  const tripsList = await apiJson(token, '/api/v1/trips') as { id: string; progress?: { totalCost?: number } }[];
  const expectedTotal = Math.round(tripsList.find((t) => String(t.id) === '37')?.progress?.totalCost ?? 0);
  const tabs = await page.locator('#rtabs [role=tab]').allInnerTexts();
  const total = await page.locator('.tim-sum-total').innerText();
  const note = await page.locator('.tim-sum-note').innerText();
  const bought = await page.locator('.tim-sum-bar-head').innerText();
  const metrics = await page.locator('.tim-sum-metric').allInnerTexts();
  log('summary.mobile.main', {
    stripCount, tabs, total: total.trim(), note: note.trim(), bought: bought.replace(/\s+/g, ' '),
    metrics: metrics.map((m) => m.replace(/\s+/g, ' ')),
  });
  expect(stripCount).toBe(0);
  expect(total.replace(/\s+/g, '')).toContain(String(expectedTotal));
  expect(metrics.length).toBe(3);

  await page.locator('#rtabs [role=tab]', { hasText: 'Меню' }).click();
  const menuDays = await page.locator('.m-itog .card-label.day-label').count();
  const menuMeals = await page.locator('.m-itog .ready-row').count();
  const menuText = (await page.locator('.m-itog').innerText()).replace(/\s+/g, ' ');
  log('summary.mobile.menuTab', { menuDays, menuMeals, hasMeal: menuText.includes('Trail mix') });

  await page.locator('#rtabs [role=tab]', { hasText: 'Закупка' }).click();
  const shopRows = await page.locator('.m-itog .ready-row').count();
  const shopLabel = (await page.locator('.m-itog .card-label.day-label').first().innerText()).replace(/\s+/g, ' ');
  log('summary.mobile.shopTab', { shopRows, shopLabel });

  await page.locator('#rtabs [role=tab]', { hasText: 'Доли' }).click();
  const shareRows = await page.locator('.m-itog .ready-row').count();
  const shareKv = (await page.locator('.m-itog .ready-kv').innerText()).replace(/\s+/g, ' ');
  log('summary.mobile.sharesTab', { shareRows, shareKv });

  await page.locator('#rtabs [role=tab]', { hasText: 'Итог' }).click();
  const [printPage] = await Promise.all([
    page.context().waitForEvent('page'),
    page.locator('#btn-print').click(),
  ]);
  await printPage.waitForLoadState('domcontentloaded');
  await expect(printPage).toHaveURL(/\/trips\/37\/print/, { timeout: 15_000 });
  await expect(printPage.locator('.print-doc')).toBeVisible({ timeout: 20_000 });
  log('summary.mobile.pdf', { url: printPage.url() });
  await printPage.close();
});

test('k3460 summary web: сводка, табы, нет .trip-strip', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await wireStand(page);
  await login(page);
  await page.goto(BASE + '/trips/37?stage=ready');
  await expect(page.getByTestId('trip-itog')).toBeVisible({ timeout: 30_000 });
  const token = await reviewToken();
  const tripsList = await apiJson(token, '/api/v1/trips') as { id: string; progress?: { totalCost?: number } }[];
  const expectedTotal = Math.round(tripsList.find((t) => String(t.id) === '37')?.progress?.totalCost ?? 0);
  const stripCount = await page.locator('.trip-strip').count();
  const total = (await page.locator('.tiw-sum-total').innerText()).trim();
  const note = (await page.locator('.tiw-sum-note').innerText()).trim();
  const bar = (await page.locator('.tiw-sum-bar-head').innerText()).replace(/\s+/g, ' ');
  const tabs = await page.locator('[data-testid=trip-itog] .subtabs [role=tab]').allInnerTexts();
  const headActions = await page.locator('.head-actions button').allInnerTexts();
  log('summary.web.main', { stripCount, total, note, bar, tabs, headActions });
  expect(stripCount).toBe(0);
  expect(total.replace(/\s+/g, '')).toContain(String(expectedTotal));

  await page.locator('[data-testid=trip-itog] .subtabs [role=tab]', { hasText: 'Меню по дням' }).click();
  const menuDays = await page.locator('[data-testid=trip-itog] .day-label').count();
  const menuMeals = await page.locator('[data-testid=trip-itog] .rowitem--link').count();
  log('summary.web.menuTab', { menuDays, menuMeals });

  await page.locator('[data-testid=trip-itog] .subtabs [role=tab]', { hasText: 'Закупка' }).click();
  const shopRows = await page.locator('[data-testid=trip-itog] .rowitem').count();
  log('summary.web.shopTab', { shopRows });

  await page.locator('[data-testid=trip-itog] .subtabs [role=tab]', { hasText: 'Кто сколько' }).click();
  const sharesText = (await page.locator('[data-testid=trip-itog]').innerText()).replace(/\s+/g, ' ');
  log('summary.web.sharesTab', { hasShare: sharesText.includes('Кто сколько'), textHead: sharesText.slice(0, 220) });

  await page.locator('[data-testid=trip-itog] .subtabs [role=tab]', { hasText: 'Итог похода' }).click();
  await expect(page.locator('.tiw-sum-total')).toBeVisible();
  log('summary.web.backToSummary', { total: (await page.locator('.tiw-sum-total').innerText()).trim() });
});
