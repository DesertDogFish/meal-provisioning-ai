import type { Page, Route } from '@playwright/test';

/**
 * k3460: общие помощники стендовых спеков перепроверки навигации/состояний.
 * API проксируется из Node (dev-прокси Vite целится в отсутствующий nginx :3000).
 */
export const BACKEND = process.env.E2E_BACKEND_URL || 'http://localhost:8080';
export const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';

export async function forward(route: Route): Promise<void> {
  const req = route.request();
  const u = new URL(req.url());
  const headers: Record<string, string> = {};
  for (const k of ['authorization', 'content-type', 'accept', 'idempotency-key']) {
    const v = req.headers()[k];
    if (v) headers[k] = v;
  }
  const body = req.postData();
  const res = await fetch(BACKEND + u.pathname + u.search, {
    method: req.method(), headers, body: body === null ? undefined : body, redirect: 'manual',
  });
  const buf = Buffer.from(await res.arrayBuffer());
  const out: Record<string, string> = {};
  const ct = res.headers.get('content-type');
  if (ct) out['content-type'] = ct;
  await route.fulfill({ status: res.status, headers: out, body: buf });
}

export async function wireStand(page: Page): Promise<void> {
  const ctx = page.context();
  await ctx.route('**/api/v1/**', forward);
  await ctx.addInitScript(() => localStorage.setItem('apiMode', 'real'));
}

/** Жив ли общий стенд :8080: без него стендовые спеки штатно скипаются (k4071, k4460). */
export async function probeStand(): Promise<boolean> {
  try {
    const res = await fetch(BACKEND + '/api/v1/meta', { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function login(page: Page, email = 'review@provision.app', password = 'review12345'): Promise<void> {
  await page.goto(BASE + '/login');
  await page.getByPlaceholder('ivan@example.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expectUrl(page);
}

async function expectUrl(page: Page): Promise<void> {
  await page.waitForURL(/\/trips(\?|$)/, { timeout: 30_000 });
}

export function log(where: string, data: Record<string, unknown>): void {
  process.stdout.write('[CHECK] ' + where + ' ' + JSON.stringify(data) + '\n');
}

/** Внутренняя навигация на неизвестный маршрут (не холодный старт): 404-экран. */
export async function navigateInSession(page: Page, url = '/trips/osen-2026/plan?tab=wrong'): Promise<void> {
  await page.evaluate((to) => {
    const state = { usr: null, key: 'recheck-404', idx: 1 };
    window.history.pushState(state, '', to);
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  }, url);
  await page.getByTestId('not-found-page').waitFor({ state: 'visible', timeout: 15_000 });
}

export async function apiJson(token: string, url: string): Promise<unknown> {
  const res = await fetch(BACKEND + url, { headers: { authorization: 'Bearer ' + token } });
  return res.json();
}

export async function reviewToken(): Promise<string> {
  const res = await fetch(BACKEND + '/api/v1/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'review@provision.app', password: 'review12345' }),
  });
  const j = await res.json() as { accessToken: string };
  return j.accessToken;
}
