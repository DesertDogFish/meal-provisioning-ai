/**
 * Замер экрана «Разобрать» (/resolution) на 390×844 и 1440×900.
 *
 * Почему отдельный скрипт, а не Playwright-спека: playwright.config.ts поднимает
 * СВОЙ dev-сервер на 5173, а там уже висит чужой процесс со старым снапшотом
 * модулей. Замеру нужен именно тот сервер, что отдаёт текущий код, поэтому
 * запускаем chromium.launch() напрямую (тот же приём, что в mobile-замерах
 * проекта — см. комментарий в playwright.config.ts).
 *
 * Запуск: node scripts/measure-resolution.mjs http://localhost:5199
 *
 * Критерии приёмки:
 *  1. нет горизонтального скролла (и ни один элемент экрана не вылезает за край);
 *  2. все кнопки экрана ≥44×44;
 *  3. тексты не обрезаны посреди слова (нет ellipsis/nowrap-переполнения);
 *  4. на 390 px карточки в одну колонку.
 */
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:5199';
const ADMIN = { email: 'admin@provision.app', password: 'password123' };
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '1440x900', width: 1440, height: 900 },
];

const browser = await chromium.launch({
  args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-setuid-sandbox'],
});
const report = [];
let failed = false;

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(`${BASE}/login`);
  await page.getByPlaceholder('ivan@example.com').fill(ADMIN.email);
  await page.getByPlaceholder('••••••••').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.waitForURL(/\/trips(\?|$)/, { timeout: 30_000 });

  await page.goto(`${BASE}/resolution`);
  await page.waitForSelector('[data-testid="resolution-page"]', { timeout: 30_000 });
  await page.waitForSelector('[data-testid="resolution-list"], [data-testid="resolution-empty"]', { timeout: 30_000 });
  // даём шрифтам/лейауту устояться
  await page.waitForTimeout(600);

  const m = await page.evaluate(() => {
    const html = document.documentElement;
    const root = document.querySelector('[data-testid="resolution-page"]');

    // 1. горизонтальный скролл + вылезающие элементы
    const overflowing = [];
    root.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > html.clientWidth + 1) {
        overflowing.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(/\s+/)[0]} right=${Math.round(r.right)}`);
      }
    });
    // элементы, чей контент шире бокса (длинная строка без переноса)
    const contentOverflow = [];
    root.querySelectorAll('*').forEach((el) => {
      const st = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && st.overflowX !== 'auto' && st.overflowX !== 'scroll') {
        contentOverflow.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(/\s+/)[0]} ${el.scrollWidth}>${el.clientWidth}`);
      }
    });

    // 2. кнопки экрана
    const buttons = [];
    root.querySelectorAll('button, [role="tab"]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || st.display === 'none') return;
      buttons.push({
        label: (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 32) || el.getAttribute('aria-label') || '?',
        w: Math.round(r.width),
        h: Math.round(r.height),
      });
    });

    // 3. обрезка текста
    const clipped = [];
    root.querySelectorAll('[data-testid="resolution-name"], .resolution-card__stats, .resolution-tab__label, .resolution-badge, .resolution-chip, .resolution-card__hint').forEach((el) => {
      const st = getComputedStyle(el);
      if (st.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
        clipped.push(`ellipsis: ${(el.textContent ?? '').slice(0, 28)}`);
      }
      if (st.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth + 1) {
        clipped.push(`nowrap: ${(el.textContent ?? '').slice(0, 28)}`);
      }
    });

    // 4. колонки карточек
    const cards = [...root.querySelectorAll('.resolution-card')];
    const columns = cards.length < 2 ? 1 : new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size;

    return {
      scrollWidth: html.scrollWidth,
      clientWidth: html.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      overflowing: [...new Set(overflowing)].slice(0, 6),
      contentOverflow: [...new Set(contentOverflow)].slice(0, 6),
      buttons,
      clipped,
      columns,
      cards: cards.length,
      title: root.querySelector('[data-testid="resolution-name"]')?.textContent ?? '',
    };
  });

  const tooSmall = m.buttons.filter((b) => b.w < 44 || b.h < 44);
  const minBtn = m.buttons.slice().sort((a, b) => Math.min(a.w, a.h) - Math.min(b.w, b.h))[0];
  const ok =
    m.scrollWidth <= m.clientWidth + 1 &&
    m.overflowing.length === 0 &&
    m.contentOverflow.length === 0 &&
    tooSmall.length === 0 &&
    m.clipped.length === 0 &&
    (vp.width > 480 || m.columns === 1) &&
    errors.length === 0;
  if (!ok) failed = true;

  report.push({
    viewport: vp.name,
    ok,
    scrollWidth: m.scrollWidth,
    clientWidth: m.clientWidth,
    bodyScrollWidth: m.bodyScrollWidth,
    overflowing: m.overflowing,
    contentOverflow: m.contentOverflow,
    cardColumns: m.columns,
    cards: m.cards,
    buttons: m.buttons.length,
    smallestButton: minBtn,
    tooSmall,
    clipped: m.clipped,
    pageErrors: errors,
  });
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
process.exit(failed ? 1 : 0);
