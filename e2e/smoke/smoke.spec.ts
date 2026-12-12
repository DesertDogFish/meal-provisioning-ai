import { test, expect, type Page } from '@playwright/test';

/**
 * E2E-5 (`tasks/e2e-baseline.md` подзадача 5): smoke-набор для гейта.
 *
 * Зачем отдельный каталог, а не `--grep @smoke` по существующим спекам:
 *  - теги в 10 спеках пришлось бы расставлять по всему `e2e/`, а smoke-кейсы
 *    «показательные», а не «все подряд»;
 *  - спеки тяжёлые (main-flow.spec 16 КБ, mobile.spec 25 КБ): копировать их сюда
 *    запрещено условием задачи — здесь только САМЫЕ короткие сценарии;
 *  - `playwright.config.ts` раздаёт файлы проектам по `testMatch`/`testIgnore` по
 *    пути: `mobile.spec.ts` уходит в mobile-390/mobile-360, остальные — в chromium.
 *    Файл `e2e/smoke/*.spec.ts` попадает ТОЛЬКО в проект `chromium`, поэтому
 *    3 проекта конфига не дублируют smoke-прогон и не тянут WebKit.
 *
 * Что проверяем (5 кейсов, mock-режим):
 *  - `@smoke` S-1 логин → список походов (жив бандл, mock-сервер, auth);
 *  - `@smoke` S-2 создание похода с датами → сразу его страница (главный флоу);
 *  - `@smoke` S-3 открытие сид-похода по карточке (список → детали);
 *  - `@smoke` S-4 навигация этапов: `?stage=` и CTA «Далее» (связность экранов);
 *  - `@smoke` S-5 опечатка в URL → логин без сессии, 404 в сессии (BL-66).
 *
 * Запуск: `npm run test:e2e:smoke` (весь каталог) или
 * `npm run test:e2e:smoke -- --grep "@smoke"` (по тегу — тот же набор).
 *
 * ВАЖНО (R6): эти тесты НЕ прогонялись в песочнице агента — spawn заблокирован
 * (EPERM). Селекторы и ожидания собраны из тестов, зелёных по базлайну
 * (`tasks/e2e-baseline.md`), но факт зелёного прогона подтверждает только CI.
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

test.beforeEach(async ({ page }) => {
  // Детерминированный старт (как в main-flow/navigation): mock-режим до загрузки
  // бандла — client читает 'apiMode' при старте. localStorage целиком не чистим:
  // это снесло бы accessToken и залогиненные тесты отбрасывались бы на /login.
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('S-1 @smoke логин админа → список походов', async ({ page }) => {
  await login(page);
  // дошли до защищённого экрана: hero-заголовок (PageHero → h1) и кнопка создания живы
  await expect(page.getByRole('heading', { name: 'Походы' })).toBeVisible({ timeout: 15_000 });
  await expect(createTripBtn(page)).toBeVisible();
});

test('S-2 @smoke создание похода → открывается его страница', async ({ page }) => {
  await login(page);
  await page.goto('/trips');
  await createTripBtn(page).click();
  await page.getByLabel(/Название/).fill('Smoke поход');
  await page.getByLabel('Начало').fill('2026-07-01');
  await page.getByLabel('Конец').fill('2026-07-03');
  await page.getByLabel('Человек').fill('2');
  // Submit модалки называется «Создать поход» — скоупим на оверлей, чтобы не поймать
  // одноимённые кнопки под ним; модалки рендерятся порталом в .modal-overlay (см. main-flow E2E-04)
  await page.locator('.modal-overlay').getByRole('button', { name: 'Создать поход' }).click();
  // redesign п.9: после создания приложение сразу открывает поход на этапе ① (не список)
  await expect(page).toHaveURL(/\/trips\/trip-[A-Za-z0-9-]+\?stage=menu/, { timeout: 15_000 });
});

test('S-3 @smoke открытие сид-похода по карточке', async ({ page }) => {
  await login(page, USER);
  await page.goto('/trips');
  const karelCard = page.locator('[data-testid^="trip-card-"]', { hasText: 'Карельский' }).first();
  await expect(karelCard).toBeVisible({ timeout: 15_000 });
  await karelCard.click();
  // карточка открывает поход на его текущем этапе — сверяем id в URL
  await expect(page).toHaveURL(/\/trips\/trip1(\?|$)/, { timeout: 15_000 });
});

test('S-4 @smoke навигация по этапам: ?stage= и таб-бар этапов', async ({ page }) => {
  // Таб-бар этапов - мобильная навигация: на десктопе его нет (проверено прогоном 12.12).
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, USER);
  await page.goto('/trips/trip1?stage=menu');
  // этап ① собран → CTA ведёт на ② и ③; дальше идут SPA-переходы кликом
  // (page.goto сбросил бы in-memory mock вместе с данными страницы — navigation N-5)
  // CTA «Далее» удалён вместе с мёртвыми CTA (dcaf4598): навигация - таб-бар этапов,
  // на десктопе он тоже виден (web-shell.css: @media min-width 1024px).
  await expect(page.getByTestId('stage-bar-menu')).toHaveAttribute('aria-current', 'step', { timeout: 15_000 });
  await page.getByTestId('stage-bar-shopping').click();
  await expect(page).toHaveURL(/stage=shopping/);
  await page.getByTestId('stage-bar-store').click();
  await expect(page).toHaveURL(/stage=store/);
  await page.getByTestId('stage-bar-checks').click();
  await expect(page).toHaveURL(/stage=checks/);
});

test('S-5 @smoke опечатка в URL: вне сессии — логин, в сессии — 404 (BL-66)', async ({ page }) => {
  // 1) вне сессии: прежний редирект на /login (как navigation N-7)
  await page.goto('/ololo');
  await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();

  // 2) в сессии: 404 + CTA «К списку походов» (как navigation N-7 / cleanup-redirects R4).
  // A9 (07.11.2026): на ХОЛОДНОМ старте (`location.key === 'default'`, что даёт
  // `page.goto`) 404 намеренно уводит на /trips. Внутри сессии 404 остаётся —
  // воспроизводим внутреннюю навигацию pushState с собственным key.
  await login(page, USER);
  await page.evaluate(() => {
    const state = { usr: null, key: 'e2e-in-session', idx: 1 };
    window.history.pushState(state, '', '/ololo');
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  });
  const notFound = page.getByTestId('not-found-page');
  await expect(notFound.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('not-found-cta').click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
});
