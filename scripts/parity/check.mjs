#!/usr/bin/env node
/**
 * Машинная сверка структуры макета и приложения (k-parity).
 *
 * Запуск:
 *   node scripts/parity/check.mjs --screen trip --view web [--width 1440]
 *   node scripts/parity/check.mjs --screen add-meal --view web
 *
 * Сравнивает НАБОРЫ заголовков, табов и кнопок (DOM-порядок) макета
 * provisions/design-lab/<mock>.html и приложения на localhost:5173.
 * Плюс печатает размеры/отступы ключевых элементов обеих сторон.
 * exit 1 — если разошлись заголовки/табы/кнопки; 0 — наборы совпали.
 */
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const SCREENS = {
  trip: { mock: 'trip-web.html', appPath: '/trips', scope: null, width: 1440 },
  'add-meal': { mock: 'trip-web.html', appPath: '/trips', scope: '#ov-meal', width: 1440, openMeal: true },
};
const screenName = opt('screen', 'trip');
const cfg = SCREENS[screenName];
if (!cfg) {
  console.error(`Неизвестный экран: ${screenName}. Доступны: ${Object.keys(SCREENS).join(', ')}`);
  process.exit(2);
}
const view = opt('view', 'web');
const width = Number(opt('width', cfg.width));
const APP = 'http://localhost:5173';

const signature = async (page, scope) => page.evaluate((sel) => {
  const root = sel ? document.querySelector(sel) : document;
  if (!root) return { missingScope: sel };
  const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const pick = (nodes) => nodes.filter(visible).map(text).filter(Boolean);
  const heads = pick([...root.querySelectorAll('h1, h2, h3, .modal-title, [role="heading"]')]);
  const tabs = pick([...root.querySelectorAll('[role="tab"], .tabs button, .seg button, [data-st], [data-rt]')]);
  const buttons = pick([...root.querySelectorAll('button, [role="button"]')]);
  const fields = [...root.querySelectorAll('input, select, textarea')].filter(visible).map((el) => ({
    tag: el.tagName.toLowerCase(),
    type: el.getAttribute('type') || '',
    label: el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.id || '',
  }));
  const boxes = [...root.querySelectorAll('h1, h2, h3, .modal-title, button, [role="tab"], input, select')]
    .filter(visible).slice(0, 40).map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        text: text(el).slice(0, 40),
        w: Math.round(r.width), h: Math.round(r.height),
        mt: cs.marginTop, ml: cs.marginLeft, pt: cs.paddingTop, pl: cs.paddingLeft,
      };
    });
  return { heads, tabs, buttons, fields, boxes, href: location.href };
}, scope);

const setDiff = (a, b) => {
  const A = new Set(a), B = new Set(b);
  return { onlyA: [...A].filter(x => !B.has(x)), onlyB: [...B].filter(x => !A.has(x)) };
};
const show = (label, list) => console.log(`  ${label}: ${list.length ? list.join(' | ') : '—'}`);
const report = (name, mock, app, failOn) => {
  const dHeads = setDiff(mock.heads, app.heads);
  const dTabs = setDiff(mock.tabs, app.tabs);
  const dBtns = setDiff(mock.buttons, app.buttons);
  console.log(`\n=== ${name} (${view}, ${width}px) ===`);
  console.log('Заголовки'); show('макет  ', mock.heads); show('прилож.', app.heads);
  console.log('Табы'); show('макет  ', mock.tabs); show('прилож.', app.tabs);
  console.log('Кнопки'); show('макет  ', mock.buttons.slice(0, 25)); show('прилож.', app.buttons.slice(0, 25));
  console.log('Поля'); show('макет  ', mock.fields.map(f => `${f.tag}${f.label ? ':' + f.label : ''}`));
  show('прилож.', app.fields.map(f => `${f.tag}${f.label ? ':' + f.label : ''}`));
  console.log('Размеры/отступы (первые 8)');
  console.log('  макет  ', mock.boxes.slice(0, 8).map(b => `${b.tag}[${b.text}] ${b.w}x${b.h} m:${b.mt}/${b.ml} p:${b.pt}/${b.pl}`).join('\n           ') || '—');
  console.log('  прилож.', app.boxes.slice(0, 8).map(b => `${b.tag}[${b.text}] ${b.w}x${b.h} m:${b.mt}/${b.ml} p:${b.pt}/${b.pl}`).join('\n           ') || '—');
  console.log('DIFF');
  let bad = false;
  for (const [label, d, need] of [
    ['заголовки', dHeads, failOn.heads],
    ['табы', dTabs, failOn.tabs],
    ['кнопки', dBtns, failOn.buttons],
  ]) {
    if (!need) continue;
    if (d.onlyA.length) { console.log(`  ❌ ${label}: нет в приложении — ${d.onlyA.join(' | ')}`); bad = true; }
    if (d.onlyB.length) { console.log(`  ❌ ${label}: лишнее в приложении — ${d.onlyB.join(' | ')}`); bad = true; }
    if (!d.onlyA.length && !d.onlyB.length) console.log(`  ✅ ${label}: совпали`);
  }
  return bad;
};

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const mockUrl = pathToFileURL(path.resolve('provisions/design-lab', cfg.mock)).href;
  await page.goto(mockUrl, { waitUntil: 'domcontentloaded' });
  if (cfg.scope) {
    await page.evaluate((sel) => document.querySelector(sel)?.classList.add('is-open'), cfg.scope);
  }
  const mock = await signature(page, cfg.scope);

  // Приложение: логин ревьюером, затем поход и (для add-meal) модалка.
  await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', process.env.REVIEW_EMAIL || 'review@provision.app');
  await page.fill('#login-password', process.env.REVIEW_PASSWORD || 'review12345');
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.waitForURL(/\/trips/, { timeout: 15_000 }).catch(() => {});
  // Поход берём через API: у ревьюера список может быть пуст, а сверяем детальную.
  const API = (process.env.API_BASE || 'http://localhost:8080/api/v1').replace(/\/$/, '');
  const tripId = await page.evaluate(async (api) => {
    const token = await new Promise((res) => {
      const r = indexedDB.open('ProvisionDB');
      r.onsuccess = () => {
        const g = r.result.transaction('auth', 'readonly').objectStore('auth').get('tokens');
        g.onsuccess = () => res(g.result ? g.result.accessToken : null);
      };
      r.onerror = () => res(null);
    });
    if (!token) return null;
    let res = await fetch(api + '/trips', { headers: { Authorization: 'Bearer ' + token } });
    let trips = res.ok ? await res.json() : [];
    if (!Array.isArray(trips) || !trips.length) return null;
    return String(trips[0].id);
  }, API);
  if (!tripId) {
    console.error('Нет ни одного похода у ревьюера — создайте поход (POST /api/v1/trips) и повторите.');
    process.exit(2);
  }
  await page.goto(`${APP}/trips/${tripId}?stage=menu`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  if (cfg.openMeal) {
    const add = page.getByRole('button', { name: /Добавить блюдо/ }).first();
    await add.click({ timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(1200);
  }
  const appSig = await signature(page, screenName === 'add-meal' ? '[role="dialog"], .modal-sheet, #ov-meal' : null);
  const bad = report(screenName, mock, appSig, { heads: true, tabs: true, buttons: screenName !== 'add-meal' ? true : true });
  await context.close();
  process.exit(bad ? 1 : 0);
} finally {
  await browser.close();
}
