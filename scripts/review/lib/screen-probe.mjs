/**
 * Общие шаги проб экранов ревью (`scripts/review/`).
 *
 * Зачем: пробы ① Меню, ② Состав, Походы, Блюда, Продукты, Настройки, Синхронизация
 * и Вход проверяют одно и то же разными селекторами: экран открылся, состояния
 * (пусто / ошибка / офлайн) видны, данные читаются. Здесь это написано один раз,
 * чтобы проба была про свой экран, а не про ожидания.
 *
 * Формат вывода и `check`/`finish` остаются в `harness.mjs`.
 */
import { APP } from '../../parity/lib/session.mjs';

/** База приложения: APP_URL важнее дефолта session.mjs (как в temp-trip.openStage). */
export const appBase = () => (process.env.APP_URL || APP).replace(/\/$/, '');

/** Текст узла без nbsp и лишних пробелов (иначе сравнения строк ломаются). */
export const norm = (v) => String(v ?? '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Открыть путь приложения и дождаться корня экрана.
 * Возвращает true, если корень появился (иначе false — проба сама решит, что это значит).
 */
export async function gotoPath(page, path, rootSelector, timeout = 20000) {
  await page.goto(appBase() + path, { waitUntil: 'domcontentloaded' });
  if (rootSelector) {
    const ok = await page.waitForSelector(rootSelector, { timeout }).then(() => true).catch(() => false);
    await page.waitForTimeout(600);
    return ok;
  }
  await page.waitForTimeout(600);
  return true;
}

/** Текст первого узла по селектору ('' если нет). */
export async function textOf(page, selector) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return '';
  return norm(await el.textContent().catch(() => ''));
}

/** Видим ли узел (селектор или locator). */
export async function isVisible(page, target) {
  const loc = typeof target === 'string' ? page.locator(target).first() : target;
  return loc.isVisible().catch(() => false);
}

/** Сколько узлов по селектору. */
export async function countOf(page, selector) {
  return page.locator(selector).count().catch(() => 0);
}

/**
 * Срез состояний экрана: офлайн-баннер, ошибка, скелетон, пусто, корень.
 * Читает те же testid, что контракт k1997 (`ScreenStateViews`).
 */
export async function snapStates(page, rootSelector = '') {
  return page.evaluate((root) => {
    const sp = (v) => String(v ?? '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    const scope = root ? document.querySelector(root) : document;
    const q = (s) => (scope ? scope.querySelector(s) : document.querySelector(s));
    return {
      root: root ? Boolean(scope) : true,
      offline: Boolean(q('[data-testid="screen-offline"]')),
      offlineText: sp(q('[data-testid="screen-offline"]')?.textContent),
      error: sp(q('[data-testid="screen-error"]')?.textContent),
      skeleton: Boolean(q('[data-testid="screen-skeleton"]')),
      empty: sp(q('.empty, [data-testid$="-empty"]')?.textContent),
      retry: Boolean(q('[data-testid="screen-error"] button')),
    };
  }, rootSelector).catch(() => ({ root: false, offline: false, error: '', skeleton: false, empty: '', retry: false }));
}

/**
 * Выполнить fn в состоянии «нет сети» и вернуть сеть назад даже при исключении.
 * Патчит только контекст браузера пробы (navigator.onLine), бэкенд не трогает.
 */
export async function withOffline(page, fn) {
  await page.context().setOffline(true);
  try {
    await page.waitForTimeout(500);
    return await fn();
  } finally {
    await page.context().setOffline(false).catch(() => {});
    await page.waitForTimeout(400);
  }
}

/** Заблокировать запросы по шаблону (для ветки ошибки). Возвращает шаблон. */
export async function blockApi(page, pattern) {
  await page.route(pattern, (route) => route.abort());
  return pattern;
}

/** Снять блокировку, поставленную blockApi. */
export async function unblockApi(page, pattern) {
  await page.unroute(pattern).catch(() => {});
}

/** Нажать кнопку повтора в блоке ошибки (ScreenStateView → «Повторить»). */
export async function retryError(page, selector = '[data-testid="screen-error"] button') {
  const btn = page.locator(selector).first();
  if ((await btn.count()) === 0) return false;
  await btn.click().catch(() => {});
  await page.waitForTimeout(1200);
  return true;
}

/** Строки списка по селектору: текст каждой (обрезанный), чтобы проверять данные. */
export async function rowTexts(page, selector, limit = 10) {
  return page.$$eval(selector, (els, max) => els.slice(0, max).map((e) => String(e.textContent ?? '').replace(/\s+/g, ' ').trim()), limit).catch(() => []);
}
