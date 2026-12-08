import { test, expect } from '@playwright/test';
test.use({ viewport: { width: 1440, height: 950 } });
test('measure web', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('apiMode', 'mock'));
  await page.goto('/login');
  await page.getByPlaceholder('ivan@example.com').fill('admin@provision.app');
  await page.getByPlaceholder('••••••••').fill('password123');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/trips/);
  for (const [path, sel] of [['/trips','.trip-card'], ['/products','[data-testid="product-row"]'], ['/recipes','.recipe-card']]) {
    for (const [w,h] of [[1440,950],[1280,800]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(path); await page.waitForTimeout(700);
      const m = await page.evaluate((s) => { const q=x=>document.querySelector(x); const r=x=>q(x)?.getBoundingClientRect()??null; return { head:r('.page-hero'), h1:r('.page-hero h1'), sub:r('.page-hero__sub'), btn:r('.page-hero .btn'), row:r(s), main:r('.app-main') }; }, sel);
      console.log(path+' '+w+'='+JSON.stringify(m));
    }
  }
});
