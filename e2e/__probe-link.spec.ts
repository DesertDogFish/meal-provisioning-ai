import { test, expect } from '@playwright/test';
import { loginViaUi } from './helpers/auth';
test('catalog масло', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginViaUi(page, 'admin@provision.app', 'password123');
  await page.goto('/resolution');
  await expect(page.getByTestId('resolution-list')).toBeVisible({ timeout: 20000 });
  const d = await page.evaluate(async () => {
    const token = localStorage.getItem('accessToken');
    const res = await fetch('/api/v1/ingredients?size=2000', { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    if (!res.ok) return { status: res.status };
    const j = await res.json();
    const arr = j.content || j;
    const names = arr.map((x: any) => String(x.name || ''));
    return { total: arr.length, maslo: names.filter(n => n.toLowerCase().includes('масло')) };
  });
  console.warn('CATALOG ' + JSON.stringify(d));
  expect(true).toBe(true);
});