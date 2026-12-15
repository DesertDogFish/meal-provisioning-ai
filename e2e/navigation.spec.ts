import { test, expect, type Page } from '@playwright/test';

/**
 * План plans/done/2026-10-31-ux-audit-navigation.md (п.10): e2e-регресс связности.
 * Сценарии:
 *  N-1 «блюдо → в меню → предвыбор → добавлено» (п.1);
 *  N-2 «① → CTA ② → CTA ③ → отметить всё → CTA ④ → отчёт → Поделиться-фолбэк» (п.2);
 *  N-3a «продукт → в рецептах → фильтр» (п.6, админ-раздел) и
 *  N-3b «рецепт → в меню похода → deep-link ①» (п.6; KB-34 — под владельцем похода);
 *  N-4 канон /trips и редиректы (п.8; полный набор легаси-маршрутов —
 *      cleanup-redirects.spec.ts, здесь — что внутренние переходы идут БЕЗ редиректа);
 *  N-5 пустые состояния всех этапов (п.3) + создание похода открывает этап ① (п.9);
 *  N-6 клавиатурный контракт модалки приёма: Tab-цикл, Esc, возврат фокуса (п.14).
 * Прогон в песочнице агента — библиотечным chromium (KB-16), полный runner — CI (BL-32).
 */

const ADMIN = { email: 'admin@provision.app', password: 'password123' };
const USER = { email: 'user@provision.app', password: 'password123' };

async function login(page: Page, creds = ADMIN) {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(creds.email);
  await page.getByPlaceholder('••••••••').fill(creds.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

/** Кнопка создания похода в шапке списка: desktop «Новый поход», mobile «＋» с aria-label. */
const createTripBtn = (page: Page) => page.getByRole('button', { name: /Новый поход/ });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('N-1 блюдо → «В поход» → лист выбора → добавлено (navigation-п.1)', async ({ page }) => {
  await login(page, USER);
  await page.goto('/recipes');
  await page.getByRole('link', { name: /^Каши: / }).click();
  await page.getByRole('button', { name: 'В поход' }).first().click();
  await page.locator('.rm-basket-go').click();
  await expect(page.getByTestId('recipe-target-trip-trip1')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('recipe-target-trip-trip1').click();
  await page.getByTestId(/^recipe-target-day-/).first().click();
  await page.getByTestId(/^recipe-target-meal-/).first().click();
  await page.getByTestId('recipe-target-confirm').click();
  await expect(page.getByText(/Добавлено 1 — день \d+ похода/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('recipe-target-sheet')).toHaveCount(0);
});

// k1730 (13.12.2026): N-2 устарел - CTA-цепочки ①→④ в коде больше нет (tasks/e2e-k1730.md).
test.skip('N-2 ① → CTA ② → CTA ③ → всё взято → CTA ④ → чеки → отчёт → Поделиться-фолбэк (navigation-п.2)', async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    // eslint-disable-next-line no-empty -- хранилище страницы может быть недоступно: очистка не критична для сценария
    try { localStorage.clear(); localStorage.setItem('apiMode', 'mock'); } catch {  }
    // eslint-disable-next-line no-empty -- удаление базы может быть недоступно: сценарий работает и с ней
    try { indexedDB.deleteDatabase('ProvisionDB'); } catch {  }
  });
  await login(page, USER);
  await page.goto('/trips/trip1?stage=menu');

  await expect(page.getByTestId('stage-next-cta')).toHaveText(/К проверке ②/, { timeout: 15_000 });
  await page.getByTestId('stage-next-cta').click();
  await expect(page).toHaveURL(/stage=shopping/);

  await expect(page.getByTestId('stage-next-cta')).toHaveText(/К списку в магазине ③/, { timeout: 10_000 });
  await page.getByTestId('stage-next-cta').click();
  await expect(page).toHaveURL(/stage=store/);

  await page.getByTestId('checklist-all').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('stage-shopping-approve-cta')).toHaveText(/Подтвердить закупку/, { timeout: 10_000 });
  await page.getByTestId('stage-shopping-approve-cta').click();
  await expect(page.getByTestId('stage-next-cta')).toHaveText(/Ввести чеки ④/, { timeout: 10_000 });
  await page.getByTestId('stage-next-cta').click();
  await expect(page).toHaveURL(/stage=checks/);

  const cta4 = page.getByTestId('stage-next-cta');
  for (let pass = 0; pass < 6; pass++) {
    const label = (await cta4.count()) ? await cta4.innerText({ timeout: 1000 }).catch(() => '') : '';
    if (/К отчёту ⑤/.test(label)) break;
    const actualInputs = page.locator('input[data-testid^="actual-input-"]');
    const n = await actualInputs.count();
    expect(n, 'в сид-походе должны быть позиции для чека').toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const input = actualInputs.nth(i);
      if (await input.isDisabled().catch(() => true)) continue;
      const v = await input.inputValue().catch(() => '100');
      if (v && v !== '0') continue;
      await input.fill('100');
      await input.press('Enter');
    }
  }
  await expect(cta4).toHaveText(/К отчёту ⑤/, { timeout: 15_000 });
  await page.getByTestId('stage-next-cta').click();
  await expect(page).toHaveURL(/\/trips\/trip1\?stage=ready/, { timeout: 15_000 });

  await page.getByTestId('report-share').click();
  await expect(page.getByText('Текст итога скопирован — вставьте в мессенджер')).toBeVisible({ timeout: 10_000 });
});

test('N-3a продукт → «В рецептах: N» → фильтр рецептов (navigation-п.6, админ-раздел)', async ({ page }) => {
  await login(page, ADMIN);
  await page.goto('/products');
  const usageLink = page.locator('a.usage-link').first();
  await expect(usageLink).toBeVisible({ timeout: 15_000 });
  const href = await usageLink.getAttribute('href');
  expect(href).toMatch(/^\/recipes\?ingredient=/);
  await usageLink.click();

  await expect(page).toHaveURL(/\/recipes\?ingredient=/, { timeout: 15_000 });
  await expect(page.getByTestId('recipes-page-head')).toBeVisible({ timeout: 15_000 });
});

// k1730 (13.12.2026): N-3b устарел - per-dish «В меню похода…» заменён корзиной; тот же путь
// добавления в поход покрыт переписанным N-1, а deep-link ① с предвыбранным блюдом относится
// к удалённой модалке.
test.skip('N-3b рецепт → «В меню похода…» → deep-link ① с предвыбранным блюдом (navigation-п.6)', async ({ page }) => {
  await login(page, USER);
  await page.goto('/recipes');
  const toMenu = page.locator('[data-testid^="recipe-to-menu-"]').first();
  await expect(toMenu).toBeVisible({ timeout: 15_000 });
  const label = (await toMenu.getAttribute('aria-label')) ?? '';
  const recipeName = label.replace(/^Добавить «(.+)» в меню похода$/, '$1');
  expect(recipeName.length).toBeGreaterThan(0);
  await toMenu.click();

  await expect(page.getByTestId('recipe-to-menu-sheet')).toBeVisible();
  await page.getByTestId('menu-sheet-trip-trip1').click();
  await page.getByTestId(/^menu-sheet-day-/).first().click();
  await expect(page).toHaveURL(/\/trips\/trip1\?stage=menu/, { timeout: 15_000 });
  const overlay3 = page.locator('.modal-overlay');
  await expect(overlay3.getByRole('heading', { name: 'Добавить приём пищи' })).toBeVisible();
  await expect(overlay3.getByTestId('meal-preview')).toContainText(recipeName);
  await overlay3.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
});

test('N-4 канон /trips: сайдбар ведёт напрямую, legacy /dashboard — редирект (navigation-п.8)', async ({ page }) => {
  await login(page, ADMIN);
  const navLink = page.locator('nav a[href="/trips"]').first();
  await expect(navLink).toBeVisible();
  await navLink.click();
  await expect(page).toHaveURL(/\/trips(\/?$|\?)/);

  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
});

test('N-5 создание похода → этап ①; пустые состояния ②③④ с рабочими CTA (navigation-п.3/п.9)', async ({ page }) => {
  await login(page, ADMIN);
  await page.goto('/trips');

  await createTripBtn(page).click();
  await page.getByLabel(/Название/).fill('Пустой поход');
  await page.getByLabel('Начало').fill('2026-09-01');
  await page.getByLabel('Конец').fill('2026-09-02');
  await page.locator('.modal-overlay').getByRole('button', { name: 'Создать поход' }).click();
  await expect(page).toHaveURL(/\/trips\/trip-[A-Za-z0-9-]+\?stage=menu/, { timeout: 15_000 });
  await expect(page.getByText('Поход создан — добавьте первый приём пищи')).toBeVisible();

  await page.getByTestId('trip-stage-shopping').click();
  await expect(page).toHaveURL(/stage=shopping/);
  await expect(page.getByTestId('trip-sostav')).toBeVisible({ timeout: 15_000 });

  await page.getByTestId('trip-stage-store').click();
  await expect(page).toHaveURL(/stage=store/);
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 15_000 });

  await page.getByTestId('trip-stage-checks').click();
  await expect(page).toHaveURL(/stage=checks/);
  await expect(page.getByTestId('trip-checks')).toBeVisible({ timeout: 15_000 });

  await page.locator('nav a[href="/trips"]').first().click();
  await expect(page).toHaveURL(/\/trips(\/?$|\?)/);
  await expect(page.getByText('Пустой поход').first()).toBeVisible({ timeout: 15_000 });
});

test('N-6 клавиатура в модалке приёма: Tab-цикл внутри, Esc закрывает, фокус на триггер (п.14)', async ({ page }) => {
  await login(page, USER);
  await page.goto('/trips/trip1?stage=menu');

  const trigger = page.getByRole('button', { name: 'Добавить блюдо' }).first();
  await expect(trigger).toBeVisible({ timeout: 15_000 });
  await trigger.click();

  const overlay = page.locator('.modal-overlay');
  await expect(overlay.locator('.modal-title')).toHaveText('Добавить блюдо');

  const insideOverlay = () => page.evaluate(() => {
    const a = document.activeElement;
    return Boolean(a && a.closest('.modal-overlay'));
  });
  await expect.poll(insideOverlay).toBe(true);

  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    expect(await insideOverlay(), `Tab #${i + 1} увёл фокус из модалки`).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await insideOverlay(), 'Shift+Tab увёл фокус из модалки').toBe(true);

  const addBtn = overlay.getByRole('button', { name: 'Добавить', exact: true });
  const box = await addBtn.boundingBox();
  expect(box, 'commit-кнопка обязана иметь геометрию').toBeTruthy();
  const vp = page.viewportSize() ?? { width: 1280, height: 720 };
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);

  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
  await expect(trigger).toBeFocused();
});

test('N-7 опечатка в URL: в сессии — явный 404, вне сессии — логин (BL-66)', async ({ page }) => {
  await page.goto('/ololo');
  await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();

  await login(page, USER);
  await page.evaluate(() => {
    const state = { usr: null, key: 'e2e-in-session', idx: 1 };
    window.history.pushState(state, '', '/ololo');
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  });
  const notFound = page.getByTestId('not-found-page');
  await expect(notFound).toBeVisible({ timeout: 15_000 });
  await expect(notFound.getByRole('heading', { name: 'Такой страницы нет' })).toBeVisible();
  await notFound.getByTestId('not-found-cta').click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
});
