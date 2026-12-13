/**
 * Общие шаги проб ревью на ВРЕМЕННОМ походе (`scripts/review/`).
 *
 * Зачем: пробы `checks-states`, `checks-interactions` и `itog-money` создают свой
 * поход через API, наполняют его блюдом и удаляют в finally — данные владельца и
 * полигон 37 не трогаются. Здесь один раз написаны API-вызов из страницы (токен из
 * localStorage), создание/удаление похода, добавление блюда, переход по этапам,
 * массовая отметка «куплено» и снимки DOM экранов «Чеки» / «Итог».
 *
 * Поход создаётся с именем `AGENT TEST review …` (как требует AGENTS.md для
 * служебных походов) и удаляется в finally пробы.
 */
import { APP } from '../../parity/lib/session.mjs';
import { REAL_LOGIN } from './harness.mjs';

export const CHECKS = '[data-testid="m-trip-checks"]';
export const SHOP = '[data-testid="m-trip-shop"]';
export const ITOG = '[data-testid="m-trip-itog"]';

/**
 * fetch из страницы приложения (токен уже в localStorage после входа) + ретраи
 * на сетевые сбои и 5xx. Возвращает `{ status, json }`.
 */
export async function api(page, method, path, body, attempts = 4) {
  let last = { status: 0, json: null };
  for (let i = 0; i < attempts; i += 1) {
    last = await page.evaluate(async ({ method, path, body, creds, base }) => {
      const call = async (token) => {
        try {
          const res = await fetch(base + path, {
            method,
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
            body: body == null ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(15000),
          });
          const text = await res.text();
          let json = null;
          try { json = text ? JSON.parse(text) : null; } catch { json = text.slice(0, 200); }
          return { status: res.status, json };
        } catch (e) {
          return { status: 0, json: null, error: String(e) };
        }
      };
      const token = localStorage.getItem('accessToken');
      let loginStatus = null;
      let out = await call(token);
      // k1665: кэш сессии бывает просрочен - при 401 логинимся в странице и повторяем один раз.
      if (out.status === 401) {
        const res = await fetch(base + '/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(creds),
          signal: AbortSignal.timeout(15000),
        }).catch(() => null);
        loginStatus = res ? res.status : 0;
        if (res && res.ok) {
          const data = await res.json();
          if (data.accessToken) {
            localStorage.setItem('accessToken', data.accessToken);
            out = await call(data.accessToken);
          }
        }
      }
      return { ...out, base, loginStatus };
    }, { method, path, body, creds: REAL_LOGIN, base: process.env.API_BASE || '' });
    if (last.status === 401) console.log('API401 ' + method + ' ' + path + ' base=' + (last.base || '') + ' login=' + last.loginStatus);
    if (last.status > 0 && last.status < 500 && last.status !== 401) return last;
    await page.waitForTimeout(500);
  }
  return last;
}

/** Создать служебный поход на послезавтра+45 дней (один день, 2 человека). */
export async function createTempTrip(page, label) {
  const start = new Date(Date.now() + 45 * 86400000);
  const iso = (d) => d.toISOString().slice(0, 10);
  const created = await api(page, 'POST', '/api/v1/trips', {
    name: `AGENT TEST review ${label}`,
    startDate: iso(start),
    endDate: iso(start),
    defaultPeople: 2,
  });
  return { id: created.json?.id ?? null, status: created.status, body: created.json };
}

/**
 * Добавить одно блюдо во временный поход: рецепт ближе к `prefer` ингредиентам
 * (но не больше `max`), чтобы в закупке было несколько позиций для проверок.
 * Возвращает `{ recipeId, recipeName, ingredients, dayId, mealId, mealStatus }`.
 */
export async function addMeal(page, tripId, { prefer = 3, max = 6 } = {}) {
  const list = (await api(page, 'GET', '/api/v1/recipes')).json ?? [];
  const pool = Array.isArray(list) ? list : (list.content ?? []);
  let best = null;
  for (const r of pool.slice(0, 60)) {
    const full = (await api(page, 'GET', `/api/v1/recipes/${r.id}`)).json;
    const n = (full?.ingredients ?? []).length;
    if (n < 1) continue;
    const score = n >= prefer && n <= max ? 0 : Math.min(Math.abs(n - prefer), 100);
    if (!best || score < best.score || (score === best.score && n < best.n)) {
      best = { score, n, id: r.id, name: full?.name ?? r.name };
    }
  }
  const trip = (await api(page, 'GET', `/api/v1/trips/${tripId}`)).json;
  const day = (trip?.days ?? [])[0];
  const meal = day
    ? await api(page, 'POST', `/api/v1/trips/${tripId}/days/${day.id}/meals`, { mealType: 'LUNCH', recipeId: best?.id })
    : { status: 0, json: null };
  return {
    recipeId: best?.id ?? null,
    recipeName: best?.name ?? null,
    ingredients: best?.n ?? 0,
    dayId: day?.id ?? null,
    mealId: meal.json?.id ?? null,
    mealStatus: meal.status,
  };
}

/** Удалить временный поход и подтвердить, что его больше нет (GET → 404). */
export async function deleteTempTrip(page, tripId) {
  if (!tripId) return { del: null, gone: null };
  const del = await api(page, 'DELETE', `/api/v1/trips/${tripId}`);
  const gone = await api(page, 'GET', `/api/v1/trips/${tripId}`);
  return { del: del.status, gone: gone.status };
}

/** Открыть этап похода и дождаться корневого элемента экрана. */
export async function openStage(page, tripId, stage, rootSelector, timeout = 20000) {
  // k1665: APP_URL важнее APP из session.mjs (там дефолт :5173) - иначе проба открывает прод-сервер
  // и получает 426 от мёртвого прокси.
  const base = process.env.APP_URL || APP;
  await page.goto(`${base}/trips/${tripId}?stage=${stage}&v=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(rootSelector, { timeout });
  await page.waitForTimeout(600);
}

/** Нажать «Отметить всё купленным» и подтвердить модалку (если всё уже куплено — no-op). */
export async function markAllBought(page) {
  const btn = page.locator(`${SHOP} button`, { hasText: 'Отметить всё купленным' });
  // k1665: ③ после перехода ещё грузится - ждём кнопку, а не молча выходим (журнал синка был пуст).
  await btn.first().waitFor({ timeout: 15000 }).catch(() => {});
  if (!(await btn.count())) return false;
  await btn.first().click();
  const confirm = page.locator('.mark-all-modal .btn-primary');
  await confirm.first().waitFor({ timeout: 5000 });
  await confirm.first().click();
  await page.waitForTimeout(1800);
  return true;
}

/** Снимок мобильного экрана «Чеки»: строки, замок, подсказка, итог, блок общей суммы. */
export async function snapChecks(page) {
  return page.evaluate((root) => {
    const sp = (v) => String(v ?? '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    const q = (s) => document.querySelector(root + ' ' + s);
    const rows = [...document.querySelectorAll(root + ' .row-item')].map((r) => {
      const i = r.querySelector('.inp.money');
      return {
        id: i?.getAttribute('data-money') ?? null,
        name: r.querySelector('.row-name')?.textContent?.trim() ?? null,
        value: i?.value ?? null,
        disabled: i?.disabled ?? null,
        readOnly: i?.readOnly ?? null,
        opacity: i ? getComputedStyle(i).opacity : null,
      };
    });
    const lock = q('.note-box');
    const sb = q('.searchbar');
    return {
      rows,
      count: rows.length,
      lockVisible: !!lock,
      lockBold: sp(q('.note-box b')?.textContent),
      lockText: sp(q('.note-box > span > span')?.textContent),
      hint: sp(q('#checks-left')?.textContent),
      total: sp(q('[data-testid="checks-total"]')?.textContent),
      totalEntry: !!q('.total-entry'),
      grand: q('.total-entry .inp')?.value ?? null,
      grandDisabled: q('.total-entry .inp')?.disabled ?? null,
      searchPlaceholder: q('.search-wrap .inp')?.getAttribute('placeholder') ?? null,
      empty: sp(q('.empty')?.textContent),
      searchTop: sb ? Math.round(sb.getBoundingClientRect().top) : null,
    };
  }, CHECKS);
}

/** Снимок мобильного «Итога»: сводка `.ready-kv`, активный таб, строки блока. */
export async function snapItog(page) {
  return page.evaluate((root) => {
    const sp = (v) => String(v ?? '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    const el = document.querySelector(root);
    if (!el) return null;
    return {
      kv: [...el.querySelectorAll('.ready-kv')].map((row) => ({
        label: sp(row.querySelector('span')?.textContent),
        value: sp(row.querySelector('b')?.textContent),
      })),
      tab: el.querySelector('#rtabs button[aria-selected="true"]')?.getAttribute('data-r2') ?? null,
      blockHead: sp(el.querySelector('.ready-block .ready-h')?.textContent),
      rows: [...el.querySelectorAll('.ready-row')].map((r) => sp(r.textContent)),
      share: !!el.querySelector('#btn-share'),
    };
  }, ITOG);
}
