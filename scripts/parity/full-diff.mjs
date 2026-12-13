#!/usr/bin/env node
/**
 * Гейт паритета макета и приложения (k1282 → k1317 «v2»).
 *
 *   node scripts/parity/full-diff.mjs [--screen <slug>] [--mode map|text]
 *        [--width 1440] [--json] [--list-screens] [--max-diff N]
 *        [--overlap-area N] [--api URL] [--no-proxy-api]
 *
 * Режимы:
 *   map  — по селекторной карте `selector-map.json` (по умолчанию, если для экрана
 *          карта есть): элементы ищутся по селекторам, отсутствующий элемент карты —
 *          ПРОВАЛ, шум данных — только из `noise.json`, наложения — по группам.
 *   text — прежняя эвристика по тексту (регресс-страховка для экранов без карты).
 *
 * Вид (web/mobile) не флагом: экран задаёт ширину в карте, `--width` переопределяет,
 * метка `view` выводится из ширины (`<= 640` — mobile).
 *
 * Exit: 0 — чисто, 1 — расхождения/пропуски, 2 — нет данных (вход/поход/бэкенд),
 *       3 — макет или стадия не собраны.
 */
import { chromium } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

import { TOL, compareRecords, isNoise } from './lib/parity.mjs';
import { legacyCollect, rolesCollector, uncoveredCollector } from './lib/collectors.mjs';
import { legacyMatch, legacyRows } from './lib/legacy.mjs';
import {
  API, APP, applyMockStage, firstTripId, makeSession, openContext, sessionPage, waitForStable,
} from './lib/session.mjs';
import { buildJsonReport, printReport, printSummary } from './lib/report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const MAP_FILE = path.join(HERE, 'selector-map.json');
const NOISE_FILE = path.join(HERE, 'noise.json');
// Памятка печатается перед каждым прогоном экрана (было объявлено в конце файла
// после process.exit → TDZ «Cannot access before initialization» у runScreen).
const PORT_MEMO = 'перед переносом экрана: skills/port-mock.md (пре-флайт §3, интерактивные проверки §5, DoD §6)';

/* --------------------------------------------------------------------- CLI */

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);
/** Переменные окружения, заданные СНАРУЖИ (до того как ниже мы их выставим сами). */
const TRIP_ENV_GIVEN = Boolean(process.env.PARITY_TRIP_ID || process.env.PARITY_TRIP_NAME);
const PIN_TRIP = opt('trip', process.env.PARITY_TRIP_ID || '');
const PIN_NAME = opt('trip-name', process.env.PARITY_TRIP_NAME || 'AGENT TEST');
if (PIN_NAME && !PIN_TRIP) process.env.PARITY_TRIP_NAME = PIN_NAME;
if (PIN_TRIP) process.env.PARITY_TRIP_ID = PIN_TRIP;
if (flag('help') || args.includes('-h')) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(0);
}

const readJson = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};
const MAP = readJson(MAP_FILE, null);
if (!MAP) { console.error('Нет или битый файл карты: ' + path.relative(REPO, MAP_FILE)); process.exit(2); }
const NOISE = readJson(NOISE_FILE, { screens: {} });

/**
 * k1688: фикстура «как в макете». `scripts/fixture-from-mock.mjs` пишет в карту
 * `fixtureTrip = { name, id }`; экраны с `:id` (m-trip-menu, m-trip-sostav, …) по
 * умолчанию идут по этой фикстуре, чтобы сравнивались одинаковые данные (§12
 * skills/design-parity.md), а не первый поход списка/полигон. `--trip` и `--trip-name`
 * (или переменные PARITY_TRIP_ID / PARITY_TRIP_NAME) перебивают прибивку.
 * Прибитая фикстура удалена → гейт честно падает «нет похода», а не берёт другой поход.
 */
const FIXTURE = MAP.fixtureTrip && typeof MAP.fixtureTrip === 'object' ? MAP.fixtureTrip : null;
const tripArgGiven = args.includes('--trip') || args.includes('--trip-name');
if (FIXTURE?.name && !PIN_TRIP && !tripArgGiven && !TRIP_ENV_GIVEN) {
  process.env.PARITY_TRIP_NAME = FIXTURE.name;
  if (FIXTURE.id) process.env.PARITY_TRIP_ID = String(FIXTURE.id);
  process.env.PARITY_TRIP_STRICT = '1';
  console.log(`поход: фикстура «${FIXTURE.name}» (id ${FIXTURE.id || '?'}) — ${path.relative(REPO, MAP_FILE)} → fixtureTrip`);
}

/** Экраны прежней эвристики (режим `text` и экраны без карты). */
const LEGACY_SCREENS = {
  login: { mock: 'login-web.html', route: '/login', width: 1440, auth: false },
  'm-login': { mock: 'm-login.html', route: '/login', width: 390, auth: false },
  trips: { mock: 'trips-web.html', route: '/trips', width: 1440, auth: true },
  'm-trips': { mock: 'm-trips.html', route: '/trips', width: 390, auth: true },
  'trip-menu': { mock: 'trip-web.html', route: '/trips/:id?stage=menu', width: 1440, auth: true },
  'm-trip-menu': { mock: 'trip2.html', route: '/trips/:id?stage=menu', width: 390, auth: true },
  'm-trip-sostav': { mock: 'trip2.html', route: '/trips/:id?stage=shopping', stage: 'sostav', width: 390, auth: true },
  'm-trip-itog': { mock: 'trip2.html', route: '/trips/:id?stage=ready', stage: 'ready', width: 390, auth: true },
  'trip-checks': { mock: 'trip-web.html', route: '/trips/:id?stage=checks', stage: 'checks', width: 1440, auth: true },
  'trip-itog': { mock: 'trip-web.html', route: '/trips/:id?stage=ready', stage: 'ready', width: 1440, auth: true },
  products: { mock: 'products-web.html', route: '/products', width: 1440, auth: true },
  settings: { mock: 'settings-web.html', route: '/settings', width: 1440, auth: true },
  print: { mock: 'print-web.html', route: '/trips/:id/print', width: 1440, auth: true },
  'm-recipe-cook': { mock: 'm-cook.html', route: '/recipes/184/cook', width: 390, auth: true },
  'm-recipes-market': { mock: 'm-recipes-market.html', route: '/recipes', width: 390, auth: true },
  recipes: { mock: 'recipes-web.html', route: '/recipes', width: 1440, auth: true },
  'recipe-cook': { mock: 'recipes-cook-web.html', route: '/recipes/184/cook', noId: true, width: 1440, auth: true },
  integrations: { mock: 'integrations-web.html', route: '/integrations', width: 1440, auth: true },
  resolution: { mock: 'resolution-web.html', route: '/resolution', width: 1440, auth: true },
};

const mapScreens = MAP.screens || {};
const allScreens = [...new Set([...Object.keys(LEGACY_SCREENS), ...Object.keys(mapScreens)])].sort();
const rolesFor = (screen) => (MAP.map || []).filter((r) => r.screen === screen);

if (flag('list-screens')) {
  for (const name of allScreens) {
    const cfg = mapScreens[name] || LEGACY_SCREENS[name] || {};
    const roles = rolesFor(name).length;
    const mockExists = cfg.mock ? fs.existsSync(path.join(REPO, 'provisions/design-lab', cfg.mock)) : false;
    const mode = roles ? 'map' : 'text';
    console.log(`${name.padEnd(16)} mode=${mode.padEnd(4)} roles=${String(roles).padStart(2)} `
      + `width=${cfg.width || '?'} mock=${cfg.mock || '—'}${mockExists ? '' : ' (НЕТ ФАЙЛА)'}`);
  }
  process.exit(0);
}

const screenSlug = opt('screen', null);
const modeOpt = opt('mode', null);
const maxDiff = Number(opt('max-diff', '0'));
const overlapArea = opt('overlap-area', null);
const asJson = flag('json');
const apiRewriteWanted = !flag('no-proxy-api');
const themeOpt = opt('theme', null); // light|dark: проверить паритет в обеих темах
const openOpt = opt('open', null); // addmeal|addprod: открыть модалку перед замерами

/** Открывает нужную модалку и в макете, и в приложении — затем меряем её роли. */
const OPEN_STEPS = {
  addmeal: [{ mock: '[data-addmeal]', app: '.m-trip-menu .add-row:first-child' }],
  // k1664: та же модалка на ВЕБЕ (trip-web.html #ov-meal) — кнопка в футере дня.
  addmealweb: [{ mock: '[data-addmeal]', app: '.days .day .day-foot-acts button:nth-child(1)' }],
  addprod: [{ mock: '[data-addprodd]', app: '.m-trip-menu .add-row:last-child' }],
  // k1237: мобильные «Походы» — лист создания и вложенный календарь.
  newtrip: [{ mock: '#new', app: '[data-testid="m-trips-head"] .icon-btn.primary' }],
  dates: [
    { mock: '#new', app: '[data-testid="m-trips-head"] .icon-btn.primary' },
    { mock: '#open-cal', app: '[data-testid="trip-form-sheet"] .mp-trip-dates' },
  ],
};

/** Открывает нужную модалку/лист и в макете, и в приложении — затем меряем её роли. */
async function openModal(page, side, which) {
  if (!which) return;
  const steps = OPEN_STEPS[which];
  if (!steps) { console.error('Неизвестный --open: ' + which); return; }
  for (const step of steps) {
    const sel = side === 'mock' ? step.mock : step.app;
    await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.click(); }, sel);
    await page.waitForTimeout(500);
  }
}

/* ---------------------------------------------------- данные для замера */

/**
 * k1687: часть ролей карты data-зависима (например `manual-*` — ручные позиции
 * мобильного меню). Макет нарисован с позициями, а эталонный полигон 37 пуст,
 * поэтому гейт сравнивал «форму с данными» и «форму без данных»
 * (skills/design-parity.md §12) и вечно показывал 5 пропусков, хотя компонент
 * их рисует. Экран со `seedManualItems: true` в карте готовит одну позицию дня
 * через тот же API, что и UI, перед замером и удаляет её после: состояние данных
 * совпадает с макетом, полигон остаётся в эталоне (никаких правок `--reset`).
 */
async function seedManualItem(page, tripId) {
  return page.evaluate(async (trip) => {
    const token = localStorage.getItem('accessToken');
    const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
    const get = async (path) => {
      try {
        const res = await fetch(path, { headers, signal: AbortSignal.timeout(10000) });
        return res.ok ? await res.json() : null;
      } catch { return null; }
    };
    const tripData = await get('/api/v1/trips/' + trip);
    // k1688: у фикстуры «как в макете» ручные позиции уже в данных (их создаёт
    // fixture-from-mock.mjs) — сид не нужен и не должен их трогать.
    if (String(tripData?.name || '').startsWith('MOCK PARITY')) {
      return { skipped: 'фикстура: ручные позиции уже в данных' };
    }
    // Пишем только в полигон (AGENTS.md: походы владельца — только чтение).
    if (!String(tripData?.name || '').startsWith('AGENT TEST')) {
      return { error: 'поход не полигон («AGENT TEST …») — сид не создаю' };
    }
    // чистим остатки прошлых прогонов: иначе позиции копятся (наблюдались id 32, 35)
    const existing = (await get('/api/v1/trips/' + trip + '/manual-items')) || [];
    for (const item of Array.isArray(existing) ? existing : []) {
      await fetch('/api/v1/trips/' + trip + '/manual-items/' + item.id, {
        method: 'DELETE',
        headers,
        signal: AbortSignal.timeout(10000),
      }).catch(() => {});
    }
    const dayId = tripData?.days?.[0]?.id;
    if (dayId == null) return { error: 'у похода нет дней' };
    const recipes = await get('/api/v1/trips/' + trip + '/recipes');
    const recipeId = Array.isArray(recipes) && recipes[0] ? recipes[0].id : null;
    if (recipeId == null) return { error: 'у похода нет рецептов (нет продукта для позиции)' };
    const recipe = await get('/api/v1/recipes/' + recipeId);
    const ingredientId = recipe?.ingredients?.[0]?.ingredientId;
    if (ingredientId == null) return { error: 'в рецепте нет продуктов' };
    try {
      const res = await fetch('/api/v1/trips/' + trip + '/manual-items', {
        method: 'POST', headers,
        body: JSON.stringify({ dayId, ingredientId, amount: 0.2 }),
      });
      if (!res.ok) return { error: 'POST manual-items → ' + res.status };
      const body = await res.json().catch(() => null);
      return body?.id != null ? { id: String(body.id) } : { error: 'ответ без id' };
    } catch (e) { return { error: String(e && e.message || e) }; }
  }, tripId);
}


/**
 * Страховочная уборка сида из Node, а не из браузера: в браузере у mock-страницы
 * другой origin и токен может отсутствовать, из-за чего DELETE молча не проходил
 * и позиции копились (наблюдались id 32, 35, 86). Логин — те же PARITY_EMAIL/PASSWORD,
 * что у гейта; удаляются только ручные позиции указанного похода.
 */
async function dropManualItemsNode(tripId) {
  try {
    const api = process.env.PARITY_API || 'http://localhost:8080/api/v1';
    const login = await fetch(api + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: process.env.PARITY_EMAIL || 'review@provision.app',
        password: process.env.PARITY_PASSWORD || 'review12345',
      }),
    });
    if (!login.ok) return;
    const token = (await login.json());
    const auth = { Authorization: 'Bearer ' + (token.accessToken || token.token) };
    const list = await (await fetch(api + '/trips/' + tripId + '/manual-items', { headers: auth })).json();
    for (const item of Array.isArray(list) ? list : []) {
      const del = await fetch(api + '/trips/' + tripId + '/manual-items/' + item.id, { method: 'DELETE', headers: auth });
      if (del.status >= 400 && del.status !== 404) {
        console.error('[seed] node-уборка ' + item.id + ' → ' + del.status);
      }
    }
  } catch (e) {
    console.error('[seed] node-уборка не удалась: ' + (e && e.message || e));
  }
}

async function dropManualItem(page, tripId, itemId) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const status = await page.evaluate(async ({ trip, id }) => {
        const token = localStorage.getItem('accessToken');
        const res = await fetch('/api/v1/trips/' + trip + '/manual-items/' + id, {
          method: 'DELETE',
          headers: token ? { Authorization: 'Bearer ' + token } : {},
          signal: AbortSignal.timeout(10000),
        });
        return res.status;
      }, { trip: tripId, id: itemId });
      if (status === 204 || status === 200 || status === 404) return;
      console.error('[seed] DELETE manual-items ' + itemId + ' → ' + status + ' (попытка ' + attempt + ')');
    } catch (e) {
      console.error('[seed] не удалось убрать ручную позицию ' + itemId + ': ' + (e && e.message || e));
    }
  }
}

if (screenSlug && !LEGACY_SCREENS[screenSlug] && !mapScreens[screenSlug]) {
  console.error(`Неизвестный экран: ${screenSlug}. Доступны: ${allScreens.join(', ')}`);
  process.exit(2);
}

const viewOf = (width) => (width <= 640 ? 'mobile' : 'web');

// Мобильный WebView показывает оверлейные скроллбары; классический скроллбар
// десктопного headless забирает 10px и создаёт ложные diff'ы ширины на обеих
// сторонах. Прячем его и в макете, и в приложении — условия сравнения равны.
const HIDE_SCROLLBAR = 'html{scrollbar-width:none} ::-webkit-scrollbar{display:none;width:0;height:0}';

/* ------------------------------------------------------------------ сеть */

const httpOk = async (url, ms = 2000) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
    return res.ok;
  } catch { return false; }
};

/* ---------------------------------------------------------------- прогон */

async function runScreen(browser, slug, opts) {
  const cfgMap = mapScreens[slug];
  const cfg = { ...(LEGACY_SCREENS[slug] || {}), ...(cfgMap || {}) };
  // Роли модалок меряем только при --open; на базовом экране они были бы
  // пропусками (модалка ещё не открыта).
  let roles = rolesFor(slug).filter((r) => openOpt ? (!r.modal || r.modal === openOpt) : !r.modal);
  console.log(PORT_MEMO);
  const mode = modeOpt || (roles.length && cfgMap ? 'map' : 'text');
  const width = Number(opts.width || cfg.width || 1440);
  const view = viewOf(width);
  if (!cfg.mock) return { slug, status: 'no-data', exit: 2, mode, width, view, message: 'экран не описан (нет mock)' };
  const mockPath = path.join(REPO, 'provisions/design-lab', cfg.mock);
  if (!fs.existsSync(mockPath)) return { slug, status: 'no-mock', exit: 3, mode, width, view, message: `нет макета ${cfg.mock}` };
  if (mode === 'map' && !roles.length) return { slug, status: 'no-map', exit: 2, mode, width, view, message: 'нет карты для экрана (используйте --mode text)' };

  const rewriteApi = opts.rewriteApi;
  // k1687: подготовленные данные и страница приложения — нужны в finally.
  let seededItemId = null;
  let seededTripId = null;
  let appPage = null;
  // k1987: экраны входа (anonymous в карте) меряются без кэша авторизации.
  const ctx = await openContext(browser, width, rewriteApi, { anonymous: cfg.anonymous });
  const mockPage = await ctx.newPage();
  try {
    await mockPage.goto(pathToFileURL(mockPath).href, { waitUntil: 'load' });
    await mockPage.addStyleTag({ content: HIDE_SCROLLBAR });
    if (themeOpt === 'light' || themeOpt === 'dark') {
      await mockPage.evaluate((t) => document.documentElement.setAttribute('data-theme', t), themeOpt);
    }
    await mockPage.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    const stage = cfg.stage || null;
    const stageRes = await applyMockStage(mockPage, stage);
    if (!stageRes.ok) {
      return { slug, status: 'no-mock', exit: 3, mode, width, view, message: stageRes.detail };
    }
    await mockPage.waitForTimeout(stage ? 250 : 500);
    await openModal(mockPage, 'mock', openOpt);
    // k1239: экраны-подэкраны без модалки (табы «Интеграций»): клики по макету
    // из `screens[].clicks`, чтобы состояние макета совпало с маршрутом приложения.
    for (const sel of (cfg.clicks || [])) {
      await mockPage.evaluate((s) => { const el = document.querySelector(s); if (el) el.click(); }, sel);
      await mockPage.waitForTimeout(250);
    }

    const mockEntries = mode === 'map'
      ? await mockPage.evaluate(rolesCollector, { roles, side: 'mock' })
      : await legacyCollect(mockPage);

    // приложение: авторизованные экраны — общая сессия, анонимные — своя вкладка
    let page;
    if (cfg.auth) {
      page = await sessionPage(browser, opts.session, width, rewriteApi);
      if (page.error !== undefined) {
        const detail = page.error ? ` (${page.error})` : '';
        return { slug, status: 'no-data', exit: 2, mode, width, view, message: `вход не удался${detail}` };
      }
      appPage = page;
    } else {
      page = await ctx.newPage();
    }

    let route = cfg.route;
    if (route.includes(':id')) {
      if (page.url().indexOf('/trips') < 0) await page.goto(APP + '/trips', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForSelector('a[href*="/trips/"]', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(800);
      const trip = await firstTripId(page);
      if (!trip.id) {
        return {
          slug, status: 'no-data', exit: 2, mode, width, view,
          message: trip.via === 'name-miss'
            ? 'нет фикстуры «MOCK PARITY …» — создайте: node scripts/fixture-from-mock.mjs'
            : 'нет похода (ни в DOM /trips, ни в API)',
        };
      }
      route = route.replace(':id', trip.id);
      // k1687: данные готовим ДО перехода на экран — приложение читает
      // manual-items при загрузке, после загрузки POST был бы не виден.
      if (cfg.seedManualItems) {
        const seeded = await seedManualItem(page, trip.id);
        if (seeded.id) { seededItemId = seeded.id; seededTripId = trip.id; }
        else if (!seeded.skipped) console.error(`[seed] ${slug}: ручная позиция не создана — ${seeded.error}`);
        else if (process.env.PARITY_VERBOSE === '1') console.log(`[seed] ${slug}: ${seeded.skipped}`);
      }
    }
    await page.goto(APP + route + (route.includes('?') ? '&' : '?') + 'v=' + Date.now(), { waitUntil: 'networkidle' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.addStyleTag({ content: HIDE_SCROLLBAR });
    if (themeOpt === 'light' || themeOpt === 'dark') {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), themeOpt);
    }
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await waitForStable(page);
    await page.waitForTimeout(cfg.auth ? 600 : 300);
    // k1614: экраны с данными из сети — дождаться данных, иначе «медленная
    // загрузка»/разовый 502 dev-прокси выглядит как 6/15 ролей и FAIL.
    // Один контролируемый повтор (перезагрузка) — условие стенда, не подгонка:
    // сравнение идёт по фактически отрисованному DOM.
    if (cfg.waitApp) {
      const found = await page.waitForSelector(cfg.waitApp, { timeout: 20000 })
        .then(() => true).catch(() => false);
      if (!found) {
        await page.reload({ waitUntil: 'networkidle' });
        await waitForStable(page);
        await page.waitForTimeout(800);
        await page.waitForSelector(cfg.waitApp, { timeout: 20000 }).catch(() => {});
      }
    }
    await openModal(page, 'app', openOpt);
    // k1614: подэкран, который в приложении открывается кликом (лист «Связать
    // название» у «Разбора»): `screens[].appClicks` — те же клики, что `clicks`
    // у макета, но по приложению. Без них состояние модалки не совпадёт.
    //
    // Данные приходят после монтирования, а dev-прокси иногда отдаёт 502 на первой
    // загрузке (в логах прокси 502, повтор — 200): тогда кликать некуда. Поэтому
    // один контролируемый повтор — перезагрузка и те же клики (это условие стенда,
    // а не подгонка замеров: сравнение всегда идёт по реально отрисованному DOM).
    // k2473: экран, достижимый только навигацией ВНУТРИ сессии. 404 нельзя открыть
    // прямым page.goto: холодный старт (location.key === 'default', п.17) уводит
    // неизвестный URL на /trips. `screens[].appNavigate` делает client-side переход
    // после загрузки (history.pushState + popstate) — документ и сессия те же.
    // Это НЕ ослабление сверки: роли собираются с фактически отрисованного DOM.
    if (cfg.appNavigate) {
      await page.evaluate((to) => {
        const base = window.history.state || {};
        window.history.pushState(
          { ...base, usr: null, key: 'parity-nav', idx: (typeof base.idx === 'number' ? base.idx : 0) + 1 },
          '',
          to,
        );
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, cfg.appNavigate);
      await page.waitForTimeout(500);
    }

    const appClicks = cfg.appClicks || [];
    if (appClicks.length) {
      const clickAll = async () => {
        for (const sel of appClicks) {
          await page.waitForSelector(sel, { timeout: 15000 }).catch(() => {});
          await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.click(); }, sel);
          await page.waitForTimeout(400);
        }
        return page.evaluate((sels) => sels.every((s) => document.querySelector(s) != null), appClicks);
      };
      const ok = await clickAll();
      if (!ok) {
        await page.reload({ waitUntil: 'networkidle' });
        await waitForStable(page);
        await page.waitForTimeout(800);
        await clickAll();
      }
    }

    if (process.env.DEBUG_PARITY) {
      const dbg = await page.evaluate(() => ({ href: location.href, htmlLen: document.body.innerHTML.length }));
      console.error('[debug]', JSON.stringify(dbg));
    }

    const noiseCfg = (NOISE.screens || {})[slug] || {};
    if (mode === 'map') {
      const appEntries = await page.evaluate(rolesCollector, { roles, side: 'app' });
      const minArea = opts.overlapArea != null ? Number(opts.overlapArea)
        : Number(cfg.overlapMinArea != null ? cfg.overlapMinArea : 1);
      const res = compareRecords(roles, mockEntries, appEntries, { tol: TOL, minOverlapArea: minArea });
      const mapSelectors = roles.map((r) => r.app).filter(Boolean);
      const rawUncovered = await page.evaluate(uncoveredCollector, { mapSelectors, noiseSelectors: noiseCfg.selectors || [] });
      const uncovered = rawUncovered.filter((r) => !isNoise(r, noiseCfg.patterns || []));
      const failed = res.missing > 0 || res.diffCount > opts.maxDiff || res.overlaps.some((o) => o.side === 'app');
      return {
        slug, status: failed ? 'diffs' : 'clean', exit: failed ? 1 : 0, mode, width, view,
        mockCount: mockEntries.length, appCount: appEntries.length, roles: roles.length,
        matched: roles.length - res.missing, rows: res.rows, overlaps: res.overlaps,
        uncovered, missing: res.missing, diffCount: res.diffCount,
      };
    }

    const appLegacy = await legacyCollect(page);
    const { pairs, unmatchedApp } = legacyMatch(mockEntries, appLegacy);
    const rows = legacyRows(pairs, unmatchedApp);
    const failed = rows.length > opts.maxDiff;
    return {
      slug, status: failed ? 'diffs' : 'clean', exit: failed ? 1 : 0, mode, width, view,
      mockCount: mockEntries.length, appCount: appLegacy.length,
      matched: pairs.filter(([, a]) => a).length, legacyRows: rows,
    };
  } finally {
    // k1687: убираем подготовленную позицию — полигон возвращается к эталону.
    if (seededItemId && appPage) await dropManualItem(appPage, seededTripId, seededItemId);
    if (seededTripId) await dropManualItemsNode(seededTripId);
    await ctx.close();
  }
}

/* -------------------------------------------------------------------- main */

const targets = screenSlug ? [screenSlug]
  : modeOpt === 'text'
    ? allScreens.filter((s) => LEGACY_SCREENS[s])
    : allScreens.filter((s) => mapScreens[s] && rolesFor(s).length);

const browser = await chromium.launch();
const session = makeSession();
const results = [];
try {
  const proxyOk = await httpOk(APP + '/api/v1/meta');
  const directOk = await httpOk(API + '/meta');
  const rewriteApi = apiRewriteWanted && !proxyOk && directOk;
  const needAuth = targets.some((s) => (mapScreens[s] || LEGACY_SCREENS[s] || {}).auth);
  if (needAuth && !rewriteApi && !proxyOk && !directOk) {
    console.error('Нет доступа к API: /api/v1 через ' + APP + ' не отвечает, ' + API + '/meta тоже — '
      + 'авторизованные экраны не измерить (exit 2). Поднимите бэкенд :8080 или прокси :3000.');
    process.exit(2);
  }
  if (!asJson) {
    console.log(`стенд: приложение ${APP}; API ${rewriteApi ? 'напрямую ' + API + ' (dev-прокси не отвечает)' : API}`);
  }
  for (const slug of targets) {
    const r = await runScreen(browser, slug, { maxDiff, rewriteApi, overlapArea, session, width: opt('width', null) });
    results.push(r);
    if (!asJson) printReport(r);
  }
} finally {
  if (session.ctx) await session.ctx.close().catch(() => {});
  await browser.close();
}

const exit = results.some((r) => r.exit === 3) ? 3
  : results.some((r) => r.exit === 2) ? 2
    : results.some((r) => r.exit === 1) ? 1 : 0;

if (asJson) {
  console.log(buildJsonReport(results, { app: APP, api: API, exit, mode: opt('mode', 'auto') }));
} else if (targets.length > 1) {
  printSummary(results, exit);
}
process.exit(exit);

