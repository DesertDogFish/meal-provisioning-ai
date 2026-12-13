/**
 * Проба ревью: «Вход» в АНОНИМНОМ контексте (`scripts/review/`).
 *
 * Что проверяет (веб 1440 и моб. 390):
 *   1. без авторизации страница /login показывает ФОРМУ входа, а не «Вы вошли как…»:
 *      из ролей карты паритета (`selector-map.json`) находятся все, кроме `hint`
 *      (его в приложении нет намеренно — k1987; это и есть остаток «красного по 6 ролям»);
 *   2. форма реальна: #login-email, #login-password, .auth-submit видимы;
 *   3. анонимный заход на /trips уводит на /login (а не показывает данные);
 *   4. контраст (если есть кэш авторизации): в залогиненном контексте /login показывает
 *      «Вы вошли как…» — проба отличает состояние от формы, а не всегда зелёная.
 *
 * Смысл: гейт паритета мерил вход в залогиненном контексте, и 6 ролей были красными
 * из-за «Вы вошли как…». Здесь то же состояние проверяется без авторизации.
 *
 * Параметры:
 *   (общих нет: ширина задана картой экрана)
 *
 * Пример: node scripts/review/login-anonymous.mjs
 * Exit: 0 — все пункты PASS, 1 — были FAIL.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';

import { APP, freshAuthState, openContext } from '../parity/lib/session.mjs';
import { check, closeApp, finish, openApp } from './lib/harness.mjs';

const MAP_FILE = 'scripts/parity/selector-map.json';
const map = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
const rolesFor = (screen) => (map.map || []).filter((r) => r.screen === screen);
const GREETING = '[data-testid="login-greeting"]';

/** Найти роли карты на странице входа в текущем контексте. */
async function measure(page, screen) {
  const roles = rolesFor(screen);
  const found = [];
  const missing = [];
  for (const r of roles) {
    const ok = await page.locator(r.app).first().isVisible().catch(() => false);
    (ok ? found : missing).push(r.role);
  }
  return { total: roles.length, found, missing };
}

async function main() {
  const browser = await chromium.launch();
  try {
    for (const [screen, width] of [['login', 1440], ['m-login', 390]]) {
      const ctx = await openContext(browser, width, false, { anonymous: true });
      try {
        const page = await ctx.newPage();
        page.setDefaultTimeout(20000);
        await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
        const formReady = await page.waitForSelector('#login-email', { timeout: 20000 }).then(() => true).catch(() => false);
        console.log(`${screen}: анонимный контекст, ширина ${width}px`);
        check(`${screen}: форма входа видна`, formReady
          && (await page.locator('#login-password').isVisible().catch(() => false))
          && (await page.locator('.auth-submit').isVisible().catch(() => false)),
          `#login-email: ${formReady}`);

        const greeting = await page.locator(GREETING).count().catch(() => 0);
        const bodyText = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
        check(`${screen}: нет состояния «Вы вошли как…»`, greeting === 0 && !bodyText.includes('Вы вошли как'),
          greeting ? `${GREETING} есть` : 'приветствия нет');

        const m = await measure(page, screen);
        check(`${screen}: роли карты без авторизации (${m.found.length}/${m.total})`,
          m.total > 0 && m.missing.length === 1 && m.missing[0] === 'hint',
          `не найдены: [${m.missing.join(', ') || '—'}]`);
      } finally {
        await ctx.close();
      }
    }

    // анонимный /trips → /login
    const ctx = await openContext(browser, 390, false, { anonymous: true });
    try {
      const page = await ctx.newPage();
      await page.goto(APP + '/trips', { waitUntil: 'domcontentloaded' });
      const redirected = await page.waitForURL(/\/login/, { timeout: 20000 }).then(() => true).catch(() => false);
      check('анонимный /trips уводит на /login', redirected
        && (await page.locator('#login-email').isVisible().catch(() => false)), page.url());
    } finally {
      await ctx.close();
    }

    // контраст: залогиненный контекст показывает приветствие (иначе проба была бы «зелёной всегда»)
    const cached = freshAuthState();
    if (cached) {
      const ctxAuth = await openContext(browser, 1440, false);
      try {
        const page = await ctxAuth.newPage();
        await page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
        const shown = await page.waitForSelector(GREETING, { timeout: 15000 }).then(() => true).catch(() => false);
        check('контраст: с авторизацией /login показывает «Вы вошли как…»', shown, shown ? '' : 'приветствия нет');
      } finally {
        await ctxAuth.close();
      }
    } else {
      // кэша нет (TTL/чистый worktree) — логинимся одноразово, чтобы контраст всё равно был проверен
      const app = await openApp({ width: 1440, mode: 'real' });
      try {
        await app.page.goto(APP + '/login', { waitUntil: 'domcontentloaded' });
        const shown = await app.page.waitForSelector(GREETING, { timeout: 15000 }).then(() => true).catch(() => false);
        check('контраст: с авторизацией /login показывает «Вы вошли как…»', shown, shown ? '' : 'приветствия нет');
      } finally {
        await closeApp(app);
      }
    }
  } finally {
    await browser.close();
  }
}

try {
  await main();
} catch (e) {
  check('проба выполнилась', false, e?.message || String(e));
}
process.exit(finish());
