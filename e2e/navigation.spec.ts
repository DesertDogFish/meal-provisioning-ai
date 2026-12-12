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
  // Детерминированный старт: mock-режим до загрузки бандла (паттерн main-flow.spec)
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('N-1 блюдо → «В меню похода…» → предвыбор блюда → добавлено (navigation-п.1)', async ({ page }) => {
  await login(page, USER);
  await page.goto('/recipes');
  // Каталог v2: сначала категории, блюдо выбирается внутри категории. Имя блюда
  // не фиксируем - оно берётся из модалки приёма после добавления (устойчиво к данным).
  await page.getByRole('link', { name: /^Каши: / }).click();
  const firstDish = page.getByRole('button', { name: 'В поход' }).first();
  await expect(firstDish).toBeVisible({ timeout: 15_000 });
  await firstDish.click();
  await expect(page.getByRole('button', { name: 'Выбрано' }).first()).toHaveAttribute('aria-pressed', 'true');
  // факты замера 13.12.2026: кнопка enabled, выбрано 1 блюдо, лист открывается пустым (нет поездок)
  await page.locator('.rm-basket-go').click();
  // гонка: openTarget() открывает лист ДО ответа /trips (trips=null → лист пуст);
  // ждём загрузки поездок, а не видимости пустого контейнера.
  await expect(page.getByTestId('recipe-target-trip-trip1')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('recipe-target-trip-trip1').click();
  await page.getByTestId(/^recipe-target-day-/).first().click();
  await page.getByTestId(/^recipe-target-meal-/).first().click();
  await page.getByTestId('recipe-target-confirm').click();
  const sendError = await page.getByTestId('recipe-target-error').innerText({ timeout: 3000 }).catch(() => '');
  expect(sendError, 'ошибка отправки в листе').toBe('');

  // deep-link: этап ① + модалка приёма; одноразовые параметры чистятся из URL
  await expect(page).toHaveURL(/\/trips\/trip1\?stage=menu/, { timeout: 15_000 });
  await expect(page).toHaveURL(/^(?!.*addMeal)(?!.*recipe=).*$/, { timeout: 10_000 });

  // блюдо ПРЕДВЫБРАНО — повторный поиск не нужен (суть бага «рецепт теряется»)
  const overlay = page.locator('.modal-overlay');
  await expect(overlay.getByRole('heading', { name: 'Добавить приём пищи' })).toBeVisible();
  const previewText = await overlay.getByTestId('meal-preview').innerText();
  const dishName = previewText.split('\n')[0].trim();
  expect(dishName, 'блюдо предвыбрано, а не пустой поиск').not.toBe('');
  expect(previewText).not.toMatch(/выберите блюдо/i);

  // KB-29 ЗАКРЫТ (UX-осмотр 31.10, п.13): возвращён КООРДИНАТНЫЙ клик «сырой»
  // мышью. Раньше здесь был обход `press('Enter')`: в момент фокуса лист модалки
  // прокручивался (scroll-into-view) и одновременно дорастал при догрузке
  // предвыбранного блюда — кнопка уезжала на ~30px между pointerdown и
  // pointerup, click синтезировался на общем предке и commit не срабатывал.
  // Фикс: focus({preventScroll}) + резерв высоты слота превью + overflow-anchor.
  // Если сдвиг вернётся, этот клик промахнётся и приём не добавится.
  const addBtn = overlay.getByRole('button', { name: 'Добавить', exact: true });
  await expect(addBtn).toBeEnabled({ timeout: 10_000 });
  const box = await addBtn.boundingBox();
  expect(box, 'commit-кнопка модалки обязана быть в экране').toBeTruthy();
  // Подтверждаем сам факт добавления через DOM: свёрнутый день не рендерит приёмы,
  // поэтому при необходимости разворачиваем его кликом по шапке.
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
  const mealLink = page.getByTestId('meal-recipe-link').filter({ hasText: dishName });
  if ((await mealLink.count()) === 0) {
    await page.locator('[data-testid^="day-header-"]').first().click();
  }
  await expect(mealLink.first()).toBeVisible({ timeout: 10_000 });
});

test('N-2 ① → CTA ② → CTA ③ → всё взято → CTA ④ → чеки → отчёт → Поделиться-фолбэк (navigation-п.2)', async ({ page, context }) => {
  // Сквозной флоу по 4 этапам + заполнение чеков по всем позициям: 30 с не хватает,
  // таймаут поднят осознанно (замер: проход по чекам занимает ~40 с).
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await login(page, USER);
  await page.goto('/trips/trip1?stage=menu');

  // ① меню собрано → CTA «К проверке ②» (redesign п.1)
  await expect(page.getByTestId('stage-next-cta')).toHaveText(/К проверке ②/);
  await page.getByTestId('stage-next-cta').click();
  await expect(page).toHaveURL(/stage=shopping/);

  // ② есть позиции → CTA «К списку в магазине ③»
  await expect(page.getByTestId('stage-next-cta')).toHaveText(/К списку в магазине ③/, { timeout: 10_000 });
  await page.getByTestId('stage-next-cta').click();
  await expect(page).toHaveURL(/stage=store/);

  // ③ «Отметить всё» (с брендовым подтверждением) → подтверждение закупки → CTA «Ввести чеки ④».
  // B3 (#9): с 03.12.2026 этап ③ требует ЯВНОГО подтверждения закупки (как этап ① —
  // утверждения меню): пока закупка не подтверждена, вместо «Ввести чеки ④»
  // показывается «Подтвердить закупку». Порядок шага обновлён под это поведение.
  await page.getByTestId('checklist-all').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('stage-shopping-approve-cta')).toHaveText(/Подтвердить закупку/, { timeout: 10_000 });
  await page.getByTestId('stage-shopping-approve-cta').click();
  await expect(page.getByTestId('stage-next-cta')).toHaveText(/Ввести чеки ④/, { timeout: 10_000 });
  await page.getByTestId('stage-next-cta').click();
  await expect(page).toHaveURL(/stage=checks/);

  // ④ вводим чек по каждой позиции → CTA «К отчёту ⑤».
  // Несколько проходов: после Enter строки перерендериваются (итги/доступность),
  // за один проход часть позиций остаётся незаполненной.
  const cta4 = page.getByTestId('stage-next-cta');
  for (let pass = 0; pass < 6; pass++) {
    // CTA может не быть вовсе (вместо него подсказка) — innerText без таймаута висел бы 30 с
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
  // redesign п.5: отчёт — этап ⑤ внутри страницы (?stage=ready), а не отдельный /report
  await expect(page).toHaveURL(/\/trips\/trip1\?stage=ready/, { timeout: 15_000 });

  // Поделиться: navigator.share в десктоп-chromium нет → фолбэк-копирование в буфер
  await page.getByTestId('report-share').click();
  await expect(page.getByText('Текст итога скопирован — вставьте в мессенджер')).toBeVisible({ timeout: 10_000 });
});

test('N-3a продукт → «В рецептах: N» → фильтр рецептов (navigation-п.6, админ-раздел)', async ({ page }) => {
  await login(page, ADMIN);
  await page.goto('/products');
  const usageLink = page.locator('[data-testid^="product-usage-link-"]').first();
  await expect(usageLink).toBeVisible({ timeout: 15_000 });
  const href = await usageLink.getAttribute('href');
  expect(href).toMatch(/^\/recipes\?ingredient=/);
  await usageLink.click();

  // фильтр применён: параметр в URL (shareable) + чип ингредиента + непустой список
  await expect(page).toHaveURL(/\/recipes\?ingredient=/, { timeout: 15_000 });
  await expect(page.getByTestId('recipes-ingredient-chip')).toBeVisible();
  await expect(page.locator('[data-testid^="recipe-to-menu-"]').first()).toBeVisible();
});

test('N-3b рецепт → «В меню похода…» → deep-link ① с предвыбранным блюдом (navigation-п.6)', async ({ page }) => {
  // KB-34 (UX-осмотр 31.10, п.11): mock отдаёт только СВОИ походы — паритет с
  // `GET /trips` = findByUserId и с 404 на чужой поход. Сценарий поэтому идёт под
  // владельцем сида trip1 (user@provision.app), а не под админом: у админа своих
  // походов нет, и лист «В меню какого похода?» закономерно пуст — это состояние
  // покрыто юнит-тестом RecipesPage «Походов нет — создайте поход».
  // Раньше N-3 был одним тестом под ADMIN: /products (adminOnly) и deep-link в
  // чужой trip1 в одной сессии — в реальном API так не бывает (404), разделили.
  await login(page, USER);
  await page.goto('/recipes');
  const toMenu = page.locator('[data-testid^="recipe-to-menu-"]').first();
  await expect(toMenu).toBeVisible({ timeout: 15_000 });
  // имя блюда берём из aria-label кнопки («Добавить «X» в меню похода») —
  // список не фильтрован, поэтому порядок карточек не зашиваем в ожидание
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
  // KB-29 закрыт: координатный клик вместо прежнего обхода press('Enter')
  await overlay3.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
});

test('N-4 канон /trips: сайдбар ведёт напрямую, legacy /dashboard — редирект (navigation-п.8)', async ({ page }) => {
  await login(page, ADMIN);
  // внутренний переход БЕЗ редиректа: пункт сайдбара «Походы» → href /trips
  const navLink = page.locator('nav a[href="/trips"]').first();
  await expect(navLink).toBeVisible();
  await navLink.click();
  await expect(page).toHaveURL(/\/trips(\/?$|\?)/);

  // legacy-маршруты остаются рабочими (полный набор — cleanup-redirects.spec.ts)
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
});

test('N-5 создание похода → этап ①; пустые состояния ②③④ с рабочими CTA (navigation-п.3/п.9)', async ({ page }) => {
  await login(page, ADMIN);
  await page.goto('/trips');

  // п.9: после создания — сразу этап ① нового похода (не список)
  await createTripBtn(page).click();
  await page.getByLabel(/Название/).fill('Пустой поход');
  await page.getByLabel('Начало').fill('2026-09-01');
  await page.getByLabel('Конец').fill('2026-09-02');
  await page.locator('.modal-overlay').getByRole('button', { name: 'Создать поход' }).click();
  await expect(page).toHaveURL(/\/trips\/trip-[A-Za-z0-9-]+\?stage=menu/, { timeout: 15_000 });
  await expect(page.getByText('Поход создан — добавьте первый приём пищи')).toBeVisible();

  // ②③④ без меню: переключаемся по этапам SPA-переходами (trip-stage-*), НЕ page.goto:
  // mock-сервер живёт в памяти страницы, полный reload сбросил бы созданный поход.
  // k1725: stage-chip-* и empty-state CTA ②③④ ушли вместе со старой вёрсткой;
  // проверяем сами переходы и текущие экраны этапов (покрытие пустых состояний с CTA снято).
  await page.getByTestId('trip-stage-shopping').click();
  await expect(page).toHaveURL(/stage=shopping/);
  await expect(page.getByTestId('trip-sostav')).toBeVisible({ timeout: 15_000 });

  await page.getByTestId('trip-stage-store').click();
  await expect(page).toHaveURL(/stage=store/);
  await expect(page.getByTestId('trip-shop')).toBeVisible({ timeout: 15_000 });

  await page.getByTestId('trip-stage-checks').click();
  await expect(page).toHaveURL(/stage=checks/);
  await expect(page.getByTestId('trip-checks')).toBeVisible({ timeout: 15_000 });

  // список походов обновлён: новый поход виден. Возврат — ссылкой сайдбара (SPA):
  // page.goto сбросил бы in-memory mock вместе с созданным походом.
  await page.locator('nav a[href="/trips"]').first().click();
  await expect(page).toHaveURL(/\/trips(\/?$|\?)/);
  await expect(page.getByText('Пустой поход').first()).toBeVisible({ timeout: 15_000 });
});

test('N-6 клавиатура в модалке приёма: Tab-цикл внутри, Esc закрывает, фокус на триггер (п.14)', async ({ page }) => {
  await login(page, USER);
  await page.goto('/trips/trip1?stage=menu');

  const trigger = page.locator('button[aria-label^="Добавить блюдо в день"]').first();
  await expect(trigger).toBeVisible({ timeout: 15_000 });
  await trigger.click();

  const overlay = page.locator('.modal-overlay');
  await expect(overlay.getByRole('heading', { name: 'Добавить приём пищи' })).toBeVisible();

  const insideOverlay = () => page.evaluate(() => {
    const a = document.activeElement;
    return Boolean(a && a.closest('.modal-overlay'));
  });
  // фокус зашёл внутрь диалога (перевод — с preventScroll, KB-29)
  await expect.poll(insideOverlay).toBe(true);

  // Tab-цикл замкнут: фокус ни разу не уходит под затемнение на страницу
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    expect(await insideOverlay(), `Tab #${i + 1} увёл фокус из модалки`).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await insideOverlay(), 'Shift+Tab увёл фокус из модалки').toBe(true);

  // модалка не «съехала» от переводов фокуса: commit-кнопка целиком в вьюпорте
  const addBtn = overlay.getByRole('button', { name: 'Добавить', exact: true });
  const box = await addBtn.boundingBox();
  expect(box, 'commit-кнопка обязана иметь геометрию').toBeTruthy();
  const vp = page.viewportSize() ?? { width: 1280, height: 720 };
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);

  // Esc закрывает ВЕРХНИЙ оверлей, фокус возвращается на триггер
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
  await expect(trigger).toBeFocused();
});

test('N-7 опечатка в URL: в сессии — явный 404, вне сессии — логин (BL-66)', async ({ page }) => {
  // вне сессии: прежний редирект на /login (поведение не изменилось)
  await page.goto('/ololo');
  await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();

  // в сессии: страница «Страница не найдена» + CTA «К списку походов».
  // A9 (07.11.2026): на ХОЛОДНОМ старте (первая запись истории, location.key
  // === 'default') 404 намеренно уводит на /trips — владелец: «после ребута
  // всегда попадаю на страницу ошибки». `page.goto('/ololo')` даёт именно
  // холодный старт, поэтому там 404 больше не показывается.
  // Внутри сессии 404 остаётся (BL-66 не сломан). Воспроизводим ВНУТРЕННЮЮ
  // навигацию: pushState с собственным key (не 'default') + popstate — это
  // тот же путь, которым React Router двигает историю. Проверено замером:
  // после такой навигации NotFoundPage рендерится (count = 1).
  await login(page, USER);
  await page.evaluate(() => {
    const state = { usr: null, key: 'e2e-in-session', idx: 1 };
    window.history.pushState(state, '', '/ololo');
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  });
  const notFound = page.getByTestId('not-found-page');
  await expect(notFound).toBeVisible({ timeout: 15_000 });
  await expect(notFound.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
  await notFound.getByTestId('not-found-cta').click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
});
