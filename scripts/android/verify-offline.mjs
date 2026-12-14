#!/usr/bin/env node
/**
 * Живая офлайн-проверка Android WebView через CDP (повторяемая, без ручных шагов).
 *
 * Запуск:  node scripts/android/verify-offline.mjs
 * Env:     EMAIL, PASSWORD, TRIP_ID, BASE_URL, API_BASE, ADB, CDP_PORT, APP_ID
 *
 * Сценарий:
 *   1) adb: эмулятор, запущенное приложение, devtools-socket, forward;
 *   2) CDP: подключение к WebView, логин (если сессии нет);
 *   3) магазин похода → CDP-offline → клик «взято» → запись в IndexedDB syncQueue;
 *   4) сеть обратно → очередь пуста и позиция реально появилась на сервере;
 *   5) серверный checklist-bought == UI.
 *
 * Приложение при возврате сети может перезапустить WebView (pid меняется) — скрипт
 * это замечает и переподключается, а серверные проверки идут из Node по сохранённому
 * access-токену, поэтому от жизни страницы не зависят.
 *
 * Exit code: 0 — все шаги PASS, 1 — любой FAIL.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';

import { findPutOk, isChecklistPutRequest, isChecklistPutResponse } from './verify-offline-helpers.mjs';

const EMAIL = process.env.EMAIL || 'ivan@example.com';
const PASSWORD = process.env.PASSWORD || 'proviant123';
const BASE_URL = (process.env.BASE_URL || 'http://localhost').replace(/\/$/, '');
const API_BASE = (process.env.API_BASE || 'http://localhost:8080/api/v1').replace(/\/$/, '');
const ADB = process.env.ADB || 'D:/Android/Sdk/platform-tools/adb.exe';
const CDP_PORT = Number(process.env.CDP_PORT || 9222);
const APP_ID = process.env.APP_ID || 'app.provision.mobile';
const EMULATOR = ADB.replace(/platform-tools\/adb(\.exe)?$/, 'emulator/emulator$1');
const TRIP_ID = process.env.TRIP_ID || '';
/**
 * Сколько ждать, пока сервер увидит офлайн-правку. Наблюдение: в WebView очередь
 * доезжает не мгновенно после 'online', а с задержкой (автосинк/резюм страницы) —
 * на живой проверке это занимало до ~2 минут. Меньший таймаут даёт ложный FAIL.
 */
// SYNC_TIMEOUT_MS больше не используется: сверка идёт по факту ответа PUT.

const results = [];
let failed = false;

function step(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failed = true;
  return ok;
}

function fail(message, hint) {
  console.error('\nFAIL  ' + message);
  if (hint) console.error('      ' + hint);
  process.exit(1);
}

const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8' }).trim();
const tryAdb = (...args) => { try { return adb(...args); } catch { return ''; } };

// ---------- 1. окружение ----------
function assertEnvironment() {
  const devices = tryAdb('devices');
  // принимаем любое устройство в состоянии device (эмулятор или живой телефон), не только emulator-N
  const emulator = devices.split(/\r?\n/).find(l => /^\S+\s+device\s*$/.test(l.trim()));
  if (!emulator) {
    let avd = 'Medium_Phone_API_37.0';
    try { avd = execFileSync(EMULATOR, ['-list-avds'], { encoding: 'utf8' }).split(/\r?\n/)[0] || avd; } catch { /* no emulator binary */ }
    fail('эмулятор не найден в adb devices',
      `Запустите эмулятор, например:\n  ${EMULATOR} -avd ${avd}`);
  }
  step('adb видит эмулятор', true, emulator.split(/\s+/)[0]);

  const pid = tryAdb('shell', 'pidof', APP_ID);
  if (!pid) {
    fail('приложение ' + APP_ID + ' не запущено',
      `Запустите: ${ADB} shell am start -n ${APP_ID}/.MainActivity`);
  }
  const socket = (tryAdb('shell', 'cat', '/proc/net/unix').match(/webview_devtools_remote_\d+/) || [])[0];
  if (!socket) fail('у WebView нет devtools-socket', 'Нужна debug-сборка APK (WebContentsDebuggingEnabled).');

  tryAdb('forward', '--remove', `tcp:${CDP_PORT}`);
  tryAdb('forward', `tcp:${CDP_PORT}`, `localabstract:${socket}`);
  step('приложение и devtools-socket', true, `pid=${pid}, tcp:${CDP_PORT} → ${socket}`);
  return socket;
}

// ---------- 2. CDP ----------
let browser = null;
let page = null;
let token = null;
let tripId = null;

/** Живой http-таргет из /json/list (chrome-error и about:blank не годятся). */
async function pickHttpTarget() {
  try {
    const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    const list = await res.json();
    // Только origin приложения: http://localhost:8080 (backend) — не приложение.
    // Сравниваем хост и порт, а не схему: WebView Capacitor живёт на https://localhost,
    // а BASE_URL приходит как http://localhost - строка не совпадала никогда.
    const want = new URL(BASE_URL);
    // Порт по умолчанию для http и https считается «своим», прочие (например :8080 у бэкенда) - нет.
    const okPort = (p) => p === '' || p === '80' || p === '443';
    return (list || []).find((t) => {
      if (t.type !== 'page' || typeof t.url !== 'string') return false;
      try {
        const u = new URL(t.url);
        return u.hostname === want.hostname && okPort(u.port);
      } catch {
        return false;
      }
    }) || null;
  } catch {
    return null;
  }
}

async function attach() {
  try { await browser?.close(); } catch { /* уже закрыт */ }
  // После перезапуска WebView старый таргет умирает, новый появляется с пустым
  // URL и лишь потом получает http://localhost. Ждём именно http-таргет, а не
  // цепляемся за chrome-error (k1058: ложный PASS на странице ошибки).
  let target = await pickHttpTarget();
  if (!target) {
    // am start без force-stop лишь отдаёт intent уже живой активити — WebView мог
    // остаться на чужом URL (например, http://localhost:8080). Перезапускаем.
    tryAdb('shell', 'am', 'force-stop', APP_ID);
    tryAdb('shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`);
    const deadline = Date.now() + 15_000;
    // После force-stop pid и devtools-socket новые: старый forward смотрит в
    // мёртвый abstract-сокет, и /json/list не отвечает. Пересобираем forward.
    let pid = '';
    while (!pid && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 700));
      pid = tryAdb('shell', 'pidof', APP_ID);
    }
    const socket = pid
      ? (tryAdb('shell', 'cat', '/proc/net/unix').match(/webview_devtools_remote_\d+/) || [])[0]
      : '';
    if (socket) {
      tryAdb('forward', '--remove', `tcp:${CDP_PORT}`);
      tryAdb('forward', `tcp:${CDP_PORT}`, `localabstract:${socket}`);
    }
    while (!target && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      target = await pickHttpTarget();
    }
  }
  if (!target) {
    fail('WebView не отдал http-таргет за 15 с',
      `Перезапустите приложение:\n  ${ADB} shell am force-stop ${APP_ID} && ${ADB} shell am start -n ${APP_ID}/.MainActivity`);
  }
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
  const pages = browser.contexts().flatMap((c) => c.pages());
  page = pages.find((p) => p.url() === BASE_URL || p.url().startsWith(BASE_URL + '/')) || null;
  if (!page || /^chrome-error:/.test(page.url()) || page.url() === 'about:blank') {
    fail('CDP подключился, но живой страницы приложения нет',
      `url=${page ? page.url() : 'нет'} — таргет: ${target.url}`);
  }
  return page;
}

/** Приложение перезапустилось? Пересобираем forward и переподключаемся. */
async function reconnect() {
  assertEnvironment();
  await attach();
  const target = tripId ? `${BASE_URL}/trips/${tripId}?stage=store` : `${BASE_URL}/`;
  await page.goto(target, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1500);
}

/** Полный перезапуск приложения: force-stop → am start → новый pid → forward → CDP. */
async function restartApp() {
  tryAdb('shell', 'am', 'force-stop', APP_ID);
  tryAdb('shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`);
  const deadline = Date.now() + 15_000;
  let pid = '';
  while (Date.now() < deadline) {
    pid = tryAdb('shell', 'pidof', APP_ID);
    if (pid) break;
    await new Promise(r => setTimeout(r, 500));
  }
  if (!pid) return false;
  await new Promise(r => setTimeout(r, 2500));
  try { await reconnect(); } catch { return false; }
  return true;
}

/** Ошибка «страница закрылась» → один переподключ + повтор действия. */
async function withReconnect(fn) {
  try {
    return await fn();
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    if (!/closed|detached|Target page, context or browser/i.test(msg)) throw e;
    console.log('      ... WebView перезапустился, переподключаюсь');
    await reconnect();
    return fn();
  }
}

// ---------- 3. DOM/IDB хелперы ----------
async function ensureAppShell() {
  const isFallback = () => page.evaluate(() =>
    document.body.innerText.includes('ещё не закэшировано')).catch(() => false);
  if (!(await isFallback())) return true;
  // k1058: на нативной сборке SW больше не регистрируется, поэтому «снимать и
  // перезагружать» не нужно и опасно (перезагрузка WebView ловит chrome-error).
  const regs = await page.evaluate(async () => {
    const list = await navigator.serviceWorker.getRegistrations();
    await Promise.all(list.map(r => r.unregister()));
    return list.length;
  }).catch(() => 0);
  if (regs > 0) {
    // Наследие старой сборки: без сброса данных WebView заглушка не уходит.
    const ok = await restartApp();
    const fixed = ok && !(await isFallback());
    step('устаревший Service Worker снят', fixed, fixed ? `регистраций было ${regs}, приложение перезапущено`
      : 'заглушка осталась после перезапуска');
    return fixed;
  }
  step('устаревший Service Worker снят', true, 'регистраций нет');
  return true;
}

/** WebView мог остаться на chrome-error:// (приложение упало/сеть пропала) — это не приложение. */
async function ensureRealPage() {
  const onError = () => /^chrome-error:/.test(page.url()) || page.url() === 'about:blank';
  if (!onError()) return true;
  // Сначала пробуем мягко перейти, затем — жёсткий перезапуск приложения (k1058).
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1500);
  if (onError()) {
    await restartApp();
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  const ok = !onError();
  step('страница WebView восстановлена', ok, ok ? page.url() : 'chrome-error://chromewebdata');
  if (!ok) {
    fail('WebView показывает страницу ошибки, а не приложение',
      'Перезапустите приложение:\n' +
      `  ${ADB} shell am force-stop ${APP_ID} && ${ADB} shell am start -n ${APP_ID}/.MainActivity`);
  }
  return ok;
}

async function loginIfNeeded() {
  await page.goto(`${BASE_URL}/trips`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1500);
  await ensureRealPage();
  if (!page.url().includes('/login') && page.url().startsWith(BASE_URL)) {
    step('сессия есть', true, page.url());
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
  if (!ok) fail('логин не удался', 'Проверьте EMAIL/PASSWORD и backend на ' + API_BASE);
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

function pagePromise(expr) {
  return page.evaluate(expr);
}

const getToken = () => pagePromise(() => new Promise((resolve) => {
  const r = indexedDB.open('ProvisionDB');
  r.onsuccess = () => {
    const get = r.result.transaction('auth', 'readonly').objectStore('auth').get('tokens');
    get.onsuccess = () => resolve(get.result ? get.result.accessToken : null);
    get.onerror = () => resolve(null);
  };
  r.onerror = () => resolve(null);
}));

const queueCount = () => pagePromise(() => new Promise((resolve, reject) => {
  const r = indexedDB.open('ProvisionDB');
  r.onerror = () => reject(r.error);
  r.onsuccess = () => {
    const c = r.result.transaction('syncQueue', 'readonly').objectStore('syncQueue').count();
    c.onsuccess = () => resolve(c.result);
    c.onerror = () => reject(c.error);
  };
}));

/**
 * Отметки «взято» из локального состояния приложения (Dexie checklistBought):
 * ключ записи — "<ingredientId>@<neededStamp>". В DOM у строки магазина нет id,
 * поэтому сверка идёт по тому же источнику, что и у самого приложения.
 */
const uiBoughtIds = (tripId) => page.evaluate((tid) => new Promise((resolve) => {
  const r = indexedDB.open('ProvisionDB');
  r.onerror = () => resolve([]);
  r.onsuccess = () => {
    const s = r.result.transaction('checklistBought', 'readonly').objectStore('checklistBought');
    const all = s.getAll();
    all.onsuccess = () => resolve(all.result
      .filter((x) => x && x.taken === true && String(x.tripId) === String(tid))
      .map((x) => String(x.key).split('@')[0]));
    all.onerror = () => resolve([]);
  };
}), tripId);

// ---------- 4. API из Node (без CORS) ----------
async function apiGet(path) {
  if (!token) return null;
  const res = await fetch(API_BASE + path, { headers: { Authorization: 'Bearer ' + token } });
  return res.ok ? res.json() : null;
}

/** sub из JWT access-токена — для сверки «чей это PUT» с created_by на сервере. */
function tokenSub(jwt) {
  try {
    const part = String(jwt).split('.')[1] || '';
    const json = Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json).sub ?? null;
  } catch {
    return null;
  }
}

/** GET /checklist-bought отдаёт массив пар, а не конверт {items} — нормализуем. */
function serverItems(server) {
  if (Array.isArray(server)) return server;
  return (server && server.items) || [];
}

async function apiPut(path, body) {
  if (!token) return false;
  const res = await fetch(API_BASE + path, {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.ok;
}

/**
 * Fixture: чистим серверные «взято» до прогона. Иначе после нескольких запусков
 * все позиции отмечены, и сценарий «отметить офлайн» вырождается в «снять» —
 * другой путь и другая ветка кода. Сброс делает прогон повторяемым.
 */
async function resetBought() {
  const ok = await apiPut(`/trips/${tripId}/checklist-bought`, { items: [] });
  step('фикстура: серверные отметки очищены', ok);
}

async function resolveTripId() {
  if (TRIP_ID) { step('TRIP_ID из env', true, TRIP_ID); return TRIP_ID; }
  const trips = await apiGet('/trips');
  const id = Array.isArray(trips) && trips.length ? String(trips[0].id) : null;
  if (!id) fail('не удалось определить поход', 'Передайте TRIP_ID=<id> в env');
  step('поход выбран', true, id);
  return id;
}

async function waitFor(fn, predicate, timeoutMs, intervalMs = 300) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise(r => setTimeout(r, intervalMs));
  }
  return last;
}

// ---------- 5. сценарий ----------
async function main() {
  console.log(`WebView smoke: BASE_URL=${BASE_URL}, API_BASE=${API_BASE}, APP_ID=${APP_ID}\n`);
  assertEnvironment();
  await attach();
  step('CDP подключён', true, page.url());

  await ensureRealPage();
  await ensureAppShell();
  await loginIfNeeded();
  await ensureAppShell();

  try {
    token = await withReconnect(() => getToken());
  } catch (e) {
    fail('IndexedDB недоступен', String(e && e.message ? e.message : e) +
      '\nПодсказка: страница должна быть на ' + BASE_URL + ', а не chrome-error://.');
  }
  if (!token) fail('нет access-токена в IndexedDB', 'Логин не сохранился?');
  step('токен из Dexie', true);

  tripId = await resolveTripId();
  // Подготовка ДО открытия магазина (k1102): сброс сервера и чистка локальных
  // хвостов раньше, чем страница прочитает состояние — иначе приложение успевает
  // дослать старый набор и затирает нашу правку уже после клика.
  await resetBought();
  const cleared = await page.evaluate((tid) => new Promise((res) => {
    const open = indexedDB.open('ProvisionDB');
    open.onsuccess = () => {
      const tx = open.result.transaction(['syncQueue', 'dirtyFlags', 'checklistBought'], 'readwrite');
      tx.objectStore('syncQueue').clear();
      tx.objectStore('dirtyFlags').clear();
      // Только отметки этого похода: чужие походы в локальной базе не трогаем.
      const bought = tx.objectStore('checklistBought');
      const keys = bought.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result) {
          if (Array.isArray(key) && String(key[0]) === String(tid)) bought.delete(key);
        }
      };
      tx.oncomplete = () => res(true);
      tx.onerror = () => res(false);
    };
    open.onerror = () => res(false);
  }), tripId);
  step('хвосты прошлых прогонов очищены', cleared, 'syncQueue + dirtyFlags + checklistBought похода');

  await page.goto(`${BASE_URL}/trips/${tripId}?stage=store`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="shop-row"]', { timeout: 20_000 });
  step('магазин открыт', true, `/trips/${tripId}?stage=store`);

  // Обычно берём первую НЕотмеченную строку. Если все уже отмечены (повторные
  // прогоны), снимаем отметку у первой — это такая же offline-мутация, и сверка
  // «сервер == UI» остаётся честной.
  const unchecked = page.locator('[data-testid="shop-row"]:has(input.cb:not(:checked))');
  const anyUnchecked = (await unchecked.count()) > 0;
  const row = anyUnchecked
    ? unchecked.first()
    : page.locator('[data-testid="shop-row"]:has(input.cb:checked)').first();
  const rowName = (await row.locator('.row-name').innerText()).trim();
  if (!rowName) fail('в чеклисте нет строк для отметки', 'Другой TRIP_ID?');
  const boughtBefore = await withReconnect(() => uiBoughtIds(tripId));
  step('строка выбрана', true, `${rowName}, ${anyUnchecked ? 'отмечаем' : 'снимаем'}`);

  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  // k1102: сверяем не по таймеру, а по факту ответа PUT.
  const putResponses = [];
  const methodById = new Map();
  session.on('Network.requestWillBeSent', (e) => {
    methodById.set(e.requestId, e.request.method);
    if (isChecklistPutRequest(e.request.url, e.request.method)) {
      putResponses.push({ phase: 'put-sent', body: e.request.postData });
    }
  });
  session.on('Network.responseReceived', (e) => {
    if (!e.response.url.includes('/checklist-bought')) return;
    // OPTIONS-предполёт тоже отвечает 200 — считаем только ответ на сам PUT.
    if (!isChecklistPutResponse(e.response.url, methodById.get(e.requestId))) return;
    putResponses.push({ phase: 'put-response', status: e.response.status, url: e.response.url });
  });
  await session.send('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  step('сеть выключена (CDP)', true);

  await row.locator('input.cb').click();
  const queued = await waitFor(() => withReconnect(() => queueCount()), n => n >= 1, 20_000);
  step('офлайн-отметка в syncQueue', queued >= 1, `syncQueue=${queued}`);
  if (queued < 1) throw new Error('очередь пуста: офлайн-запись не сохранилась');
  const boughtAfter = await withReconnect(() => uiBoughtIds(tripId));
  const targetId = boughtAfter.find((id) => !boughtBefore.includes(id)) ?? boughtBefore[0] ?? 'n/a';

  await session.send('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  step('сеть включена', true);

  // CDP-возврат сети не всегда рождает DOM-событие 'online' в WebView (и тогда
  // очередь висит до таймера автосинка/перезагрузки). Дёргаем событие сами —
  // именно на него подписаны и networkMonitor, и флаш «взято» в tripStaging.
  const kickSync = () => page.evaluate(() => {
    window.dispatchEvent(new Event('online'));
    return true;
  }).catch(() => false);
  await kickSync();
  // Детерминированный триггер: приложение выставляет window.__provisionForceSync.
  // Без него приходилось ждать автосинк (до 5 минут) — см. k1055.
  const forceSync = () => page.evaluate(() => {
    // 1) хук k1055 (новые сборки); 2) кнопка «Синхронизировать» в меню — она есть
    // и в старых бандлах, поэтому клик по ней работает без пересборки APK.
    if (typeof window.__provisionForceSync === 'function') {
      return window.__provisionForceSync().then(() => true).catch(() => false);
    }
    const btn = document.querySelector('[data-testid="sync-now"]');
    if (btn) { btn.click(); return true; }
    return false;
  }).catch(() => false);
  const forced = await forceSync();
  step('событие online отправлено', true);
  step('синк запущен детерминированно', forced,
    forced ? 'forceSync' : 'ни хука __provisionForceSync, ни кнопки sync-now — останется автосинк');

  // 0 должен подтвердиться дважды подряд: очередь на миг пустеет между
  // «убрать старый fallback» и «поставить новый», и одиночный 0 — ложный.
  const drained = await waitFor(async () => {
    const n = await withReconnect(() => queueCount());
    if (n !== 0) return -1;
    await new Promise(r => setTimeout(r, 700));
    return withReconnect(() => queueCount());
  }, n => n === 0, 45_000);
  step('очередь дослана', drained === 0, `syncQueue=${drained}`);

  // Наблюдение живой проверки (несколько прогонов): пока CDP-сессия висит на
  // странице, WebView возврат сети не доводит флаш очереди до PUT — запрос уходит
  // только после отсоединения devtools. Отсоединяемся, ждём и подключаемся снова:
  // это и триггер флаша, и честная проверка «после рестарта UI совпадает с сервером».
  // Не отсоединяем CDP: закрытие сессии обрывает PUT, который уже в полёте
  // (диагностика k1055: очередь пустеет после 2xx, но отвал соединения рвёт запрос).
  const uiIds = await withReconnect(() => uiBoughtIds(tripId));
  await forceSync();

  // Ждём, пока серверный набор сойдётся с UI (а не «одна позиция пришла»):
  // так проверка работает и для отметки, и для снятия отметки.
  const expectIds = new Set(uiIds.map(String));
  // k1102: ждём именно успешный ответ PUT на checklist-bought (событие CDP), а не
  // «очередь пуста + таймер»: так FAIL означает, что запрос реально не дошёл.
  let ticks = 0;
  const putOk = await waitFor(async () => {
    ticks++;
    if (ticks % 6 === 0) await forceSync();
    return findPutOk(putResponses);
  }, (v) => !!v, 45_000, 500);
  if (!putOk) await forceSync();
  // k1102: GET сразу после 2xx может обогнать коммит/видимость — повторяем до 5 с.
  const sub = tokenSub(token);
  const deadline = Date.now() + 5_000;
  let server = null;
  let attempts = 0;
  while (Date.now() < deadline) {
    attempts++;
    server = await apiGet(`/trips/${tripId}/checklist-bought`);
    const ids = new Set(serverItems(server).map(x => String(x.ingredientId)));
    if (setsEqual(ids, expectIds)) break;
    await new Promise(r => setTimeout(r, 300));
  }
  step('GET видит сохранённый набор', setsEqual(
    new Set(serverItems(server).map(x => String(x.ingredientId))), expectIds),
    `попыток=${attempts}, sub=${sub ?? 'n/a'}`);
  const sentBody = (putResponses.find(r => r.phase === 'put-sent') || {}).body;
  console.log('      PUT events:', JSON.stringify(putResponses));
  step('PUT /checklist-bought получил 2xx', !!putOk,
    putOk ? `status=${putOk.status}, body=${sentBody ?? 'n/a'}`
      : `ответа PUT нет; события: ${JSON.stringify(putResponses.slice(-4))}`);

  const serverIds = new Set(serverItems(server).map(x => String(x.ingredientId)));
  const missingInUi = [...serverIds].filter(id => !expectIds.has(id));
  const missingOnServer = [...expectIds].filter(id => !serverIds.has(id));
  step('сервер == UI после офлайн-правки',
    missingInUi.length === 0 && missingOnServer.length === 0,
    `сервер=${serverIds.size}, UI=${expectIds.size}` +
    (missingInUi.length ? `, нет в UI: ${missingInUi.slice(0, 3).join(',')}` : '') +
    (missingOnServer.length ? `, нет на сервере: ${missingOnServer.slice(0, 3).join(',')}` : '') +
    ` (правили ${targetId}, sub=${sub ?? 'n/a'}, GET=${JSON.stringify(server)})`);

  await browser?.close().catch(() => {});
  const passed = results.filter(r => r.ok).length;
  console.log(`\nИтог: ${passed}/${results.length} PASS`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('\nFAIL  необработанная ошибка:', e && e.message ? e.message : e);
  process.exit(1);
});
