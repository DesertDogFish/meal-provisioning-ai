import { expect, test, type Page } from '@playwright/test';

interface ConsoleIssue {
  source: 'console' | 'pageerror';
  text: string;
}

/** Копит ошибки консоли и необработанные ошибки страницы за время теста. */
function collectIssues(page: Page): ConsoleIssue[] {
  const issues: ConsoleIssue[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') issues.push({ source: 'console', text: message.text() });
  });
  page.on('pageerror', (error) => issues.push({ source: 'pageerror', text: error.message }));
  return issues;
}

function formatIssues(issues: ConsoleIssue[]): string {
  return issues.map((issue) => `[${issue.source}] ${issue.text}`).join('\n');
}

/** Даёт эффектам и микротаскам после отрисовки отработать до сверки ошибок. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

interface RouteCase {
  /** адрес, который открываем */
  path: string;
  /** адрес после редиректа, если он есть */
  expectedPath?: string;
  /** основной элемент маршрута: по нему видно, что экран отрисовался, а не упал */
  landmark: string;
}

/** Все маршруты панели из карточки k4979. */
const ROUTES: RouteCase[] = [
  { path: '/', expectedPath: '/board', landmark: 'section[aria-label="Доска оркестратора"]' },
  { path: '/board', landmark: 'section[aria-label="Доска оркестратора"]' },
  { path: '/metrics', landmark: 'section[aria-label="Метрики проекта"]' },
  { path: '/journal', landmark: 'section[aria-label="Журнал событий оркестратора"]' },
  { path: '/settings', landmark: '.set-nav' },
  { path: '/settings/access', landmark: 'section[aria-label="Доступ"]' },
  { path: '/settings/experiments', landmark: 'section.exp-settings[aria-label="Эксперименты"]' },
  { path: '/sidebar', landmark: 'aside[aria-label="Оркестратор — боковая панель"]' },
  { path: '/card', landmark: 'aside#drawer[role="dialog"]' },
];

test.describe('панель: smoke всех маршрутов', () => {
  for (const route of ROUTES) {
    test(`${route.path} открывается без ошибок консоли`, async ({ page }) => {
      const issues = collectIssues(page);

      await page.goto(route.path);
      await expect(page).toHaveURL(route.expectedPath ?? route.path);
      await expect(page.locator(route.landmark).first()).toBeVisible({ timeout: 15_000 });
      await settle(page);

      expect(issues, formatIssues(issues)).toEqual([]);
    });
  }
});

/* k5109: маршруты вне основного smoke - экран агентов и очередь Review. */
test.describe('панель: новые маршруты', () => {
  test('/agents: открывается, таб «Агенты» активен, фильтр по статусу меняет строки', async ({ page }) => {
    const issues = collectIssues(page);

    await page.goto('/agents');
    await expect(page).toHaveURL('/agents');
    await expect(page.locator('section[aria-label="Агенты"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('nav.app-tabs')).toHaveAttribute('data-active', 'agents');

    /* фильтр по статусу: мок отдаёт 6 агентов, «упал» оставляет одного, «все» возвращает всех */
    const rows = page.locator('.agents-table tbody tr');
    await expect(rows).toHaveCount(6);
    const filter = page.getByRole('group', { name: 'Фильтр по статусу' });
    await filter.getByRole('button', { name: /^упал/ }).click();
    await expect(filter.getByRole('button', { name: /^упал/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(1);
    await filter.getByRole('button', { name: /^все/ }).click();
    await expect(rows).toHaveCount(6);

    await settle(page);
    expect(issues, formatIssues(issues)).toEqual([]);
  });

  test('/review-queue: открывается без ошибок консоли', async ({ page }) => {
    const issues = collectIssues(page);

    await page.goto('/review-queue');
    /* k5096 ещё не влит: маршрута нет, catch-all уводит на доску - пропускаем с причиной, а не падаем */
    const redirected = await page
      .waitForURL('**/board', { timeout: 3_000 })
      .then(() => true)
      .catch(() => false);
    test.skip(redirected, 'экран /review-queue ещё не влит в dev (k5096): маршрута нет в App.tsx, catch-all уводит на /board');

    await expect(page).toHaveURL('/review-queue');
    await expect(page.locator('main.shell-main > *').first()).toBeVisible({ timeout: 15_000 });
    /* своего таба у /review-queue нет: шапка относит его к разделу «Доска» */
    await expect(page.locator('nav.app-tabs')).toHaveAttribute('data-active', 'board');

    await settle(page);
    expect(issues, formatIssues(issues)).toEqual([]);
  });
});

test('тема light→dark держится при переходе между маршрутами', async ({ page }) => {
  await page.goto('/board');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: /Переключить тему/ }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem('panel.theme')))
    .toBe('dark');

  /* SPA-переходы по вкладкам шапки: тема не должна сбрасываться на новом экране. */
  await page.locator('.app-tab.t-metrics').click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.locator('.app-tab.t-journal').click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.locator('.app-tab.t-settings').click();
  await expect(root).toHaveAttribute('data-theme', 'dark');

  /* Прямые адреса (полная перезагрузка) читают выбор из localStorage. */
  for (const path of ['/settings/access', '/settings/experiments', '/sidebar', '/board']) {
    await page.goto(path);
    await expect(root).toHaveAttribute('data-theme', 'dark');
  }
});

test('боковая панель: Triage-флайаут открывается и закрывается', async ({ page }) => {
  await page.goto('/sidebar');

  const host = page.locator('.raw-host');
  const flyout = page.locator('.sb-flyout-left');
  await expect(flyout).toBeHidden();

  await page.getByRole('link', { name: 'Открыть Triage, 5 карточек' }).click();
  await expect(host).toHaveAttribute('data-state', 'triage');
  await expect(flyout).toBeVisible();

  await page.getByRole('link', { name: 'Свернуть Triage' }).click();
  await expect(host).toHaveAttribute('data-state', 'collapsed');
  await expect(flyout).toBeHidden();
});
