#!/usr/bin/env node
/**
 * B3/k579-повторяемость: живая офлайн-проверка Android WebView через CDP.
 *
 * Запуск:  node scripts/android/verify-offline.mjs
 * Env:     EMAIL, PASSWORD, TRIP_ID, BASE_URL, API_BASE, ADB, CDP_PORT, APP_ID
 *
 * Что проверяет:
 *   1) adb видит эмулятор, приложение запущено, у WebView есть devtools-socket;
 *   2) логин в приложении (если сессии нет);
 *   3) магазин похода: офлайн → клик «взято» → запись в IndexedDB syncQueue;
 *   4) сеть вернулась → очередь пуста;
 *   5) серверный checklist-bought совпадает с UI.
 *
 * Exit code: 0 — все шаги PASS, 1 — любой FAIL.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';

const EMAIL = process.env.EMAIL || 'ivan@example.com';
const PASSWORD = process.env.PASSWORD || 'proviant123';
const BASE_URL = (process.env.BASE_URL || 'http://localhost').replace(/\/$/, '');
const API_BASE = (process.env.API_BASE || 'http://localhost:8080/api/v1').replace(/\/$/, '');
const ADB = process.env.ADB || 'D:/Android/Sdk/platform-tools/adb.exe';
const CDP_PORT = Number(process.env.CDP_PORT || 9222);
const APP_ID = process.env.APP_ID || 'app.provision.mobile';
const TRIP_ID = process.env.TRIP_ID || '';

const results = [];
let failed = false;

function step(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failed = true;
  return ok;
}

function adb(...args) {
  return execFileSync(ADB, args, { encoding: 'utf8' }).trim();
}

function tryAdb(...args) {
  try { return adb(...args); } catch { return ''; }
}

function fail(message, hint) {
  console.error('\nFAIL  ' + message);
  if (hint) console.error('      ' + hint);
  process.exit(1);
}

// ---------- 1. окружение ----------
function assertEnvironment() {
  const devices = tryAdb('devices');
  const emulator = devices.split(/\r?\n/).find(l => /^emulator-\d+\s+device/.test(l));
  if (!emulator) {
    const avds = (() => {
      try { return execFileSync(ADB.replace(/platform-tools.*$/, 'emulator/emulator'), ['-list-avds'], { encoding: 'utf8' }).trim(); } catch { return ''; }
    })();
    fail('эмулятор не найден в adb devices',
      'Запустите эмулятор, например:\n' +
      `  ${ADB.replace(/platform-tools.*$/, 'emulator/emulator')} -avd ${avds.split(/\r?\n/)[0] || 'Medium_Phone_API_37.0'}`);
  }
  step('adb видит эмулятор', true, emulator.split(/\s+/)[0]);

  const pid = tryAdb('shell', 'pidof', APP_ID);
  if (!pid) {
    fail('приложение ' + APP_ID + ' не запущено',
      `Запустите: ${ADB} shell am start -n ${APP_ID}/.MainActivity`);
  }
  step('приложение запущено', true, 'pid ' + pid);

  const unix = tryAdb('shell', 'cat', '/proc/net/unix');
  const socket = (unix.match(/webview_devtools_remote_\d+/) || [])[0];
  if (!socket) {
    fail('у WebView нет devtools-socket',
      'Нужна debug-сборка APK (WebView.setWebContentsDebuggingEnabled).');
  }
  step('devtools-socket найден', true, socket);

  tryAdb('forward', '--remove', `tcp:${CDP_PORT}`);
  tryAdb('forward', `tcp:${CDP_PORT}`, `localabstract:${socket}`);
  step('adb forward', true, `tcp:${CDP_PORT} → ${socket}`);
}

// ---------- 2. CDP ----------
async function connectPage() {
  let browser;
  try {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
  } catch (e) {
    fail('не удалось подключиться к WebView по CDP', String(e && e.message ? e.message : e));
  }
  const contexts = browser.contexts();
  const pages = contexts.flatMap(c => c.pages());
  const page = pages.find(p => p.url().startsWith(BASE_URL)) || pages[0];
  if (!page) fail('в WebView нет открытой страницы');
  step('CDP подключён', true, page.url());
  return { browser, page };
}

/**
 * Устаревший/пустой Service Worker отдаёт offline-fallback вместо приложения.
 * Лечится снятием регистраций и перезагрузкой; без этого шаг «магазин» упадёт
 * на локаторе, хотя виноват не чеклист.
 */
async function ensureAppShell(page) {
  const isFallback = () => page.evaluate(() =>
    document.body.innerText.includes('ещё не закэшировано')).catch(() => false);
  if (!(await isFallback())) return true;
  await page.evaluate(async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r => r.unregister()));
  }).catch(() => {});
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  const ok = !(await isFallback());
  step('устаревший Service Worker снят', ok, ok ? 'страница перезагружена' : 'offline-fallback остался');
  return ok;
}

async function loginIfNeeded(page) {
  await page.goto(`${BASE_URL}/trips`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1500);
  if (!page.url().includes('/login')) {
    step('сессия уже есть', true, page.url());
    return;
  }
  await page.fill('#login-email', EMAIL);
  await page.fill('#login-password', PASSWORD);
  await Promise.all([
    page.waitForURL(/\/trips/, { timeout: 20_000 }).catch(() => {}),
    page.getByRole('button', { name: 'Войти' }).click(),
  ]);
  const ok = !page.url().includes('/login');
  step('логин', ok, ok ? 'вход выполнен' : 'остались на /login');
  if (!ok) fail('логин не удался', 'Проверьте EMAIL/PASSWORD и что backend поднят на ' + API_BASE);
}

// ---------- 3. поход ----------
/** Токен из Dexie-таблицы auth (страница), чтобы звать API из Node без CORS. */
async function getToken(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const r = indexedDB.open('ProvisionDB');
    r.onsuccess = () => {
      const get = r.result.transaction('auth', 'readonly').objectStore('auth').get('tokens');
      get.onsuccess = () => resolve(get.result ? get.result.accessToken : null);
      get.onerror = () => resolve(null);
    };
    r.onerror = () => resolve(null);
  }));
}

/** Запрос к API из Node: WebView-страница и :8080 — разные origin, браузерный fetch режет CORS. */
async function apiGet(path, token) {
  const res = await fetch(API_BASE + path, { headers: { Authorization: 'Bearer ' + token } });
  return res.ok ? res.json() : null;
}

async function resolveTripId(page) {
  if (TRIP_ID) { step('TRIP_ID из env', true, TRIP_ID); return TRIP_ID; }
  const token = await getToken(page);
  const trips = token ? await apiGet('/trips', token) : null;
  const id = Array.isArray(trips) && trips.length ? String(trips[0].id) : null;
  if (!id) fail('не удалось определить поход', 'Передайте TRIP_ID=<id> в env');
  step('поход выбран', true, id);
  return id;
}

function offlineVia(page, offline) {
  return page.context().newCDPSession(page).then(async (session) => {
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline,
      latency: 0,
      downloadThroughput: offline ? 0 : -1,
      uploadThroughput: offline ? 0 : -1,
    });
    return session;
  });
}

async function queueCount(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const r = indexedDB.open('ProvisionDB');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction('syncQueue', 'readonly');
      const count = tx.objectStore('syncQueue').count();
      count.onsuccess = () => resolve(count.result);
      count.onerror = () => reject(count.error);
    };
  }));
}

async function waitFor(fn, predicate, timeoutMs, intervalMs = 250) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise(r => setTimeout(r, intervalMs));
  }
  return last;
}

async function serverBought(page, tripId) {
  const token = await getToken(page);
  if (!token) return null;
  return apiGet(`/trips/${tripId}/checklist-bought`, token);
}

async function uiBoughtIds(page) {
  return page.evaluate(() => Array.from(
    document.querySelectorAll('[data-testid^="bought-checkbox-"]')
  ).map(el => ({
    id: el.getAttribute('data-testid').replace('bought-checkbox-', ''),
    checked: el.checked === true,
  })));
}

// ---------- 4. сценарий ----------
async function main() {
  console.log(`WebView smoke: BASE_URL=${BASE_URL}, API_BASE=${API_BASE}, APP_ID=${APP_ID}\n`);
  assertEnvironment();
  const { browser, page } = await connectPage();

  try {
    await ensureAppShell(page);
    await loginIfNeeded(page);
    await ensureAppShell(page);
    const tripId = await resolveTripId(page);

    await page.goto(`${BASE_URL}/trips/${tripId}?stage=store`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('label.check-hit', { timeout: 20_000 });
    step('магазин открыт', true, `/trips/${tripId}?stage=store`);

    // Берём первую НЕотмеченную строку: повторный прогон не должен «снимать» прошлую
    // отметку, иначе проверка «офлайн-отметка ушла на сервер» станет бессмысленной.
    const unchecked = page.locator(
      '[data-testid^="bought-checkbox-"]:not(:checked)').first();
    const targetId = (await unchecked.getAttribute('data-testid'))?.replace('bought-checkbox-', '');
    if (!targetId) fail('в чеклисте нет неотмеченных строк', 'Все позиции уже взяты? Выберите другой TRIP_ID');

    const session = await offlineVia(page, true);
    step('сеть выключена (CDP)', true);

    await unchecked.locator('xpath=ancestor::label[contains(@class,"check-hit")]').click();
    const queued = await waitFor(() => queueCount(page), n => n >= 1, 15_000);
    step('офлайн-отметка попала в syncQueue', queued >= 1, `syncQueue=${queued}`);
    if (queued < 1) throw new Error('очередь пуста: офлайн-запись не сохранилась');

    await session.send('Network.emulateNetworkConditions', {
      offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    step('сеть включена', true);

    const drained = await waitFor(() => queueCount(page), n => n === 0, 30_000);
    step('очередь дослана', drained === 0, `syncQueue=${drained}`);

    // Очередь может опустеть на миг раньше, чем PUT реально применился (или пока
    // он в полёте) — ждём появления именно этой позиции на сервере, а не «0».
    const server = await waitFor(
      async () => serverBought(page, tripId),
      s => !!s && (s.items || []).some(x => String(x.ingredientId) === String(targetId)),
      30_000, 400);
    if (!server || !(server.items || []).some(x => String(x.ingredientId) === String(targetId))) {
      step('сервер получил офлайн-отметку', false,
        `позиция ${targetId} не появилась в /checklist-bought`);
    } else {
      step('сервер получил офлайн-отметку', true, `ingredientId=${targetId}`);
      const ui = await uiBoughtIds(page);
      const uiIds = new Set(ui.filter(x => x.checked).map(x => String(x.id)));
      const serverIds = new Set((server.items || []).map(x => String(x.ingredientId)));
      const missingInUi = [...serverIds].filter(id => !uiIds.has(id));
      const missingOnServer = [...uiIds].filter(id => !serverIds.has(id));
      step('сервер == UI', missingInUi.length === 0 && missingOnServer.length === 0,
        `сервер=${serverIds.size}, UI=${uiIds.size}` +
        (missingInUi.length ? `, нет в UI: ${missingInUi.slice(0, 3).join(',')}` : '') +
        (missingOnServer.length ? `, нет на сервере: ${missingOnServer.slice(0, 3).join(',')}` : ''));
    }
  } finally {
    await browser.close().catch(() => {});
  }

  const passed = results.filter(r => r.ok).length;
  console.log(`\nИтог: ${passed}/${results.length} PASS`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('\nFAIL  необработанная ошибка:', e && e.message ? e.message : e);
  process.exit(1);
});
