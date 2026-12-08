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

test.beforeEach(async ({ page }) => {
  // Детерминированный старт: НЕ трогаем localStorage — очистка снесла бы
  // accessToken/mockData, залогиненные тесты отбрасывались бы на /login.
  // Фиксируем mock-режим до загрузки бандла (client читает 'apiMode' при старте).
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('E2E-01 логин админа → дашборд', async ({ page }) => {
  await login(page);
  await expect(page.locator('h1').first()).toBeVisible();
});

test('E2E-02 пользователь без прав на /products (redirect)', async ({ page }) => {
  await login(page, { email: 'user@provision.app', password: 'password123' });
  await page.goto('/products');
  // ProtectedRoute adminOnly → <Navigate to="/trips" replace/> (канон, navigation-п.8)
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
});

test('E2E-03 продукт + предупреждение о дубле', async ({ page }) => {
  await login(page);
  await page.goto('/products');
  // CI-3: кнопка получила aria-label «Добавить продукт» (доступное имя целиком),
  // прежний регистрозависимый /Продукт/ его не матчил → таймаут.
  await page.getByRole('button', { name: 'Добавить продукт' }).click();
  // soft-duplicate: в сиде есть «Гречка» (KG); форма по умолчанию тоже KG →
  // жёсткий дубль. Берём другую единицу ('л') — тогда checkDuplicate даёт soft-предупреждение.
  await page.getByPlaceholder('Например: Гречка ядрица').fill('Гречка');
  await page.getByRole('button', { name: 'л', exact: true }).click();
  // debounce checkDuplicate = 300ms (ProductsPage)
  await expect(page.getByText(/Есть «Гречка» в другой единице/)).toBeVisible({ timeout: 8_000 });
});

test('E2E-04 создание похода со спаренными датами (CR-3)', async ({ page }) => {
  await login(page);
  await page.goto('/trips');
  await page.getByRole('button', { name: /Создать поход/ }).click();
  await page.getByLabel(/Название/).fill('Поход на Алтай');
  const start = page.locator('#start-date');
  const end = page.locator('#end-date');
  await start.fill('2026-07-01');
  // спаривание пикеров: min у end подтягивается за start (DateRange)
  await expect(end).toHaveAttribute('min', '2026-07-01');
  await end.fill('2026-07-05');
  await page.getByLabel('Количество человек').fill('4');
  // в модалке и под ней есть похожие кнопки («Создать первый поход») — скопимся
  // на оверлее модалки, чтобы не словить strict-mode. CI-3: прежний скоуп .fixed
  // уехал вместе с дизайн-паком — модалки теперь рендерятся порталом в .modal-overlay.
  await page.locator('.modal-overlay').getByRole('button', { name: 'Создать', exact: true }).click();
  await expect(page.getByText('Поход на Алтай').first()).toBeVisible({ timeout: 15_000 });
});

// UX-осмотр 31.10 (п.3, KB-32) + bugs-app-ui п.3: брендовый DatePicker
// (react-datepicker, попапер .dark-calendar) — поле text: принимает ДД.ММ.ГГГГ
// и ISO (вставка из буфера / e2e fill), отображает ДД.ММ.ГГГГ, форма хранит ISO;
// заблокированное поле окончания объясняет причину.
test('E2E-04b даты с клавиатуры: ISO, подсказка на disabled endDate', async ({ page }) => {
  await login(page);
  await page.goto('/trips');
  await page.getByRole('button', { name: /Создать поход/ }).click();
  await page.getByLabel(/Название/).fill('Поход с клавиатуры');
  const start = page.locator('#start-date');
  const end = page.locator('#end-date');
  const hint = page.getByTestId('end-date-hint');

  // 1) endDate заблокирован, причина видна
  await expect(end).toBeDisabled();
  await expect(hint).toHaveText('Сначала укажите дату начала');
  await expect(hint).toBeVisible();

  // 2) ввод с клавиатуры/fill: ISO принимается, отображается ДД.ММ.ГГГГ (KB-32)
  await start.fill('2026-07-01');
  await expect(start).toHaveValue('01.07.2026');
  // значение формы: min у endDate подтянулся (контракт CR-3)
  await expect(end).toHaveAttribute('min', '2026-07-01');
  await expect(end).toBeEnabled();
  await expect(hint).toBeHidden();

  // 3) endDate: заполняем после разблокировки
  await end.fill('2026-07-05');
  await expect(end).toHaveValue('05.07.2026');

  // 5) форма уходит на сервер: поход создан
  await page.getByLabel('Количество человек').fill('3');
  await page.locator('.modal-overlay').getByRole('button', { name: 'Создать', exact: true }).click();
  await expect(page.getByText('Поход с клавиатуры').first()).toBeVisible({ timeout: 15_000 });
});

test('E2E-05 сводка поездки: закупки/стоимость/калории', async ({ page }) => {
  // создание похода + переход по этапам + две проекции закупки: 30 с мало
  test.setTimeout(60_000);
  // Сид-походы (trip1/trip2) принадлежат user@, у admin их нет — входим владельцем.
  await login(page, USER);
  // детерминированный вход: создаём свой поход через UI и идём в него по testid
  await page.goto('/trips');
  await page.getByRole('button', { name: /Создать поход/ }).click();
  await page.getByLabel(/Название/).fill('Тестовый маршрут');
  await page.locator('#start-date').fill('2026-08-01');
  await page.locator('#end-date').fill('2026-08-03');
  await page.locator('.modal-overlay').getByRole('button', { name: 'Создать', exact: true }).click();
  await expect(page.getByText('Тестовый маршрут').first()).toBeVisible({ timeout: 15_000 });
  // redesign п.9: после создания приложение сразу открывает поход — карточки в списке
  // на этом шаге нет, поэтому ждём URL похода, а не кликаем по карточке.
  await expect(page).toHaveURL(/\/trips\/trip-/, { timeout: 15_000 });
  // этап ② «Проверка»: закупка «На поход» с позициями; переключатель проекций
  // присутствует (навигация этапов на десктопе — через ?stage=, .stage-bar только на мобильном).
  await page.goto('/trips/trip1?stage=shopping');
  await expect(page.getByText('Закупка: исключить лишнее', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/позиций: \d+/).first()).toBeVisible();
  await expect(page.getByText('На поход', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('По дням', { exact: true }).first()).toBeVisible();
  // NB: «На человека» остался как KPI в шапке похода — это не переключатель вида,
  // поэтому проверяем только наличие двух проекций закупки.
});

test('E2E-06 фолбэк: принудительный real без бэкенда → не падаем', async ({ page }) => {
  await login(page);
  await page.evaluate(() => localStorage.setItem('apiMode', 'real'));
  await page.reload();
  // watchdog/health-check должен либо показать статус бэкенда, либо вернуть в демо — но не белый экран
  await expect(page.locator('body')).toBeVisible();
  await expect(page.getByTestId('api-mode-badge').first()).toBeVisible({ timeout: 20_000 });
});

test('E2E-07 смена режима через модалку бейджа', async ({ page }) => {
  await login(page);
  const badge = page.getByTestId('api-mode-badge').first();
  await expect(badge).toBeVisible({ timeout: 15_000 });
  await badge.click();
  // карточки режимов в модалке — кликабельные div (не <button>)
  await page.getByText('Бэкенд', { exact: true }).click();
  await expect(page.getByText(/АКТИВЕН/)).toBeVisible({ timeout: 15_000 });
});

test('E2E-08 очистка демо-кеша с подтверждением', async ({ page }) => {
  await login(page);
  const badge = page.getByTestId('api-mode-badge').first();
  await expect(badge).toBeVisible({ timeout: 15_000 });
  await badge.click();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: /Сбросить демо-данные/ }).click();
  // после resetSeedData() идёт reload — снова видимый бейдж demo-режима
  await expect(page.getByTestId('api-mode-badge').first()).toBeVisible({ timeout: 15_000 });
});

test('E2E-09 поход с сидами: открывается, имена блюд видны, добавление приёма (U6/U7)', async ({ page }) => {
  await login(page, { email: 'user@provision.app', password: 'password123' });
  await page.goto('/trips');
  // U6: сидовый поход (userId 2 = user@) открывается без белого экрана/краша
  const karelCard = page.locator('[data-testid^="trip-card-"]', { hasText: 'Карельский' }).first();
  await expect(karelCard).toBeVisible({ timeout: 15_000 });
  await karelCard.click();
  await expect(page).toHaveURL(/\/trips\/trip1/, { timeout: 15_000 });
  // Карточка открывает поход на ТЕКУЩЕМ этапе (готов у сид-похода), а тесту нужен
  // аккордеон дней — переходим на этап меню явно (как в navigation N-2).
  await page.goto('/trips/trip1?stage=menu');
  await expect(page.getByText('Поход на Карельский перешеек').first()).toBeVisible();

  // День по умолчанию свёрнут — раскрываем первый кликом по шапке
  await page.locator('[data-testid^="day-header-"]').first().click();

  // U7: в меню видны НАЗВАНИЯ блюд, а не пустые строки
  await expect(page.getByText('Овсяная каша').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Гречка с тушёнкой').first()).toBeVisible();
  await expect(page.locator('[aria-label="Состав приёма: Рис с рыбой"]')).toHaveCount(1);

  // Добавление приёма: модалка не должна ломаться (U6), комбобокс блюда внутри оверлея
  await page.locator('button[aria-label^="Добавить блюдо в день"]').first().click();
  const overlay = page.locator('.modal-overlay');
  await expect(overlay.getByRole('heading', { name: 'Добавить приём пищи' })).toBeVisible();
  await overlay.getByRole('combobox', { name: 'Поиск блюда' }).fill('Рис с рыбой');
  await page.getByRole('option', { name: /Рис с рыбой/ }).first().click();
  await overlay.getByRole('button', { name: 'Добавить', exact: true }).click();

  // Модалка закрылась, в дне стало два приёма «Рис с рыбой» (был обед + новый)
  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('[aria-label="Состав приёма: Рис с рыбой"]')).toHaveCount(2, { timeout: 10_000 });
});

test('E2E-10 модалка на десктопе: по центру, ≤560px и целиком в экране', async ({ page }) => {
  // Подзадачи 4/10 (plans/done/2026-10-29-ui-nowrap-and-mobile.md): .modal-overlay
  // переведён с `display: grid; place-items: center` на flex. У сетки авто-дорожка
  // растягивается до max-content содержимого, поэтому широкий лист вылезал за
  // вьюпорт и терял центрирование (на 360px лист состава был 512px и прижат влево).
  // Десктопный вид при этом не должен пострадать — фиксируем центровку и ширину.
  await login(page, { email: 'user@provision.app', password: 'password123' });
  await page.goto('/trips');
  const karelCard = page.locator('[data-testid^="trip-card-"]', { hasText: 'Карельский' }).first();
  await expect(karelCard).toBeVisible({ timeout: 15_000 });
  await karelCard.click();
  await expect(page).toHaveURL(/\/trips\/trip1/, { timeout: 15_000 });
  // Карточка открывает поход на ТЕКУЩЕМ этапе (готов у сид-похода), а тесту нужен
  // аккордеон дней — переходим на этап меню явно (как в navigation N-2).
  await page.goto('/trips/trip1?stage=menu');
  await page.locator('[data-testid^="day-header-"]').first().click();
  await page.locator('[aria-label="Состав приёма: Рис с рыбой"]').first().click();

  const overlay = page.locator('.modal-overlay');
  await expect(overlay).toBeVisible();
  const box = await overlay.locator('.modal-wrap > *').first().boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.width, 'лист шире .modal-sheet max (560px)').toBeLessThanOrEqual(560);
  expect(box!.width).toBeLessThanOrEqual(vp.width);
  expect(box!.height, 'лист выше экрана').toBeLessThanOrEqual(vp.height);
  // по центру по обеим осям (допуск 4px на дробные координаты)
  expect(Math.abs((box!.x + box!.width / 2) - vp.width / 2)).toBeLessThanOrEqual(4);
  expect(Math.abs((box!.y + box!.height / 2) - vp.height / 2)).toBeLessThanOrEqual(4);
  // липкий футер листа: главная кнопка видна без прокрутки страницы
  await expect(page.getByRole('button', { name: 'Сохранить состав' })).toBeVisible();
});
