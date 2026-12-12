#!/usr/bin/env node
/**
 * Машинная сверка структуры макета и приложения (k-parity).
 *
 * Запуск:
 *   node scripts/parity/check.mjs --screen trip --view web
 *   node scripts/parity/check.mjs --screen add-meal --view web
 *   node scripts/parity/check.mjs --mock m-trips.html --path /trips --view mobile
 *   node scripts/parity/check.mjs --mock products-web.html --path /products
 *
 * Сравнивает НАБОРЫ заголовков, табов и кнопок (DOM-порядок) макета
 * provisions/design-lab/<mock>.html и приложения на localhost:5173.
 * Плюс печатает размеры/отступы ключевых элементов обеих сторон.
 * --mock/--path задают экран без записи в SCREENS; --view mobile = ширина 390.
 * exit 1 — если разошлись гейтуемые наборы экрана; 0 — совпали.
 */
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

import {
  checkMealTypes, fieldKey, fillTripId, resolveMockFile, resolveScreen, resolveWidth, routeNeedsTrip, setDiff,
} from './lib/check-core.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const SCREENS = {
  trip: {
    mock: 'trip-web.html', appPath: '/trips/:id?stage=menu', mockScope: null, appScope: null,
    gate: { heads: true, tabs: true, buttons: true },
  },
  'add-meal': {
    mock: 'trip-web.html', appPath: '/trips/:id?stage=menu', openMeal: true,
    // Сверяем модалку, а не страницу под ней: макет #ov-meal .modal, приложение .add-meal-modal.
    mockScope: '#ov-meal .modal', appScope: '.add-meal-modal',
    // Макет наполняет модалку своим openAddMeal(): от одного is-open типы и список блюд пусты.
    mockOpen: 'openAddMeal(0)',
    // Шум = данные каталога (блюда, пагинация, меню категорий), а не разметка модалки.
    noise: '.pick-list, .pick, .pickrow, [role="option"], .list-more, .dd-menu',
    // Типы приёма сверяются отдельно и по порядку; кнопки шапки/подвала — отдельный набор actions.
    gate: { heads: true, tabs: true, types: true, fields: true, actions: true },
  },
};
const screenArg = opt('screen', '');
const mockArg = opt('mock', '');
const pathArg = opt('path', '');
// Без --screen, но с --mock/--path — разовый экран; совсем без аргументов — trip.
const target = resolveScreen({
  screen: screenArg || (!mockArg && !pathArg ? 'trip' : ''),
  mock: mockArg,
  appPath: pathArg,
  screens: SCREENS,
});
if (target.error) {
  console.error(target.error);
  process.exit(2);
}
const { screenName, cfg } = target;
const view = opt('view', 'web');
const width = resolveWidth(view, opt('width', ''));
const APP = 'http://localhost:5173';

const signature = async (page, scope, opts = {}) => page.evaluate(({ sel, noise }) => {
  const root = sel ? document.querySelector(sel) : document;
  if (!root) return { missingScope: sel };
  const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const noisy = (el) => (noise ? Boolean(el.closest(noise)) : false);
  const keep = (el) => visible(el) && !noisy(el);
  const pick = (nodes) => nodes.filter(keep).map(text).filter(Boolean);
  // Типы приёма — отдельный набор по семантике (#m-type), а не «любые .seg button».
  const typeNodes = [...root.querySelectorAll('#m-type button, [data-mt]')];
  const heads = pick([...root.querySelectorAll('h1, h2, h3, .modal-title, [role="heading"]')]);
  const tabs = pick([...root.querySelectorAll('[role="tab"], .tabs button, .seg button, [data-st], [data-rt]')]
    .filter((el) => !typeNodes.includes(el)));
  const types = pick(typeNodes);
  const buttons = pick([...root.querySelectorAll('button, [role="button"]')]);
  const actions = pick([...root.querySelectorAll('.modal-head button, .modal-foot button')]);
  const fields = [...root.querySelectorAll('input, select, textarea')].filter(keep).map((el) => ({
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute('type') || '',
    placeholder: el.getAttribute('placeholder') || '',
    ariaLabel: el.getAttribute('aria-label') || '',
    id: el.id || '',
  }));
  const boxes = [...root.querySelectorAll('h1, h2, h3, .modal-title, button, [role="tab"], input, select')]
    .filter(keep).slice(0, 40).map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        text: text(el).slice(0, 40),
        w: Math.round(r.width), h: Math.round(r.height),
        mt: cs.marginTop, ml: cs.marginLeft, pt: cs.paddingTop, pl: cs.paddingLeft,
      };
    });
  return { heads, tabs, types, buttons, actions, fields, boxes, href: location.href };
}, { sel: scope, noise: opts.noise ?? null });

const show = (label, list) => console.log('  ' + label + ': ' + (list.length ? list.join(' | ') : '—'));

/** Строка диффа: гейтится (need) или печатается как инфо. true = провал гейта. */
const diffLine = (label, d, need) => {
  const differ = d.onlyA.length > 0 || d.onlyB.length > 0;
  if (!need) {
    if (differ) console.log('  ℹ️ ' + label + ': макет+ ' + (d.onlyA.join(' | ') || '—') + '; приложение+ ' + (d.onlyB.join(' | ') || '—'));
    return false;
  }
  if (d.onlyA.length) console.log('  ❌ ' + label + ': нет в приложении — ' + d.onlyA.join(' | '));
  if (d.onlyB.length) console.log('  ❌ ' + label + ': лишнее в приложении — ' + d.onlyB.join(' | '));
  if (!differ) console.log('  ✅ ' + label + ': совпали');
  return differ;
};

const report = (name, mock, app, gate = {}) => {
  const dHeads = setDiff(mock.heads, app.heads);
  const dTabs = setDiff(mock.tabs, app.tabs);
  const dBtns = setDiff(mock.buttons, app.buttons);
  const dActions = setDiff(mock.actions, app.actions);
  const dFields = setDiff(mock.fields.map(fieldKey), app.fields.map(fieldKey));
  const types = checkMealTypes(mock.types, app.types);
  console.log('\n=== ' + name + ' (' + view + ', ' + width + 'px) ===');
  console.log('Заголовки'); show('макет  ', mock.heads); show('прилож.', app.heads);
  console.log('Табы'); show('макет  ', mock.tabs); show('прилож.', app.tabs);
  console.log('Типы приёма'); show('макет  ', mock.types); show('прилож.', app.types);
  console.log('Кнопки'); show('макет  ', mock.buttons.slice(0, 25)); show('прилож.', app.buttons.slice(0, 25));
  console.log('Действия (шапка/подвал)'); show('макет  ', mock.actions); show('прилож.', app.actions);
  console.log('Поля'); show('макет  ', mock.fields.map(fieldKey)); show('прилож.', app.fields.map(fieldKey));
  console.log('Размеры/отступы (первые 8)');
  console.log('  макет  ', mock.boxes.slice(0, 8).map((b) => b.tag + '[' + b.text + '] ' + b.w + 'x' + b.h + ' m:' + b.mt + '/' + b.ml + ' p:' + b.pt + '/' + b.pl).join('\n           ') || '—');
  console.log('  прилож.', app.boxes.slice(0, 8).map((b) => b.tag + '[' + b.text + '] ' + b.w + 'x' + b.h + ' m:' + b.mt + '/' + b.ml + ' p:' + b.pt + '/' + b.pl).join('\n           ') || '—');
  console.log('DIFF');
  if (gate.types) {
    if (types.ok) console.log('  ✅ типы приёма: совпали (4)');
    else console.log('  ❌ типы приёма: ожидалось ' + types.expected.join(' | ') + '; макет ' + (types.mock.join(' | ') || '—') + '; приложение ' + (types.app.join(' | ') || '—'));
  }
  return [
    diffLine('заголовки', dHeads, gate.heads),
    diffLine('табы', dTabs, gate.tabs),
    diffLine('кнопки', dBtns, gate.buttons),
    diffLine('действия', dActions, gate.actions),
    diffLine('поля', dFields, gate.fields),
    gate.types ? !types.ok : false,
  ].some(Boolean);
};

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const mockUrl = pathToFileURL(path.resolve(resolveMockFile(cfg.mock))).href;
  await page.goto(mockUrl, { waitUntil: 'domcontentloaded' });
  if (cfg.mockOpen) {
    // Макет наполняет модалку своим openAddMeal(): просто is-open оставляет типы и список пустыми.
    const opened = await page.evaluate((expr) => {
      try { (0, eval)(expr); } catch { /* проверим видимость ниже */ }
      return Boolean(document.querySelector('#ov-meal')?.classList.contains('is-open'));
    }, cfg.mockOpen);
    if (!opened) {
      console.warn('Макет: ' + cfg.mockOpen + ' не открыл модалку — сравниваю только видимую часть');
      await page.evaluate(() => document.querySelector('#ov-meal')?.classList.add('is-open'));
    }
  }
  const mock = await signature(page, cfg.mockScope, { noise: cfg.noise });

  // Приложение: логин ревьюером, затем маршрут (--path / appPath); :id заменяется id похода.
  await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', process.env.REVIEW_EMAIL || 'review@provision.app');
  await page.fill('#login-password', process.env.REVIEW_PASSWORD || 'review12345');
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.waitForURL(/\/trips/, { timeout: 15_000 }).catch(() => {});
  let tripId = null;
  if (routeNeedsTrip(cfg.appPath)) {
    // Поход берём через API: у ревьюера список может быть пуст, а сверяем детальную.
    // Токен читаем из IndexedDB страницы, а HTTP делаем из Node (context.request):
    // прямой fetch из страницы :5173 на :8080 падал «Failed to fetch» (CORS/origin).
    const API = (process.env.API_BASE || 'http://localhost:8080/api/v1').replace(/\/$/, '');
    const token = await page.evaluate(() => new Promise((res) => {
      const r = indexedDB.open('ProvisionDB');
      r.onsuccess = () => {
        const g = r.result.transaction('auth', 'readonly').objectStore('auth').get('tokens');
        g.onsuccess = () => res(g.result ? g.result.accessToken : null);
      };
      r.onerror = () => res(null);
    }));
    const tripsRes = token ? await context.request.get(API + '/trips', { headers: { Authorization: 'Bearer ' + token } }) : null;
    const trips = tripsRes && tripsRes.ok() ? await tripsRes.json() : [];
    tripId = Array.isArray(trips) && trips.length ? String(trips[0].id) : null;
    if (!tripId) {
      console.error('Нет ни одного похода у ревьюера — создайте поход (POST /api/v1/trips) и повторите.');
      process.exit(2);
    }
  }
  await page.goto(APP + fillTripId(cfg.appPath, tripId), { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  if (cfg.openMeal) {
    const add = page.getByRole('button', { name: /Добавить блюдо/ }).first();
    await add.click({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(1200);
  }
  const appSig = await signature(page, cfg.appScope, { noise: cfg.noise });
  if (mock.missingScope || appSig.missingScope) {
    console.error('Не найден скоуп: ' + (mock.missingScope || appSig.missingScope));
    process.exit(2);
  }
  // Гейт по экрану: trip — заголовки/табы/кнопки; add-meal — модалка (типы приёма отдельно,
  // действия шапки/подвала отдельно, список блюд и меню категорий исключены как данные).
  const bad = report(screenName, mock, appSig, cfg.gate);
  await context.close();
  process.exit(bad ? 1 : 0);
} finally {
  await browser.close();
}
