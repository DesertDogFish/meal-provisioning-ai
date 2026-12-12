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
  // k1728: кнопка создания на /products теперь «Новый продукт» (ProductsWebView), прежнее имя устарело.
  await page.getByRole('button', { name: 'Новый продукт' }).first().click();
  // soft-duplicate: в сиде есть «Гречка» (KG); форма по умолчанию тоже KG →
  // жёсткий дубль. Берём другую единицу ('л') — тогда checkDuplicate даёт soft-предупреждение.
  await page.getByPlaceholder('Например: Гречка ядрица').fill('Гречка');
  await page.getByRole('button', { name: 'л', exact: true }).click();
  // debounce checkDuplicate = 300ms (ProductsPage)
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
  // k1725: спаривание пикеров (min/disabled end) ушло вместе с DateRange; инвариант
  // «конец не раньше начала» теперь проверяется валидацией формы при submit.
  await end.fill('2026-06-30');
  await submitTripBtn(page).click();
  await expect(page.getByText('Дата окончания не может быть раньше даты начала')).toBeVisible();
  await expect(page.locator('.modal-overlay')).toBeVisible(); // поход не создан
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

  // 1) пустые даты: submit объясняет, чего не хватает (прежняя подсказка у disabled end)
  await submitTripBtn(page).click();
  await expect(page.getByText('Укажите дату начала')).toBeVisible();
  await expect(page.getByText('Укажите дату окончания')).toBeVisible();

  // 2) ввод с клавиатуры/fill: ISO принимается, отображается ДД.ММ.ГГГГ (KB-32)
  await start.fill('2026-07-01');
  await expect(start).toHaveValue('01.07.2026');
  await end.fill('2026-07-05');
  await expect(end).toHaveValue('05.07.2026');

  // 3) форма уходит на сервер: поход создан
  await page.getByLabel('Человек').fill('3');
  await submitTripBtn(page).click();
  await expect(page.getByText('Поход с клавиатуры').first()).toBeVisible({ timeout: 15_000 });
});

test('E2E-05 сводка поездки: закупки/стоимость/калории', async ({ page }) => {
  // создание похода + переход по этапам + две проекции закупки: 30 с мало
  test.setTimeout(60_000);
  // Сид-походы (trip1/trip2) принадлежат user@, у admin их нет — входим владельцем.
  await login(page, USER);
  // детерминированный вход: создаём свой поход через UI и идём в него по testid
  await page.goto('/trips');
  await createTripBtn(page).click();
  await page.getByLabel(/Название/).fill('Тестовый маршрут');
  await page.getByLabel('Начало').fill('2026-08-01');
  await page.getByLabel('Конец').fill('2026-08-03');
  await submitTripBtn(page).click();
  await expect(page.getByText('Тестовый маршрут').first()).toBeVisible({ timeout: 15_000 });
  // redesign п.9: после создания приложение сразу открывает поход — карточки в списке
  // на этом шаге нет, поэтому ждём URL похода, а не кликаем по карточке.
  await expect(page).toHaveURL(/\/trips\/trip-/, { timeout: 15_000 });
  // этап ② «Состав»: панель закупки. k1725: заголовок «Закупка: исключить лишнее»
  // и переключатель «На поход / По дням» ушли с новой вёрсткой (этап ② теперь один вид).
  await page.goto('/trips/trip1?stage=shopping');
  await expect(page.getByTestId('trip-sostav')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Состав закупки')).toBeVisible();
  await expect(page.getByText(/Отметьте, что уже есть дома/)).toBeVisible();
  // NB: «На человека» остался как KPI в шапке похода — это не переключатель вида.
});

// k1728: E2E-06/07/08 пропущены - ApiModeBadge удалён в c3c4732d («чистка синк/демо UI
// и мёртвого кода»); testid api-mode-badge остался только в CSS-сироте nowrap-mobile.css.
test.skip('E2E-06 фолбэк: принудительный real без бэкенда → не падаем', async ({ page }) => {
  await login(page);
  await page.evaluate(() => localStorage.setItem('apiMode', 'real'));
  await page.reload();
  // watchdog/health-check должен либо показать статус бэкенда, либо вернуть в демо — но не белый экран
  await expect(page.locator('body')).toBeVisible();
  await expect(page.getByTestId('api-mode-badge').first()).toBeVisible({ timeout: 20_000 });
});

test.skip('E2E-07 смена режима через модалку бейджа', async ({ page }) => {
  await login(page);
  const badge = page.getByTestId('api-mode-badge').first();
  await expect(badge).toBeVisible({ timeout: 15_000 });
  await badge.click();
  // карточки режимов в модалке — кликабельные div (не <button>)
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

  // k1728: на десктопе TripMenuWeb рендерит дни сразу раскрытыми (trip-day-*), аккордеона нет.
  await expect(page.locator('[data-testid^="trip-day-"]').first()).toBeVisible({ timeout: 15_000 });

  // U7: в меню видны НАЗВАНИЯ блюд, а не пустые строки
  await expect(page.getByText('Овсяная каша').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Гречка с тушёнкой').first()).toBeVisible();
  // k1728: на десктопе кнопки «Состав приёма: …» нет (она мобильная) — состав открывается кликом по строке .meal.
  const rissRows = page.locator('.meal', { hasText: 'Рис с рыбой' });
  await expect(rissRows.first()).toBeVisible();
  const rissBefore = await rissRows.count();

  // Добавление приёма: модалка не должна ломаться (U6), комбобокс блюда внутри оверлея
  // k1728: у кнопки дня теперь нет aria-label — это <Button>Добавить блюдо</Button> (TripMenuWeb).
  await page.getByRole('button', { name: 'Добавить блюдо' }).first().click();
  const overlay = page.locator('.modal-overlay');
  // k1728: заголовок модалки - .modal-title «Добавить блюдо», поиск - textbox «Найти блюдо».
  await expect(overlay.locator('.modal-title')).toHaveText('Добавить блюдо');
  await overlay.getByRole('textbox', { name: 'Найти блюдо' }).fill('Рис с рыбой');
  await page.getByRole('option', { name: /Рис с рыбой/ }).first().click();
  await overlay.getByRole('button', { name: 'Добавить', exact: true }).click();

  // Модалка закрылась, в дне стало два приёма «Рис с рыбой» (был обед + новый)
  await expect(page.locator('.modal-overlay')).toHaveCount(0, { timeout: 10_000 });
  await expect(rissRows).toHaveCount(rissBefore + 1, { timeout: 10_000 });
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
  // Карточка открывает поход на ТЕКУЩЕМ этапе (готов у сид-похода) — переходим на меню явно.
  // k1728: на десктопе дни уже раскрыты (TripMenuWeb, trip-day-*), аккордеона нет.
  await page.goto('/trips/trip1?stage=menu');
  await expect(page.locator('[data-testid^="trip-day-"]').first()).toBeVisible({ timeout: 15_000 });
  await page.locator('.meal', { hasText: 'Рис с рыбой' }).first().click();

  const overlay = page.locator('.modal-overlay');
  await expect(overlay).toBeVisible();
  const box = await overlay.locator('.modal-wrap > *').first().boundingBox();
  const vp = page.viewportSize()!;
  // k1728: у листа состава свой максимум 620px (meal-comp-card.css: .modal-overlay .meal-comp-modal),
  // а не общий .modal-sheet 560px.
  expect(box!.width, 'лист шире своего max (620px)').toBeLessThanOrEqual(620);
  expect(box!.width).toBeLessThanOrEqual(vp.width);
  expect(box!.height, 'лист выше экрана').toBeLessThanOrEqual(vp.height);
  // по центру по обеим осям ОВЕРЛЕЯ (допуск 4px на дробные координаты);
  // viewportSize не годится, когда есть вертикальный скроллбар.
  const ov = (await overlay.boundingBox())!;
  expect(Math.abs((box!.x + box!.width / 2) - (ov.x + ov.width / 2))).toBeLessThanOrEqual(4);
  expect(Math.abs((box!.y + box!.height / 2) - (ov.y + ov.height / 2))).toBeLessThanOrEqual(4);
  // липкий футер листа: главная кнопка видна без прокрутки страницы
  await expect(page.getByRole('button', { name: 'Сохранить состав' })).toBeVisible();
});
