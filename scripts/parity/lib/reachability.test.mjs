// k4008: критические тесты достижимости экрана и защиты входа от спама/утечки пароля.
// Запуск: node --test scripts/parity/lib/reachability.test.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { expectedPath, isLoginUrl, assessScreenReady, waitForScreenReady } from './reachability.mjs';
import { parseRetryAfter, classifyLoginFailure, login } from './session.mjs';

const fakePage = ({ status = 200, retryAfter = '', body = '' } = {}) => {
  const stats = { clicks: 0, responseWaiters: 0, fillCalls: [], gotoUrls: [], waitForUrlCalls: 0 };
  let currentUrl = 'http://localhost:5173/login';
  const page = {
    async goto(url) { stats.gotoUrls.push(url); currentUrl = 'http://localhost:5173/login'; },
    async waitForTimeout() {},
    url() { return currentUrl; },
    async waitForSelector() { return null; },
    async $(sel) { return sel === '#login-email' ? {} : null; },
    async fill(sel, value) { stats.fillCalls.push([sel, value]); },
    async click() { stats.clicks += 1; },
    async waitForResponse() {
      stats.responseWaiters += 1;
      return { status: () => status, headers: () => ({ 'retry-after': retryAfter }), text: async () => body };
    },
    async waitForURL() { stats.waitForUrlCalls += 1; throw new Error('waitForURL не должен вызываться при 4xx/429'); },
    async evaluate() { return ''; },
  };
  return { page, stats };
};

describe('reachability: целевой экран', () => {
  it('expectedPath убирает query/hash и хвостовой слэш', () => {
    assert.equal(expectedPath('/recipes?view=list'), '/recipes');
    assert.equal(expectedPath('/trips/50?stage=menu#top'), '/trips/50');
    assert.equal(expectedPath('/settings/'), '/settings');
    assert.equal(expectedPath(''), '/');
  });

  it('isLoginUrl различает /login и остальные пути', () => {
    assert.equal(isLoginUrl('http://localhost:5173/login'), true);
    assert.equal(isLoginUrl('http://localhost:5173/login?next=/recipes'), true);
    assert.equal(isLoginUrl('http://localhost:5173/recipes'), false);
    assert.equal(isLoginUrl('http://localhost:5173/auth/loginx'), false);
  });

  it('защищённый экран, открывшийся на /login — не готов (причина «открыт /login»)', () => {
    const res = assessScreenReady({ url: 'http://localhost:5173/login', route: '/recipes', markerFound: true });
    assert.equal(res.ok, false);
    assert.match(res.reason, /открыт \/login/);
  });

  it('форма входа, неверный URL, лоадер и отсутствие маркера — не готов', () => {
    assert.equal(assessScreenReady({ url: 'http://localhost:5173/recipes', route: '/recipes', loginForm: true, markerFound: true }).ok, false);
    assert.equal(assessScreenReady({ url: 'http://localhost:5173/settings', route: '/recipes', markerFound: true }).ok, false);
    assert.match(assessScreenReady({ url: 'http://localhost:5173/settings', route: '/recipes', markerFound: true }).reason, /не совпадает с маршрутом/);
    assert.equal(assessScreenReady({ url: 'http://localhost:5173/recipes', route: '/recipes', markerFound: true, loaderVisible: true }).ok, false);
    assert.equal(assessScreenReady({ url: 'http://localhost:5173/recipes', route: '/recipes', markerFound: false }).ok, false);
  });

  it('целевой экран готов; экран входа /login как цель разрешён', () => {
    assert.deepEqual(assessScreenReady({ url: 'http://localhost:5173/recipes', route: '/recipes', markerFound: true }), { ok: true, reason: '' });
    assert.deepEqual(assessScreenReady({ url: 'http://localhost:5173/login', route: '/login' }), { ok: true, reason: '' });
  });

  it('waitForScreenReady возвращает ошибку вместо метрик, если приложение на /login', async () => {
    const page = {
      async waitForSelector() { return null; },
      url() { return 'http://localhost:5173/login'; },
      async evaluate(fn, arg) {
        if (arg !== undefined) return false; // маркер не найден
        return { loaderVisible: false, loginForm: true, marker: false, url: 'http://localhost:5173/login' };
      },
    };
    const res = await waitForScreenReady(page, { route: '/recipes', waitApp: '[data-testid="recipes-page-head"]', timeout: 10 });
    assert.equal(res.ok, false);
    assert.match(res.reason, /открыт \/login/);
    assert.equal(res.url, 'http://localhost:5173/login');
  });
});

describe('session: логин, 429/Retry-After, один попытка, без утечки пароля', () => {
  it('parseRetryAfter разбирает секунды, HTTP-дату и мусор', () => {
    assert.equal(parseRetryAfter('60'), 60);
    assert.equal(parseRetryAfter('0'), 0);
    assert.equal(parseRetryAfter(''), null);
    assert.equal(parseRetryAfter('not-a-date'), null);
    const future = new Date(Date.now() + 120000).toUTCString();
    const sec = parseRetryAfter(future);
    assert.equal(sec > 0 && sec <= 130, true);
  });

  it('classifyLoginFailure: 429/бан — rateLimited с Retry-After; 401 — неверные данные', () => {
    const limited = classifyLoginFailure(429, 'Too many failed login attempts', 45);
    assert.equal(limited.ok, false);
    assert.equal(limited.rateLimited, true);
    assert.equal(limited.retryAfterSec, 45);
    assert.match(limited.error, /429/);
    assert.match(limited.error, /45/);
    const banned = classifyLoginFailure(401, 'Too many failed login attempts. Try again later.', 600);
    assert.equal(banned.rateLimited, true);
    assert.equal(banned.retryAfterSec, 600);
    const bad = classifyLoginFailure(401, 'Invalid email or password', null);
    assert.equal(bad.ok, false);
    assert.equal(bad.rateLimited, false);
    assert.match(bad.error, /Invalid email or password/);
    assert.match(classifyLoginFailure(500, '', null).error, /500/);
  });

  it('429: ровно одна попытка входа, Retry-After учтён, пароль не попадает в лог', async () => {
    const { page, stats } = fakePage({ status: 429, retryAfter: '60', body: 'Too many failed login attempts' });
    const logs = [];
    const orig = { log: console.log, warn: console.warn, error: console.error };
    console.log = (...a) => logs.push(a.join(' '));
    console.warn = (...a) => logs.push(a.join(' '));
    console.error = (...a) => logs.push(a.join(' '));
    let res;
    try {
      res = await login(page);
      assert.equal(res.ok, false);
      assert.equal(res.rateLimited, true);
      assert.equal(res.retryAfterSec, 60);
      assert.match(res.error, /рейт-лимитер входа/);
      assert.equal(stats.clicks, 1);
      assert.equal(stats.responseWaiters, 1);
      assert.equal(stats.waitForUrlCalls, 0);
      assert.equal(stats.fillCalls.length, 2);
      assert.equal(stats.fillCalls[1][0], '#login-password');
    } finally {
      console.log = orig.log;
      console.warn = orig.warn;
      console.error = orig.error;
    }
    const password = stats.fillCalls[1][1];
    assert.equal(logs.some((l) => l.includes(password)), false);
    assert.equal(JSON.stringify(logs).includes(password), false);
    assert.equal(res.error.includes(password), false);
  });

  it('401: один клик, без ожидания waitForURL, пароль не в тексте ошибки', async () => {
    const { page, stats } = fakePage({ status: 401, body: 'Invalid email or password' });
    const res = await login(page);
    assert.equal(res.ok, false);
    assert.equal(res.rateLimited, false);
    assert.match(res.error, /Invalid email or password/);
    assert.equal(stats.clicks, 1);
    assert.equal(stats.waitForUrlCalls, 0);
    const password = stats.fillCalls.find(([sel]) => sel === '#login-password')[1];
    assert.equal(res.error.includes(password), false);
  });
});
