#!/usr/bin/env node
/**
 * Полный поэлементный дифф макета и приложения (k1282).
 *
 *   node scripts/parity/full-diff.mjs --screen <slug> [--view web|mobile] [--width 1440]
 *
 * Собирает ВСЕ видимые элементы заданных типов с computed-стилями, сопоставляет
 * пo (tag,text/aria) и печатает таблицу расхождений + сводку.
 * Exit 1, если есть расхождения сверх допуска (1px для размеров/отступов/шрифта,
 * цвета — точное совпадение с нормализацией rgba/transparent).
 */
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const APP = 'http://localhost:5173';
const API = (process.env.API_BASE || 'http://localhost:8080/api/v1').replace(/\/$/, '');

const SCREENS = {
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
  recipes: { mock: 'recipes-web.html', route: '/recipes', width: 1440, auth: true },
  integrations: { mock: 'integrations-web.html', route: '/integrations', width: 1440, auth: true },
  resolution: { mock: 'resolution-web.html', route: '/resolution', width: 1440, auth: true },
};

const slug = opt('screen', 'login');
const cfg = SCREENS[slug];
if (!cfg) { console.error('Неизвестный экран: ' + slug + '. Доступны: ' + Object.keys(SCREENS).join(', ')); process.exit(2); }
const view = opt('view', cfg.width <= 640 ? 'mobile' : 'web');
const width = Number(opt('width', cfg.width));
const TOL = 1;

const SELECTOR = 'button, a, input, select, textarea, h1, h2, h3, h4, .section-label, .meal, .prow, .trip-card, .modal, .overlay, .ready-kv, .stage-ready .kv, .stage-ready .rowitem';

const collect = (page) => page.evaluate((sel) => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  // k1342: ширина текста по canvas — чтобы отличить «блок тянется родителем» от вёрстки.
  const measure = (text, cs) => {
    if (!text) return null;
    try {
      const cv = document.createElement('canvas').getContext('2d');
      cv.font = (cs.fontStyle || 'normal') + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      return +cv.measureText(text).width.toFixed(2);
    } catch { return null; }
  };
  return [...document.querySelectorAll(sel)].filter(vis).map((el, idx) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      idx,
      tag: el.tagName.toLowerCase(),
      text: norm(el.textContent).slice(0, 60),
      aria: el.getAttribute('aria-label') || '',
      ph: el.getAttribute('placeholder') || '',
      tid: el.getAttribute('data-testid') || '',
      title: el.getAttribute('title') || '',
      placeholder: el.getAttribute('placeholder') || '',
      type: el.getAttribute('type') || '',
      w: Math.round(r.width), h: Math.round(r.height),
      radius: cs.borderTopLeftRadius,
      padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' '),
      font: cs.fontSize + '/' + cs.fontWeight,
      ls: cs.letterSpacing,
      tw: measure(norm(el.textContent), cs),
      color: cs.color, bg: cs.backgroundColor, border: cs.borderTopColor, bgImage: cs.backgroundImage !== 'none',
    };
  });
}, SELECTOR);

const normColor = (c) => {
  if (!c) return '';
  const s = String(c).replace(/\s+/g, '');
  if (s === 'transparent' || s === 'rgba(0,0,0,0)') return 'transparent';
  return s;
};
const same = (a, b) => normColor(a) === normColor(b);
const px = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const paddingDiff = (a, b) => {
  const A = String(a).split(' ').map(px), B = String(b).split(' ').map(px);
  if (A.length !== B.length || A.some((x) => x == null) || B.some((x) => x == null)) return 0;
  return Math.max(...A.map((v, i) => Math.abs(v - B[i])));
};
const fontDiff = (a, b) => {
  const [as, aw] = String(a).split('/'), [bs, bw] = String(b).split('/');
  return Math.abs((px(as) ?? 0) - (px(bs) ?? 0)) + (aw === bw ? 0 : 999);
};

const key = (e) => (e.tid ? 'tid|' + e.tid : e.tag + '|' + (e.aria || e.ph || e.text || '#'));
const match = (mock, app) => {
  const used = new Set();
  const pairs = [];
  for (const m of mock) {
    // 1) точный ключ (tag + aria/placeholder/текст)
    let hit = app.find((a, i) => !used.has(i) && key(a) === key(m));
    // 2) тот же aria или тот же placeholder
    if (!hit) hit = app.find((a, i) => !used.has(i) && a.tag === m.tag
      && ((m.aria && a.aria === m.aria) || (m.ph && a.ph === m.ph)));
    // 2b) тот же data-testid (самый надёжный признак одного и того же элемента)
    if (!hit) hit = app.find((a, i) => !used.has(i) && m.tid && a.tid === m.tid);
    // 2c) тот же title (иконки-кнопки без текста)
    if (!hit) hit = app.find((a, i) => !used.has(i) && m.title && a.title === m.title);
    // 3) префикс текста — минимум 8 символов, иначе односимвольные кнопки склеиваются
    if (!hit) hit = app.find((a, i) => !used.has(i) && a.tag === m.tag
      && (a.text.length >= 8 || m.text.length >= 8)
      && a.text.startsWith(m.text.slice(0, Math.min(m.text.length, 12))));
    if (hit) { used.add(app.indexOf(hit)); pairs.push([m, hit]); }
    else pairs.push([m, null]);
  }
  const unmatchedApp = app.filter((_, i) => !used.has(i));
  return { pairs, unmatchedApp };
};

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { navigator.serviceWorker && navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => { /* ignore */ }); } catch { /* ignore */ } });
  await ctx.setExtraHTTPHeaders({ 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' });
  await ctx.route('**/sw.js', r => r.abort());
  const page = await ctx.newPage();
  const mockUrl = pathToFileURL(path.resolve('provisions/design-lab', cfg.mock)).href;
  await page.goto(mockUrl, { waitUntil: 'domcontentloaded' });
  if (cfg.stage) {
    await page.evaluate((st) => { const b = document.querySelector('#stages [data-st="' + st + '"]') || document.querySelector('#dock [data-stage="' + st + '"]'); if (b) b.click(); }, cfg.stage);
    await page.waitForTimeout(250);
    // trip2.html: переход вперёд открывает #ov-confirm («Утвердить меню/состав?»)
    await page.evaluate(() => { const dlg = document.querySelector('#ov-confirm'); if (dlg && dlg.classList.contains('is-open')) { const ok = dlg.querySelector('#cf-ok'); if (ok) ok.click(); } });
    await page.waitForTimeout(350);
    const expected = { sostav: 'СОСТАВ', ready: 'Итог' }[cfg.stage];
    if (expected) {
      const has = await page.evaluate((t) => document.body.textContent.includes(t), expected);
      if (!has) { console.error('stage "' + cfg.stage + '": нет «' + expected + '» после переключения — сравнивать нельзя'); process.exit(3); }
    }
  }
  await page.waitForTimeout(600);
  const mock = await collect(page);

  await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
  if (cfg.auth) {
    const email = process.env.REVIEW_EMAIL || 'review@provision.app';
    const password = process.env.REVIEW_PASSWORD || 'review12345';
    if (cfg.route !== '/login') {
      await page.fill('#login-email', email);
      await page.fill('#login-password', password);
      await page.getByRole('button', { name: 'Войти' }).click();
      await page.waitForURL(/\/trips/, { timeout: 15000 }).catch(() => { /* ignore */ });
      await page.evaluate(async () => { try { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r => r.unregister())); if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } } catch { /* ignore */ } });
      await page.reload({ waitUntil: 'networkidle' });
    }
  }
  let route = cfg.route;
  if (route.includes(':id')) {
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
      const res = await fetch(api + '/trips', { headers: { Authorization: 'Bearer ' + token } });
      const list = res.ok ? await res.json() : [];
      return Array.isArray(list) && list.length ? String(list[0].id) : null;
    }, API);
    if (!tripId) { console.error('Нет похода для ' + slug); process.exit(2); }
    route = route.replace(':id', tripId);
  }
  await page.goto(APP + route + (route.includes('?') ? '&' : '?') + 'v=' + Date.now(), { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  const app = await collect(page);
  if (process.env.DEBUG_PARITY) {
    const dbg = await page.evaluate(() => ({
      href: location.href,
      htmlLen: document.body.innerHTML.length,
      rows: document.querySelectorAll('.ptable-row').length,
      pages: 1,
      buttons: [...document.querySelectorAll('button')].slice(0, 5).map(b => b.textContent.trim().slice(0, 24)),
      pager: !!document.querySelector('[data-testid="products-pager"]'),
    }));
    console.error('[debug] contexts:', browser.contexts().length, 'pages:', browser.contexts().reduce((n, c) => n + c.pages().length, 0));
    console.error('[debug] app:', JSON.stringify(dbg));
  }

  const { pairs, unmatchedApp } = match(mock, app);
  const rows = [];
  for (const [m, a] of pairs) {
    if (!a) { rows.push({ el: key(m), mock: `${m.w}x${m.h} ${m.font}`, app: '—', diff: 'НЕТ В ПРИЛОЖЕНИИ' }); continue; }
    const diffs = [];
    // font-metric: тот же текст/шрифт/размер/вес/трекинг, ширина разошлась ≤2px —
    // это метрика рендера шрифта, а не вёрстка (h1 «Блюда» 131 vs 132.5).
    const sameFont = m.font === a.font && (m.ls || 'normal') === (a.ls || 'normal');
    const wDiff = Math.abs(m.w - a.w);
    // text-block: одинаковый текст и canvas-метрика (±0.5px), а блок шире — ширину тянет
    // соседний текст (head-sub), это данные, а не вёрстка.
    const sameText = m.tw != null && a.tw != null && Math.abs(m.tw - a.tw) <= 0.5;
    if (wDiff > TOL && !(sameFont && wDiff <= 2) && !(sameFont && sameText)) diffs.push(`w ${m.w}→${a.w}`);
    if (Math.abs(m.h - a.h) > TOL) diffs.push(`h ${m.h}→${a.h}`);
    if (px(m.radius) != null && px(a.radius) != null && Math.abs(px(m.radius) - px(a.radius)) > TOL) diffs.push(`r ${m.radius}→${a.radius}`);
    if (paddingDiff(m.padding, a.padding) > TOL) diffs.push(`pad ${m.padding}→${a.padding}`);
    if (fontDiff(m.font, a.font) > TOL) diffs.push(`font ${m.font}→${a.font}`);
    if (!same(m.color, a.color)) diffs.push(`color ${m.color}→${a.color}`);
    // Градиент (background-image) в computed даёт rgba(0,0,0,0) — сравниваем только заливки.
    if (!m.bgImage && !a.bgImage && !same(m.bg, a.bg)) diffs.push(`bg ${m.bg}→${a.bg}`);
    if (!same(m.border, a.border)) diffs.push(`border ${m.border}→${a.border}`);
    if ((m.placeholder || a.placeholder) && m.placeholder !== a.placeholder) diffs.push(`placeholder «${m.placeholder}»→«${a.placeholder}»`);
    if (['input','select','textarea'].includes(m.tag) && (m.type || a.type) && m.type !== a.type) diffs.push(`type ${m.type}→${a.type}`);
    if (diffs.length) rows.push({ el: key(m), mock: `${m.w}x${m.h} ${m.font} pad ${m.padding}`, app: `${a.w}x${a.h} ${a.font} pad ${a.padding}`, diff: diffs.join('; ') });
  }
  for (const a of unmatchedApp) rows.push({ el: key(a), mock: '—', app: `${a.w}x${a.h}`, diff: 'ЛИШНЕЕ В ПРИЛОЖЕНИИ' });

  console.log(`\n=== ${slug} (${view}, ${width}px) ===`);
  console.log(`элементов: макет ${mock.length}, приложение ${app.length}, сопоставлено ${pairs.filter(([, a]) => a).length}`);
  if (rows.length) {
    console.log('элемент | шаблон | приложение | diff');
    for (const r of rows.slice(0, 120)) console.log(`${r.el} | ${r.mock} | ${r.app} | ${r.diff}`);
    if (rows.length > 120) console.log(`… ещё ${rows.length - 120}`);
  }
  console.log(`\nрасхождений: ${rows.length}`);
  await ctx.close();
  process.exit(rows.length ? 1 : 0);
} finally {
  await browser.close();
}
