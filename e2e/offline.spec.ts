import { test, expect } from '@playwright/test';

test.describe('Offline mode', () => {
  test('shows offline banner when network is down', async ({ page, context }) => {
    await page.addInitScript(() => {
      localStorage.setItem('accessToken', 'mock-access-token-1');
      localStorage.setItem('user', JSON.stringify({ id: '1', email: 'admin@test.local', role: 'ADMIN' }));
    });
    await page.goto('/trips');
    await context.setOffline(true);
    await expect(page.locator('text=Вы офлайн')).toBeVisible({ timeout: 5000 });
    await context.setOffline(false);
  });
});