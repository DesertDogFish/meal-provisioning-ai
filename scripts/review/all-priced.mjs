/**
 * Проверка состояния «Все стоимости введены» и автоскрытия блока общей суммы чека
 * на ВРЕМЕННОМ походе: он создаётся и удаляется здесь же, данные владельца не трогаются.
 *
 * node scripts/review/all-priced.mjs [--width 390|1440]
 *
 * Что проверяет:
 *  1) после отметки «всё куплено» в магазине все позиции помечены;
 *  2) когда введены все суммы чеков, подсказка становится «Все стоимости введены»,
 *     а блок «Сумма чека целиком» скрывается автоматически;
 *  3) итог по чекам = число позиций × введённую сумму;
 *  4) временный поход удалён в конце (finally).
 *
 * Проба сама создаёт свой поход: полигон и походы владельца не задействованы.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';

// Вход переиспользует прогретый storageState гейта (tmp/parity-auth-<email>.json, TTL 30 мин):
// сабагенты не должны тыкаться в логин и попадать на троттлинг. Нет файла/протух → UI-логин.
const AUTH_FILE = process.env.PARITY_AUTH_FILE || 'tmp/parity-auth-review@provision.app.json';
const authState = (() => {
  try {
    const st = fs.statSync(AUTH_FILE);
    if (Date.now() - st.mtimeMs > 30 * 60 * 1000) return undefined;
    return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
  } catch {
    return undefined;
  }
})();

const argv = process.argv.slice(2);
const arg = (name, def) => { const k = argv.indexOf('--' + name); return k >= 0 && argv[k + 1] ? argv[k + 1] : def; };
const APP = process.env.APP_URL || 'http://localhost:5173';
const WIDTH = Number(arg('width', '390'));
if (WIDTH > 500) {
  console.error('проба проверяет мобильный экран (data-testid m-trip-shop/m-trip-checks) — только мобильная ширина, например --width 390');
  process.exit(2);
}
const ROOT = '[data-testid="m-trip-checks"]';
const SHOP = '[data-testid="m-trip-shop"]';
const out = [];
const assert = (name, cond, detail) => { out.push({ name, ok: !!cond, detail }); };
const sp = (s) => String(s).replace(/\u00A0/g, ' ');
const rub = (n) => Math.round(n).toLocaleString('ru-RU').replace(/\u00A0/g, ' ') + ' ₽';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 500 ? 900 : 844 }, storageState: authState });
const page = await ctx.newPage();
const API_BASE = process.env.API_URL || 'http://localhost:8080';
await page.addInitScript((base) => {
  window.__API_BASE__ = base;
}, API_BASE);
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
page.on('requestfailed', (r) => errs.push('reqfail: ' + r.url().replace(APP, '') + ' ' + (r.failure()?.errorText ?? '')));

const login = async () => {
  await page.goto(APP + '/trips', { waitUntil: 'domcontentloaded' });
  // k1665: storageState привязан к origin :5173 - на :5174 токена нет, а редирект на /login
  // приходит ПОСЛЕ domcontentloaded. Ждём и сверяемся с формой входа, а не только с URL.
  await page.waitForTimeout(1500);
  if (/\/trips/.test(page.url()) && !/\/login/.test(page.url()) && !(await page.$('#login-email'))) return true;
  for (let i = 0; i < 4; i += 1) {
    await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
    await page.fill('#login-email', 'review@provision.app');
    await page.fill('#login-password', 'review12345');
    await page.click('.auth-submit');
    if (await page.waitForURL(/\/trips/, { timeout: 20000 }).then(() => true).catch(() => false)) return true;
    await page.waitForTimeout(3000);
  }
  return false;
};
let token = (authState?.origins ?? [])
  .flatMap((o) => o.localStorage ?? [])
  .find((e) => e.name === 'accessToken')?.value;
const api = async (method, path, body) => {
  // API напрямую в бэкенд из Node: в браузере CSP не пускает, dev-прокси /api не отвечает
  const base = process.env.API_URL || 'http://localhost:8080';
  try {
    const r = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body == null ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
    return { status: r.status, json };
  } catch (e) {
    return { status: 0, json: null, error: String(e) };
  }
};

if (!(await login())) { console.log('FAIL login'); await browser.close(); process.exit(1); }
// k1665: после UI-логина токен живёт в localStorage страницы - кэш storageState мог быть пуст/протух,
// и api() уходил без Authorization (POST /trips → 401).
token = (await page.evaluate(() => localStorage.getItem('accessToken'))) || token;
// k1665: и самый надёжный источник - прямой логин из Node в бэкенд (кэш/страница могут отдать протухший).
const freshLogin = await fetch((process.env.API_URL || 'http://localhost:8080') + '/api/v1/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'review@provision.app', password: 'review12345' }),
}).then((r) => (r.ok ? r.json() : null)).catch(() => null);
token = freshLogin?.accessToken ?? token;

// ---------- временный поход ----------
const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const start = new Date(today.getTime() + 45 * 86400000);
const created = await api('POST', '/api/v1/trips', {
  name: 'TMP checks all-priced', startDate: iso(start), endDate: iso(start), defaultPeople: 2,
});
const tripId = created.json?.id;
assert('временный поход создан', created.status === 201 || created.status === 200, `POST /trips → ${created.status}, id=${tripId}`);
if (!tripId) { console.log(out.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.name} :: ${r.detail}`).join('\n')); await browser.close(); process.exit(1); }

try {
  // рецепт с минимумом ингредиентов
  const recipes = (await api('GET', '/api/v1/recipes')).json ?? [];
  const pool = Array.isArray(recipes) ? recipes : (recipes.content ?? []);
  let best = null;
  for (const r of pool.slice(0, 40)) {
    const full = (await api('GET', `/api/v1/recipes/${r.id}`)).json;
    const n = (full?.ingredients ?? []).length;
    if (n > 0 && (!best || n < best.n)) best = { id: r.id, n, name: full?.name ?? r.name };
    if (n <= 2) break;
  }
  assert('найден рецепт с 1–2 ингредиентами', !!best, best ? `${best.name}: ${best.n} ингр.` : 'не найден');

  const trip = (await api('GET', `/api/v1/trips/${tripId}`)).json;
  const day = (trip?.days ?? [])[0];
  assert('у временного похода есть день', !!day, `days=${(trip?.days ?? []).length}`);

  const meal = await api('POST', `/api/v1/trips/${tripId}/days/${day?.id}/meals`, { mealType: 'LUNCH', recipeId: best.id });
  assert('блюдо добавлено (появились позиции закупки)', [200, 201].includes(meal.status), `POST meals → ${meal.status}`);

  // магазин: отметить всё купленным (UI)
  await page.goto(APP + `/trips/${tripId}?stage=store&v=` + Date.now(), { waitUntil: 'networkidle' });
  try { await page.waitForSelector(SHOP + ' .row-item', { timeout: 15000 }); }
  catch (e) {
    // k1665: дамп момента таймаута - URL, DOM экрана и ошибки сети/консоли.
    const dump = await page.evaluate((s) => ({
      url: location.href,
      hasRoot: !!document.querySelector(s),
      text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 420),
      html: (document.querySelector(s)?.outerHTML ?? document.body.innerHTML).slice(0, 420),
    }), SHOP).catch((err) => ({ err: String(err) }));
    console.log('DUMP ' + JSON.stringify({ ...dump, errs: errs.slice(0, 8) }));
    throw e;
  }
  await page.waitForTimeout(600);
  const shopRows = await page.evaluate((s) => document.querySelectorAll(s + ' .row-item').length, SHOP);
  const allBtn = page.getByRole('button', { name: 'Отметить всё купленным' });
  if (await allBtn.count()) {
    await allBtn.click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Отметить всё', exact: true }).click();
    await page.waitForTimeout(800);
  }
  const bought = await page.evaluate((s) => document.querySelectorAll(s + ' .row-item.bought').length, SHOP);
  assert(`магазин временного похода: куплено ${bought} из ${shopRows}`, bought === shopRows && shopRows > 0, JSON.stringify({ bought, shopRows }));

  // чеки: ввести цену всем позициям → «Все стоимости введены» + скрытие блока общей суммы
  await page.goto(APP + `/trips/${tripId}?stage=checks&v=` + Date.now(), { waitUntil: 'networkidle' });
  await page.waitForSelector(ROOT + ' .row-item');
  await page.waitForTimeout(800);
  const before = await page.evaluate((root) => ({
    rows: document.querySelectorAll(root + ' .row-item').length,
    totalEntry: !!document.querySelector(root + ' .total-entry'),
    hint: document.querySelector(root + ' #checks-left')?.textContent,
  }), ROOT);
  assert(`чеки: ${before.rows} позиций, блок общей суммы виден до ввода`, before.totalEntry === true,
    JSON.stringify(before));

  const inputs = page.locator(`${ROOT} .inp.money`);
  const n = await inputs.count();
  for (let i = 0; i < n; i += 1) {
    await inputs.nth(i).fill('100');
    await inputs.nth(i).press('Enter');
    await page.waitForTimeout(350);
  }
  await page.waitForTimeout(800);
  const after = await page.evaluate((root) => ({
    values: [...document.querySelectorAll(root + ' .inp.money')].map((i) => i.value),
    total: document.querySelector(root + ' .sum > span:last-child')?.textContent,
    totalEntry: !!document.querySelector(root + ' .total-entry'),
    hint: document.querySelector(root + ' #checks-left')?.textContent,
  }), ROOT);
  assert(`после ввода ${n} сумм: подсказка «Все стоимости введены»`,
    after.hint === 'Все стоимости введены', String(after.hint));
  assert('после ввода всех сумм: блок «Сумма чека целиком» СКРЫТ автоматически',
    after.totalEntry === false, `totalEntry=${after.totalEntry}`);
  assert(`итог = ${n} × 100 ₽`, sp(after.total) === rub(n * 100), `${sp(after.total)} (ожидали ${rub(n * 100)})`);
  assert('все поля заполнены', after.values.every((v) => v === '100'), after.values.join(', '));
  await page.screenshot({ path: `tmp/review-all-priced-${WIDTH}.png` });
} finally {
  const del = await api('DELETE', `/api/v1/trips/${tripId}`);
  assert('временный поход удалён', [204, 200, 404].includes(del.status), `DELETE /trips/${tripId} → ${del.status}`);
}

const failed = out.filter((r) => !r.ok);
console.log(out.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.ok ? '' : ' :: ' + r.detail}`).join('\n'));
console.log(`\nитого: ${out.length - failed.length}/${out.length} PASS, FAIL=${failed.length}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
