/**
 * Общие части проб ревью (`scripts/review/`): аргументы, браузер, вход, состояние похода.
 *
 * Зачем: до этого каждый ревьюер писал свою копию логина/ожиданий (20–35 минут на карточку).
 * Здесь один вход через сессию гейта паритета (`scripts/parity/lib/session.mjs`) и один
 * формат вывода: `[PASS] пункт` / `[FAIL] пункт — причина` по-русски.
 *
 * Режимы (`--mode`):
 *   real  — приложение :5173 против бэкенда :8080. По умолчанию полигон 37
 *           (`AGENT TEST`, review@provision.app); походы владельца 1/2 проба не мутирует.
 *   mock  — приложение в mock-режиме (`apiMode=mock`): данные живут в IndexedDB браузера,
 *           бэкенд не трогается. По умолчанию сид-поход `trip1`, user@provision.app.
 *           Это мок-копия, а не поход владельца 1.
 *
 * Переменные окружения: REVIEW_EMAIL / REVIEW_PASSWORD (real), MOCK_EMAIL / MOCK_PASSWORD
 * (mock), APP_BASE / API_BASE (стенд, как у гейта паритета).
 */
import { chromium } from '@playwright/test';

import { API, APP, openContext } from '../../parity/lib/session.mjs';

export const POLYGON_ID = '37';
export const MOCK_TRIP_ID = 'trip1';

export const REAL_LOGIN = {
  email: process.env.REVIEW_EMAIL || 'review@provision.app',
  password: process.env.REVIEW_PASSWORD || 'review12345',
};
export const MOCK_LOGIN = {
  email: process.env.MOCK_EMAIL || 'user@provision.app',
  password: process.env.MOCK_PASSWORD || 'password123',
};

const results = [];

/** Ширина мобильной ветки приложения (`useIsMobile` → max-width: 767px). */
export const isMobileWidth = (width) => width <= 767;

/**
 * Разбор общих аргументов: `--width <px>`, `--trip <id>`, `--mode mock|real`, `--help`.
 * Значения по умолчанию: width 390; mode — defaultMode; trip: real → 37, mock → trip1.
 */
export function parseProbeArgs({ usage = '', defaultMode = 'mock' } = {}) {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf('--' + name);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
  };
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    process.exit(0);
  }
  const mode = String(opt('mode', defaultMode)).toLowerCase();
  if (!['mock', 'real'].includes(mode)) {
    console.error(`--mode: ожидалось mock или real, получено «${mode}»`);
    process.exit(2);
  }
  const rawWidth = opt('width', '390');
  const width = Number(rawWidth);
  if (!Number.isFinite(width) || width < 320 || width > 2560) {
    console.error(`--width: ожидалось число 320..2560 (обычно 390 или 1440), получено «${rawWidth}»`);
    process.exit(2);
  }
  const trip = String(opt('trip', mode === 'mock' ? MOCK_TRIP_ID : POLYGON_ID));
  if (mode === 'mock' && trip === POLYGON_ID) {
    console.warn('[INFO] похода 37 в mock-базе нет (он живёт на бэкенде) — проверка, скорее всего, '
      + 'не найдёт поход. Для mock возьмите trip1 (по умолчанию) или свой мок-поход.');
  }
  return { mode, width, trip };
}

const httpOk = async (url, ms = 2500) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
    return res.ok;
  } catch { return false; }
};

/** Как у гейта паритета: если dev-прокси `/api` не отвечает, ходим на бэкенд напрямую. */
async function needsApiRewrite(mode) {
  if (mode !== 'real') return false;
  if (await httpOk(APP + '/api/v1/meta')) return false;
  return httpOk(API + '/meta');
}

async function login(page, mode) {
  const creds = mode === 'mock' ? MOCK_LOGIN : REAL_LOGIN;
  await page.goto(APP + '/trips', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1200);
  // k1665: storageState привязан к origin :5173 - на :5174 токена нет, а редирект на /login
  // приходит после domcontentloaded. Сверяемся и с формой входа, не только с URL.
  await page.waitForTimeout(1500);
  if (/\/trips/.test(page.url()) && !/\/login/.test(page.url()) && !(await page.$('#login-email'))) return; // вход уже есть (кэш сессии)
  await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#login-email', { timeout: 15000 }).catch(() => {});
  if (!(await page.$('#login-email'))) {
    throw new Error('страница входа не открылась (#login-email не найден) — dev-сервер :5173 не отвечает?');
  }
  await page.fill('#login-email', creds.email);
  await page.fill('#login-password', creds.password);
  await page.click('.auth-submit');
  const ok = await page.waitForURL(/\/trips/, { timeout: 25000 }).then(() => true).catch(() => false);
  if (!ok) {
    const err = await page.evaluate(() => document.querySelector('.auth-error')?.textContent || '').catch(() => '');
    throw new Error(`вход не удался (${creds.email})${err ? ': ' + err : ''}`);
  }
  await page.waitForLoadState('networkidle').catch(() => {});
}

/**
 * Открыть браузер и авторизованную страницу приложения в нужном режиме.
 * Возвращает `{ browser, ctx, page, mode, width }`.
 */
export async function openApp({ width = 390, mode = 'mock' } = {}) {
  // В mock-режиме кэш сессии от real-входа не нужен (и чужой токен сломает мок).
  if (mode === 'mock') process.env.PARITY_NO_AUTH_CACHE = '1';
  const browser = await chromium.launch();
  let ctx = null;
  try {
    const rewriteApi = await needsApiRewrite(mode);
    ctx = await openContext(browser, width, rewriteApi);
    if (mode === 'mock') {
      await ctx.addInitScript(() => {
        try { localStorage.setItem('apiMode', 'mock'); } catch { /* ignore */ }
      });
    } else {
      // k1665: свежий контекст авто-резолвится в mock, прод-логин уходит в мок-сервер
      // («Invalid email or password»), а проба получает 401 на POST /trips. Пин-режим явно.
      await ctx.addInitScript(() => {
        try { localStorage.setItem('apiMode', 'real'); } catch { /* ignore */ }
      });
    }
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    await login(page, mode);
    return { browser, ctx, page, mode, width };
  } catch (e) {
    // вход/стенд упал — не оставляем висящий браузер
    await ctx?.close().catch(() => {});
    await browser.close().catch(() => {});
    throw e;
  }
}

/** Закрыть контекст и браузер, не роняя пробу из-за их ошибок. */
export async function closeApp(app) {
  await app?.ctx?.close().catch(() => {});
  await app?.browser?.close().catch(() => {});
}

/**
 * Токен для API-вызовов пробы: из страницы, иначе свежий логин из Node в бэкенд
 * (кэш storageState привязан к origin :5173 и на :5174 пуст).
 */
export async function apiToken(page) {
  const pageToken = await page.evaluate(() => localStorage.getItem('accessToken')).catch(() => null);
  if (pageToken) return pageToken;
  const base = process.env.API_URL || 'http://localhost:8080';
  const r = await fetch(base + '/api/v1/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: REAL_LOGIN.email, password: REAL_LOGIN.password }),
  }).catch(() => null);
  if (!r || !r.ok) return null;
  const data = await r.json().catch(() => null);
  return data?.accessToken ?? null;
}

/**
 * Прочитать поход через API страницы (real) или из IndexedDB мока (mock).
 * Возвращает `{ id, name, menuApproved, shoppingApproved }` или null.
 */
export async function getTrip(page, tripId, mode) {
  if (mode === 'mock') return readMock(page, tripId, 'trip');
  const token = await apiToken(page);
  const base = process.env.API_BASE || '';
  return page.evaluate(async ({ id, token, base }) => {
    const res = await fetch(base + '/api/v1/trips/' + id, {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`GET /api/v1/trips/${id} → ${res.status}`);
    const t = await res.json();
    return {
      id: String(t.id),
      name: t.name,
      menuApproved: t.menuApproved === true,
      shoppingApproved: t.shoppingApproved === true,
    };
  }, { id: tripId, token, base });
}

/** Сколько позиций отмечено «куплено»: API похода (real) или документ мока (mock). */
export async function boughtCount(page, tripId, mode) {
  if (mode === 'mock') return readMock(page, tripId, 'bought');
  const token = await apiToken(page);
  const base = process.env.API_BASE || '';
  return page.evaluate(async ({ id, token, base }) => {
    const res = await fetch(base + '/api/v1/trips/' + id + '/checklist-bought', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`GET /trips/${id}/checklist-bought → ${res.status}`);
    const list = await res.json();
    return Array.isArray(list) ? list.length : 0;
  }, { id: tripId, token, base });
}

/**
 * Состояние мок-базы в браузере (`ProvisionMockDB`, документ `state/main`).
 * kind: `trip` → флаги похода, `bought` → число отметок. Самодостаточная функция для
 * page.evaluate: в браузер уходит только она, без замыканий на Node-код.
 */
async function readMock(page, tripId, kind) {
  return page.evaluate(async ({ id, what }) => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('ProvisionMockDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
    if (!db) return null;
    const row = await new Promise((resolve) => {
      const req = db.transaction('state', 'readonly').objectStore('state').get('main');
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    const data = row?.data;
    if (!data) return null;
    if (what === 'bought') return (data.checklistBought?.[id] ?? []).length;
    const trip = (data.trips ?? []).find((t) => String(t.id) === String(id));
    return trip
      ? { id: String(trip.id), name: trip.name, menuApproved: trip.menuApproved === true, shoppingApproved: trip.shoppingApproved === true }
      : null;
  }, { id: tripId, what: kind });
}

/** Ждать, пока число отметок станет `expected` (запись в API/IndexedDB асинхронная). */
export async function waitForBought(page, tripId, mode, expected, timeout = 15000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeout) {
    last = await boughtCount(page, tripId, mode).catch(() => null);
    if (last === expected) return true;
    await page.waitForTimeout(250);
  }
  return last === expected;
}

/** Ждать, пока флаги подтверждения станут true; вернуть последнее прочитанное состояние. */
export async function waitForFlags(page, tripId, mode, flags, timeout = 12000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeout) {
    last = await getTrip(page, tripId, mode).catch(() => null);
    if (last && flags.every((f) => last[f] === true)) return last;
    await page.waitForTimeout(300);
  }
  return last;
}

/**
 * Защита от мутации чужих походов в real-режиме: разрешён полигон 37 и дочерние
 * `AGENT TEST …`. Походы владельца (1 «Осенний Кавказ», 2 «Яхта Хорватия») и любые
 * другие походы проба не трогает даже «на минутку» (AGENTS.md).
 */
export async function guardTrip(page, tripId, mode) {
  if (mode !== 'real') return;
  const trip = await getTrip(page, tripId, mode);
  if (!trip) throw new Error(`поход ${tripId} не найден через API`);
  const allowed = String(tripId) === POLYGON_ID || String(trip.name || '').startsWith('AGENT TEST');
  if (!allowed) {
    throw new Error(`поход ${tripId} «${trip.name}» не полигон: мутировать можно только 37 `
      + 'или поход с именем «AGENT TEST …» (походы владельца не трогаем)');
  }
}

/** Один пункт проверки: печатает `[PASS]`/`[FAIL]` и запоминает итог. */
export function check(label, ok, detail = '') {
  const passed = Boolean(ok);
  results.push({ label, ok: passed });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${label}${detail ? ' — ' + detail : ''}`);
  return passed;
}

/** Сводка и код выхода: 0 — все пункты PASS, 1 — были FAIL. */
export function finish() {
  const failed = results.filter((r) => !r.ok);
  console.log(`\nитог: ${results.length - failed.length}/${results.length} PASS`
    + (failed.length ? `, FAIL: ${failed.map((f) => f.label).join('; ')}` : ''));
  return failed.length ? 1 : 0;
}

/** Напоминание вернуть полигон к эталону (сам --reset проба не запускает). */
export function polygonReminder(mode) {
  if (mode === 'real') {
    console.log('\nне забудьте вернуть полигон к эталону: node scripts/polygon.mjs --reset (ожидается «эталон: ДА»)');
  } else {
    console.log('\nполигон не затронут: mock-режим меняет только IndexedDB браузера (--reset не нужен).');
  }
}

/** Открыть этап похода по URL. */
export async function gotoStage(page, tripId, stage) {
  await page.goto(`${APP}/trips/${tripId}?stage=${stage}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
}

/** Нажать кнопку этапа: мобильный таб-бар или десктопный `.seg`. */
export async function clickStage(page, stage) {
  const mobile = page.getByTestId(`stage-bar-${stage}`);
  const desktop = page.getByTestId(`trip-stage-${stage}`);
  if (await mobile.isVisible().catch(() => false)) return mobile.click();
  if (await desktop.isVisible().catch(() => false)) return desktop.click();
  throw new Error(`кнопка этапа «${stage}» не найдена (ни stage-bar, ни trip-stage)`);
}

/** Видимые модалки/диалоги на странице (role=dialog/alertdialog, открытый <dialog>). */
export async function visibleDialogs(page) {
  return page.evaluate(() => {
    const nodes = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')];
    return nodes.filter((el) => {
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && box.width > 0 && box.height > 0;
    }).length;
  }).catch(() => 0);
}

/** Нажать «Сохранить», если он есть на экране (отметки обычно сохраняются сами). */
export async function clickSaveIfPresent(page) {
  const save = page.getByRole('button', { name: /^Сохранить/ }).first();
  if (await save.isVisible().catch(() => false)) {
    await save.click();
    return true;
  }
  return false;
}
