/**
 * k1317: сессия браузера для гейта — контекст, вход, поход, стадии макета.
 *
 * Один вход на весь прогон: бэкенд ограничивает попытки логина
 * (`LoginAttemptService` → 429), иначе часть экранов остаётся «без данных».
 * `/api` dev-сервера при отказе прокси уходит напрямую на бэкенд.
 */

import fs from 'node:fs';

export const APP = (process.env.APP_BASE || 'http://localhost:5173').replace(/\/$/, '');
export const API = (process.env.API_BASE || 'http://localhost:8080/api/v1').replace(/\/$/, '');

/**
 * Ретро 10.12.2026: вход в каждом прогоне упирался в троттлинг бэка
 * (`LoginAttemptService` → 429 / mockAuth «Invalid email or password» при сбое
 * авто-пинга). Готовим storageState один раз и переиспользуем: файл
 * `tmp/parity-auth-<email>.json`, TTL — 30 минут, `PARITY_AUTH_TTL_MIN` для настройки,
 * `PARITY_NO_AUTH_CACHE=1` — принудительно логиниться каждый раз.
 */
const AUTH_TTL_MIN = Number(process.env.PARITY_AUTH_TTL_MIN || 30);

export function authStatePath(email = process.env.REVIEW_EMAIL || 'review@provision.app') {
  const safe = email.replace(/[^a-z0-9.@_-]/gi, '_');
  return `tmp/parity-auth-${safe}.json`;
}

/** Свежий (в пределах TTL) storageState или null. */
export function freshAuthState(email) {
  if (process.env.PARITY_NO_AUTH_CACHE === '1') return null;
  const path = authStatePath(email);
  try {
    const st = fs.statSync(path);
    if (Date.now() - st.mtimeMs > AUTH_TTL_MIN * 60 * 1000) return null;
    return path;
  } catch { return null; }
}

/**
 * k1987: экраны входа меряются в АНОНИМНОМ контексте (`anonymous: true` в карте):
 * иначе кэш авторизации подсовывает токен, приложение рисует «Вы вошли как…»,
 * а макет — форму входа. Чистая функция, покрыта session.test.mjs.
 */
export function storageStateOf(anonymous, cached) {
  return anonymous ? undefined : (cached || undefined);
}

export async function openContext(browser, width, rewriteApi, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: 1000 },
    serviceWorkers: 'block',
    storageState: storageStateOf(Boolean(opts.anonymous), freshAuthState()),
  });
  await ctx.addInitScript(() => {
    try { navigator.serviceWorker && navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {}); } catch { return; }
  });
  await ctx.setExtraHTTPHeaders({ 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' });
  await ctx.route('**/sw.js', (r) => r.abort());
  if (rewriteApi) {
    await ctx.route('**/api/v1/**', async (route) => {
      const url = route.request().url().replace(APP + '/api/v1', API);
      try {
        const res = await route.fetch({ url, timeout: 15000 });
        await route.fulfill({ response: res });
      } catch { await route.abort(); }
    });
  }
  return ctx;
}

/** Retry-After в секундах (число или HTTP-дата); null — не разобран. */
export function parseRetryAfter(value) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  if (Number.isFinite(n) && n >= 0) return Math.ceil(n);
  const date = Date.parse(s);
  if (Number.isFinite(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  return null;
}

/** Причина отказа входа без утечки пароля; 429/бан классифицируются отдельно. */
export function classifyLoginFailure(status, bodyText, retryAfterSec) {
  const text = String(bodyText || '').trim();
  const limited = status === 429 || /too many|rate limit|попробуйте позже|заблокир/i.test(text);
  if (limited) {
    const wait = retryAfterSec != null ? ', повторить через ' + retryAfterSec + ' с' : '';
    return { ok: false, error: 'рейт-лимитер входа (429' + wait + '): не повторяем подряд', rateLimited: true, retryAfterSec: retryAfterSec ?? null };
  }
  if (status === 401 || status === 400) {
    return { ok: false, error: text || 'неверные учётные данные (HTTP ' + status + ')', rateLimited: false, retryAfterSec: null };
  }
  if (status >= 500) return { ok: false, error: 'ошибка входа HTTP ' + status, rateLimited: false, retryAfterSec: null };
  return { ok: false, error: text || 'вход не выполнен', rateLimited: false, retryAfterSec: null };
}

export async function login(page) {
  const email = process.env.REVIEW_EMAIL || 'review@provision.app';
  const password = process.env.REVIEW_PASSWORD || 'review12345';
  await page.goto(APP + '/trips', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(1500);
  if (/\/trips/.test(page.url()) && !/\/login/.test(page.url())) return { ok: true, cached: true };
  await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#login-email', { timeout: 15000 }).catch(() => {});
  if (!(await page.$('#login-email'))) return false;
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  // Один логин на прогон: слушаем ответ /auth/login, чтобы не долбить форму при 429/бане.
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/auth/login') && r.request().method() === 'POST', { timeout: 25000 }).catch(() => null),
    page.click('.auth-submit'),
  ]);
  if (response && response.status() === 429) {
    const retry = parseRetryAfter(response.headers()['retry-after']);
    const body = await response.text().catch(() => '');
    return classifyLoginFailure(429, body, retry);
  }
  if (response && response.status() >= 400) {
    const body = await response.text().catch(() => '');
    const retry = parseRetryAfter(response.headers()['retry-after']);
    const uiErr = await page.evaluate(() => document.querySelector('.auth-error')?.textContent || '').catch(() => '');
    const failure = classifyLoginFailure(response.status(), body, retry);
    return { ok: false, error: uiErr || failure.error, rateLimited: failure.rateLimited, retryAfterSec: failure.retryAfterSec };
  }
  const ok = await page.waitForURL(/\/trips/, { timeout: 25000 }).then(() => true).catch(() => false);
  if (!ok) {
    const err = await page.evaluate(() => document.querySelector('.auth-error')?.textContent || '').catch(() => '');
    const failure = classifyLoginFailure(response ? response.status() : 0, err, response ? parseRetryAfter(response.headers()['retry-after']) : null);
    return failure.rateLimited ? failure : { ok: false, error: err || failure.error, rateLimited: false, retryAfterSec: failure.retryAfterSec ?? null };
  }
  await page.evaluate(async () => {
    try {
      const rs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(rs.map((r) => r.unregister()));
      if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); }
    } catch { return; }
  });
  await page.waitForLoadState('networkidle').catch(() => {});
  try { fs.mkdirSync('tmp', { recursive: true }); await page.context().storageState({ path: authStatePath(email) }); } catch { console.warn('не сохранил storageState: следующий прогон залогинится заново'); }
  return { ok: true };
}

/**
 * k1569: id похода из строки-источника — href ссылки, `data-testid` карточки
 * (`trip-card-<id>`), `data-trip-id`, путь (`location.pathname`) или голый id.
 * Чистая функция (без браузера) — покрыта `session.test.mjs`.
 *
 * ПОЧЕМУ не только href: после правок сайдбара/списка карточки похода стали
 * `article.trip-card` с onClick-навигацией, ссылок `a[href*="/trips/"]` на
 * десктопе нет — гейт не находил id и падал с exit 2.
 *
 * @param {unknown} source
 * @returns {string|null}
 */
export function tripIdFrom(source) {
  if (source == null) return null;
  const value = String(source).trim();
  if (!value) return null;
  if (value.startsWith('trip-card-')) {
    const id = value.slice('trip-card-'.length);
    return id ? cleanTripId(id) : null;
  }
  if (value.includes('/trips/')) {
    const m = value.match(/\/trips\/([^/?#]+)/);
    return m ? cleanTripId(m[1]) : null;
  }
  if (/[/?#=&\s]/.test(value)) return null;
  return cleanTripId(value);
}

/** Отбрасывает служебные «иды» (`new`) и мусор; допускает числовые и uuid-подобные. */
function cleanTripId(raw) {
  let id = String(raw);
  try { id = decodeURIComponent(id); } catch { id = String(raw); }
  id = id.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) return null;
  if (/^(new|create|none|null|undefined)$/i.test(id)) return null;
  return id;
}

/** Ссылка на поход в DOM: мобильные карточки и сайдбар. */
const DOM_TRIP_SOURCES = `(() => {
  const link = document.querySelector('a[href*="/trips/"]');
  if (link) return { via: 'href', value: link.getAttribute('href') || link.href };
  const card = document.querySelector('[data-testid^="trip-card-"]') || document.querySelector('.trip-card');
  if (!card) return null;
  const attr = card.getAttribute('data-trip-id') || card.getAttribute('data-id');
  if (attr) return { via: 'card-attr', value: attr };
  return { via: 'card-testid', value: card.getAttribute('data-testid') || '' };
})()`;

/**
 * id первого похода. Источники по порядку (k1569):
 * 1) ссылка `a[href*="/trips/"]`; 2) карточка похода с id в data-атрибуте /
 * `data-testid`; 3) клик по первой карточке и разбор `location.pathname`;
 * 4) API `/trips` с токеном из `localStorage.accessToken`, затем legacy-IndexedDB.
 */
export async function firstTripId(page) {
  const wanted = process.env.PARITY_TRIP_NAME;
  if (wanted) {
    const byName = await page
      .evaluate(async (needle) => {
        const token = localStorage.getItem('accessToken');
        try {
          const res = await fetch('/api/v1/trips', {
            headers: token ? { Authorization: 'Bearer ' + token } : {},
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) return null;
          const list = await res.json();
          const hit = (Array.isArray(list) ? list : []).find((t) => String(t.name || '').startsWith(needle));
          return hit ? String(hit.id) : null;
        } catch {
          return null;
        }
      }, wanted)
      .catch(() => null);
    if (byName) return { id: byName, via: 'name' };
    if (process.env.PARITY_TRIP_STRICT === '1') return { id: null, via: 'name-miss' };
  }
  const pinned = process.env.PARITY_TRIP_ID;
  if (pinned && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pinned)) return { id: pinned, via: 'pinned' };
  const fromDom = await page.evaluate(DOM_TRIP_SOURCES).catch(() => null);
  if (fromDom) {
    const id = tripIdFrom(fromDom.value);
    if (id) return { id, via: 'dom' };
  }

  const clicked = await page.evaluate(() => {
    const card = document.querySelector('[data-testid^="trip-card-"]') || document.querySelector('.trip-card');
    if (!card) return false;
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    return true;
  }).catch(() => false);
  if (clicked) {
    await page.waitForURL(/\/trips\/[^/?#]+/, { timeout: 5000 }).catch(() => {});
    const id = tripIdFrom(await page.evaluate(() => location.pathname).catch(() => ''));
    if (id) return { id, via: 'click' };
  }

  try {
    const id = await page.evaluate(async (api) => {
      let token;
      try { token = localStorage.getItem('accessToken'); } catch { token = null; }
      if (!token) {
        token = await new Promise((res) => {
          try {
            const r = indexedDB.open('ProvisionDB');
            r.onsuccess = () => {
              try {
                const g = r.result.transaction('auth', 'readonly').objectStore('auth').get('tokens');
                g.onsuccess = () => res(g.result ? g.result.accessToken : null);
                g.onerror = () => res(null);
              } catch { res(null); }
            };
            r.onerror = () => res(null);
          } catch { res(null); }
        });
      }
      const headers = token ? { Authorization: 'Bearer ' + token } : {};
      const paths = ['/api/v1/trips', api + '/trips'];
      for (const path of paths) {
        try {
          const res = await fetch(path, { headers, signal: AbortSignal.timeout(5000) });
          if (!res.ok) continue;
          const list = await res.json();
          if (Array.isArray(list) && list.length) return String(list[0].id);
        } catch { continue; }
      }
      return null;
    }, API);
    return id ? { id, via: 'api' } : { id: null, via: 'none' };
  } catch { return { id: null, via: 'none' }; }
}

export async function applyMockStage(page, stage) {
  if (!stage) return { ok: true };
  await page.waitForFunction(() => {
    const l = document.querySelector('.page-loader');
    if (!l) return true;
    const cs = getComputedStyle(l);
    return cs.opacity === '0' || cs.display === 'none' || l.hidden;
  }, { timeout: 8000 }).catch(() => {});
  let stable = 0;
  for (let i = 0; i < 20 && stable < 2; i += 1) {
    const hidden = await page.evaluate((st) => {
      const view = document.querySelector('#v-' + st) || document.querySelector('#st-' + st);
      if (!view) return false;
      if (view.hidden) {
        if (typeof window.setStage === 'function') window.setStage(st);
        const btn = document.querySelector('[data-stage="' + st + '"]') || document.querySelector('[data-st="' + st + '"]');
        if (btn) btn.click();
      }
      const again = document.querySelector('#v-' + st) || document.querySelector('#st-' + st);
      return again.hidden;
    }, stage);
    stable = hidden ? 0 : stable + 1;
    await page.waitForTimeout(200);
  }
  await page.evaluate(() => {
    const dlg = document.querySelector('#ov-confirm');
    if (dlg && dlg.classList.contains('is-open')) { const ok = dlg.querySelector('#cf-ok'); if (ok) ok.click(); }
  });
  await page.waitForTimeout(300);
  const expected = { sostav: 'в закупке', ready: 'Итог', checks: 'Чеки', shop: 'куплено' }[stage];
  const visible = await page.evaluate((st) => {
    const view = document.querySelector('#v-' + st) || document.querySelector('#st-' + st);
    return !(view?.hidden ?? false);
  }, stage);
  if (!visible) return { ok: false, detail: `стадия «${stage}» не удержалась` };
  if (!expected) return { ok: true };
  const has = await page.evaluate((t) => document.body.textContent.includes(t), expected);
  return has ? { ok: true } : { ok: false, detail: `стадия «${stage}» не собралась (нет «${expected}»)` };
}

/**
 * Дождаться, пока страница «устоится»: одинаковый DOM-отпечаток два замера подряд.
 * Иначе CSS-чанк/данные приходят позже замера, и числа скачут между прогонами.
 */
export async function waitForStable(page, timeout = 9000) {
  const started = Date.now();
  let prev = null;
  let same = 0;
  while (Date.now() - started < timeout) {
    const sig = await page.evaluate(() => {
      const body = document.body;
      const nodes = document.querySelectorAll('*').length;
      const text = (body.innerText || '').length;
      return `${location.pathname}|${nodes}|${text}|${document.styleSheets.length}`;
    }).catch(() => null);
    if (sig != null && sig === prev) {
      same += 1;
      if (same >= 2) return true;
    } else {
      same = 0;
    }
    prev = sig;
    await page.waitForTimeout(300);
  }
  return false;
}

/** Общая сессия приложения: создаётся один раз на прогон. */
export function makeSession() {
  return { ctx: null, page: null, promise: null };
}

export async function sessionPage(browser, session, width, rewriteApi) {
  if (!session.ctx) {
    session.ctx = await openContext(browser, width, rewriteApi);
    session.page = await session.ctx.newPage();
  }
  await session.page.setViewportSize({ width, height: 1000 }).catch(() => {});
  if (!session.promise) session.promise = login(session.page);
  const res = await session.promise;
  const ok = res === true || (res && res.ok);
  return ok ? session.page : {
    error: res && res.error,
    rateLimited: Boolean(res && res.rateLimited),
    retryAfterSec: res && res.retryAfterSec != null ? res.retryAfterSec : null,
  };
}
