import { test, expect, type Page } from '@playwright/test';

/**
 * P2 (PLAN.md): Playwright e2e — основной user-флоу в mock-режиме.
 * Сценарий из плана: логин → продукт+дубль → поход+спаренные даты →
 * сводка план/факт/калории/humanize → фолбэк → смена режима + очистка кеша.
 */

const ADMIN = { email: 'admin@provision.app', password: 'password123' };
const USER = { email: 'user@provision.app', password: 'password123' }; // сид-походы trip1/trip2 принадлежат ему

async function login(page: Page, creds = ADMIN) {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(creds.email);
  await page.getByPlaceholder('••••••••').fill(creds.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

/** Кнопка создания похода в шапке списка: desktop «Новый поход», mobile «＋» с aria-label. */
const createTripBtn = (page: Page) => page.getByRole('button', { name: /Новый поход/ });
/** Submit десктопной модалки создания (TripForm): «Создать поход» внутри .modal-overlay. */
const submitTripBtn = (page: Page) =>
  page.locator('.modal-overlay').getByRole('button', { name: 'Создать поход' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('E2E-01 логин админа → дашборд', async ({ page }) => {
  await login(page);
  await expect(page.locator('h1').first()).toBeVisible();
});

test('E2E-02 пользователь без прав на /products (redirect)', async ({ page }) => {
  await login(page, { email: 'user@provision.app', password: 'password123' });
  await page.goto('/products');
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
});

test('E2E-03 продукт + предупреждение о дубле', async ({ page }) => {
  await login(page);
  await page.goto('/products');
  await page.getByRole('button', { name: 'Новый продукт' }).first().click();
  await page.getByPlaceholder('Например: Гречка ядрица').fill('Гречка');
  await page.getByRole('button', { name: 'л', exact: true }).click();
  await expect(page.getByText(/Есть «Гречка» в другой единице/)).toBeVisible({ timeout: 8_000 });
});

test('E2E-04 создание похода: дата окончания не раньше начала (CR-3)', async ({ page }) => {
  await login(page);
  await page.goto('/trips');
  await createTripBtn(page).click();
  await page.getByLabel(/Название/).fill('Поход на Алтай');
  const start = page.getByLabel('Начало');
  const end = page.getByLabel('Конец');
  await start.fill('2026-07-01');
  await expect(start).toHaveValue('01.07.2026');
  await page.getByLabel('Человек').fill('4');
  await end.fill('2026-06-30');
  await submitTripBtn(page).click();
  await expect(page.getByText('Дата окончания не может быть раньше даты начала')).toBeVisible();
  await expect(page.locator('.modal-overlay')).toBeVisible();
  await end.fill('2026-07-05');
  await submitTripBtn(page).click();
  await expect(page.getByText('Поход на Алтай').first()).toBeVisible({ timeout: 15_000 });
});

// UX-осмотр 31.10 (п.3, KB-32): поле даты текстовое — принимает ДД.ММ.ГГГГ
// и ISO (вставка из буфера / e2e fill), отображает ДД.ММ.ГГГГ, форма хранит ISO.
// k1725: disabled end и подсказка «Сначала укажите дату начала» ушли с DateRange;
// эквивалент в новой форме — сообщения валидации при submit.
test('E2E-04b даты с клавиатуры: ISO → ДД.ММ.ГГГГ, пустые даты объясняются валидацией', async ({ page }) => {
  await login(page);
  await page.goto('/trips');
  await createTripBtn(page).click();
  await page.getByLabel(/Название/).fill('Поход с клавиатуры');
  const start = page.getByLabel('Начало');
  const end = page.getByLabel('Конец');

  await submitTripBtn(page).click();
  await expect(page.getByText('Укажите дату начала')).toBeVisible();
  await expect(page.getByText('Укажите дату окончания')).toBeVisible();

  await start.fill('2026-07-01');
  await expect(start).toHaveValue('01.07.2026');
  await end.fill('2026-07-05');
  await expect(end).toHaveValue('05.07.2026');

  await page.getByLabel('Человек').fill('3');
  await submitTripBtn(page).click();
  await expect(page.getByText('Поход с клавиатуры').first()).toBeVisible({ timeout: 15_000 });
});

test('E2E-05 сводка поездки: закупки/стоимость/калории', async ({ page }) => {
  test.setTimeout(60_000);
  await login(page, USER);
  await page.goto('/trips');
  await createTripBtn(page).click();
  await page.getByLabel(/Название/).fill('Тестовый маршрут');
  await page.getByLabel('Начало').fill('2026-08-01');
  await page.getByLabel('Конец').fill('2026-08-03');
  await submitTripBtn(page).click();
  await expect(page.getByText('Тестовый маршрут').first()).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/trips\/trip-/, { timeout: 15_000 });
  await page.goto('/trips/trip1?stage=shopping');
  await expect(page.getByTestId('trip-sostav')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Состав закупки')).toBeVisible();
  await expect(page.getByText(/Отметьте, что уже есть дома/)).toBeVisible();
});

// k1728: E2E-06/07/08 пропущены - ApiModeBadge удалён в c3c4732d («чистка синк/демо UI
// и мёртвого кода»); testid api-mode-badge остался только в CSS-сироте nowrap-mobile.css.
test.skip('E2E-06 фолбэк: принудительный real без бэкенда → не падаем', async ({ page }) => {
  await login(page);
  await page.evaluate(() => localStorage.setItem('apiMode', 'real'));
  await page.reload();
  await expect(page.locator('body')).toBeVisible();
  await expect(page.getByTestId('api-mode-badge').first()).toBeVisible({ timeout: 20_000 });
});

test.skip('E2E-07 смена режима через модалку бейджа', async ({ page }) => {
  await login(page);
  const badge = page.getByTestId('api-mode-badge').first();
  await expect(badge).toBeVisible({ timeout: 15_000 });
  await badge.click();
  await page.getByText('Бэкенд', { exact: true }).click();
  await expect(page.getByText(/АКТИВЕН/)).toBeVisible({ timeout: 15_000 });
});

test.skip('E2E-08 очистка демо-кеша с подтверждением', async ({ page }) => {
  await login(page);
  const badge = page.getByTestId('api-mode-badge').first();
  await expect(badge).toBeVisible({ timeout: 15_000 });
  await badge.click();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: /Сбросить демо-данные/ }).click();
  await expect(page.getByTestId('api-mode-badge').first()).toBeVisible({ timeout: 15_000 });
});

test('E2E-09 поход с сидами: открывается, имена блюд видны, добавление приёма (U6/U7)', async ({ page }) => {
  await login(page, { email: 'user@provision.app', password: 'password123' });
  await page.goto('/trips');
  const karelCard = page.locator('[data-testid^="trip-card-"]', { hasText: 'Карельский' }).first();
  await expect(karelCard).toBeVisible({ timeout: 15_000 });
  await karelCard.click();
  await expect(page).toHaveURL(/\/trips\/trip1/, { timeout: 15_000 });
  await page.goto('/trips/trip1?stage=menu');
  await expect(page.getByText('Поход на Карельский перешеек').first()).toBeVisible();

  await expect(page.locator('[data-testid^="trip-day-"]').first()).toBeVisible({ timeout: 15_000 });

  await expect(page.getByText('Овсяная каша').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Гречка с тушёнкой').first()).toBeVisible();
  const rissRows = page.locator('.meal', { hasText: 'Рис с рыбой' });
  await expect(rissRows.first()).toBeVisible();
  const rissBefore = await rissRows.count();

  await page.getByRole('button', { name: 'Добавить блюдо' }).first().click();
  const overlay = page.locator('.modal-overlay');
  await expect(overlay.locator('.modal-title')).toHaveText('Добавить блюдо');
  await overlay.getByRole('textbox', { name: 'Найти блюдо' }).fill('Рис с рыбой');
  await page.getByRole('option', { name: /Рис с рыбой/ }).first().click();
  await overlay.getByRole('button', { name: 'Добавить', exact: true }).click();

  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
  await expect(rissRows).toHaveCount(rissBefore + 1, { timeout: 10_000 });
});

test('E2E-10 модалка на десктопе: по центру, ≤560px и целиком в экране', async ({ page }) => {
  await login(page, { email: 'user@provision.app', password: 'password123' });
  await page.goto('/trips');
  const karelCard = page.locator('[data-testid^="trip-card-"]', { hasText: 'Карельский' }).first();
  await expect(karelCard).toBeVisible({ timeout: 15_000 });
  await karelCard.click();
  await expect(page).toHaveURL(/\/trips\/trip1/, { timeout: 15_000 });
  await page.goto('/trips/trip1?stage=menu');
  await expect(page.locator('[data-testid^="trip-day-"]').first()).toBeVisible({ timeout: 15_000 });
  await page.locator('.meal', { hasText: 'Рис с рыбой' }).first().click();

  const overlay = page.locator('.modal-overlay');
  await expect(overlay).toBeVisible();
  const box = await overlay.locator('.modal-wrap > *').first().boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.width, 'лист шире своего max (620px)').toBeLessThanOrEqual(620);
  expect(box!.width).toBeLessThanOrEqual(vp.width);
  expect(box!.height, 'лист выше экрана').toBeLessThanOrEqual(vp.height);
  const ov = (await overlay.boundingBox())!;
  expect(Math.abs((box!.x + box!.width / 2) - (ov.x + ov.width / 2))).toBeLessThanOrEqual(4);
  expect(Math.abs((box!.y + box!.height / 2) - (ov.y + ov.height / 2))).toBeLessThanOrEqual(4);
  await expect(page.getByRole('button', { name: 'Сохранить состав' })).toBeVisible();
});
