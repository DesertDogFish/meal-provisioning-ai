import { test, expect, type Page } from '@playwright/test';

const USER = { email: 'user@provision.app', password: 'password123' };
async function login(page: Page, creds = USER) {
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill(creds.email);
  await page.getByPlaceholder('••••••••').fill(creds.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips(\?|$)/, { timeout: 15_000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
});

test('probe trip1', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) logs.push('HTTP ' + r.status() + ' ' + r.url()); });
  await login(page);
  await page.goto('/trips/trip1?stage=menu');
  await page.waitForTimeout(8000);
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300);
  const cta = page.getByTestId('stage-next-cta');
  const ctaCount = await cta.count();
  const ctaText = ctaCount ? await cta.first().innerText().catch(() => '') : '';
  const testids = await page.evaluate(() => [...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')).slice(0, 40));
  console.log('PROBE ' + JSON.stringify({ url: page.url(), body, ctaCount, ctaText, testids, logs: logs.slice(0, 20) }));
});
