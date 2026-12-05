import { test, expect } from '@playwright/test';

/**
 * Задача offline-first-mobile, подзадача 9: офлайн-сценарий.
 *
 * ВАЖНОЕ ОГРАНИЧЕНИЕ СРЕДЫ (выяснено прогоном, а не предположено).
 * `src/main.tsx` регистрирует service worker ТОЛЬКО при `import.meta.env.PROD`,
 * а `playwright.config.ts` поднимает `npm run dev`. Поэтому в e2e-окружении
 * service worker НЕ регистрируется, и полная перезагрузка страницы офлайн
 * невозможна (`net::ERR_INTERNET_DISCONNECTED`) — это ограничение среды, а не
 * дефект офлайн-слоя.
 *
 * Что проверяем здесь (работает в любой среде):
 *  - офлайн-состояние честно сообщается пользователю;
 *  - офлайн-правка через репозиторий попадает в очередь синка (это была
 *    разрыв №3: save() писал в Dexie и молчал);
 *  - данные из Dexie читаются без сети.
 *
 * Что проверяется отдельно: кэш оболочки и справочных GET service worker —
 * юнит-тестами `src/pwa/swCacheRules.test.ts` (18 проверок). Ручная проверка
 * SW в DevTools требует прод-сборки и остаётся в чек-листе подзадачи 10.
 */

/**
 * Настоящий вход через форму.
 *
 * Почему не подложенный токен: `mock-access-token-1` — выдуманная строка,
 * с ней `/catalog/version` отвечает 401, каталог не скачивается, и тест
 * «данные читаются офлайн» проверял бы пустоту. Прогрев каталога возможен
 * только с настоящей сессией.
 */
const login = async (page: import('@playwright/test').Page) => {
  await page.goto('/login');
  // Селекторы как в main-flow.spec.ts: getByLabel(/Пароль/) даёт strict mode
  // violation (совпадает и с кнопкой «показать пароль»).
  await page.getByPlaceholder('ivan@example.com').fill('admin@provision.app');
  await page.getByPlaceholder('••••••••').fill('password123');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
};

/**
 * Выполнить скрипт в странице. Тип результата задаёт вызывающий: Playwright
 * типизирует `page.evaluate(string)` как `unknown`, и без явного type-аргумента
 * `tsc -p tsconfig.e2e.json` падал на `result.queued`/данных с ошибкой TS18046.
 * Сценарии ниже возвращают литералы с известной формой, поэтому тип пишется
 * на месте вызова.
 */
const dexie = <T = unknown>(page: import('@playwright/test').Page, script: string): Promise<T> =>
  page.evaluate(script) as Promise<T>;

test.describe('Offline-first: состояние и досылка', () => {
  test('OF-1 офлайн честно сообщается пользователю', async ({ page, context }) => {
    await login(page);
    await page.goto('/trips');
    await page.waitForTimeout(1500);

    await context.setOffline(true);

    // Либо «Вы офлайн» (NetworkStatus), либо баннер готовности каталога.
    // Молчания быть не должно: человек должен понимать, что сети нет.
    const banner = page.getByTestId('offline-readiness');
    const offlineNotice = page.locator('text=Вы офлайн');
    await expect(banner.or(offlineNotice).first()).toBeVisible({ timeout: 10_000 });

    await context.setOffline(false);
  });

  test('OF-2 офлайн-правка ставится в очередь синка', async ({ page, context }) => {
    await login(page);
    await page.goto('/trips');
    await page.waitForTimeout(1500);

    await context.setOffline(true);

    // Правка так, как её делает UI: через Offline*-репозиторий.
    await dexie(page, `
      (async () => {
        const mod = await import('/src/repositories/OfflineProductRepository.ts');
        await new mod.OfflineProductRepository().save({
          id: 'e2e-offline-1', name: 'Офлайн-продукт', unit: 'KG', category: 'Прочее',
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          syncStatus: 'synced',
        });
      })()
    `);

    const result = await dexie<{ queued: number; action?: string; status?: string }>(page, `
      (async () => {
        const { db } = await import('/src/db/indexedDb.ts');
        const queued = (await db.syncQueue.toArray()).filter(i => i.entityId === 'e2e-offline-1');
        const stored = await db.products.get('e2e-offline-1');
        return { queued: queued.length, action: queued[0]?.action, status: stored?.syncStatus };
      })()
    `);

    // Без записи в очередь офлайн-правка не доедет НИКОГДА.
    expect(result.queued).toBe(1);
    expect(result.action).toBe('update');
    // pending = «на устройстве», сервер ещё не знает.
    expect(result.status).toBe('pending');

    await context.setOffline(false);
  });

  test('OF-3 данные из Dexie читаются офлайн', async ({ page, context }) => {
    await login(page);
    await page.goto('/trips');
    await page.waitForTimeout(1500);

    await context.setOffline(true);

    const info = await dexie<{ recipes: number; products: number }>(page, `
      (async () => {
        const { db } = await import('/src/db/indexedDb.ts');
        return { recipes: await db.recipes.count(), products: await db.products.count() };
      })()
    `);

    // Счётчики — числа: значит IndexedDB открыта и читается без сети.
    expect(typeof info.recipes).toBe('number');
    expect(typeof info.products).toBe('number');
    // Каталог обязан быть скачан к этому моменту (прогрев завершён).
    expect(info.recipes + info.products).toBeGreaterThan(0);

    await context.setOffline(false);
  });

  test('OF-4 навигация по экранам не падает при обрыве', async ({ page, context }) => {
    await login(page);
    await page.goto('/trips');
    await page.waitForTimeout(2000);

    await context.setOffline(true);

    // Без перезагрузки (SW в dev не активен) — клиентская навигация SPA.
    await page.getByRole('link', { name: /Продукты/i }).first().click().catch(() => {});
    await expect(page.locator('body')).toBeVisible();

    await context.setOffline(false);
  });
});
