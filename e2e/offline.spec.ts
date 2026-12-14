import { test, expect } from '@playwright/test';

test.describe('Offline mode', () => {
  test('shows offline banner when network is down', async ({ page, context }) => {
    await page.addInitScript(() => {
      localStorage.setItem('accessToken', 'mock-access-token-1');
      localStorage.setItem('user', JSON.stringify({ id: '1', email: 'admin@test.local', role: 'ADMIN' }));
    });
    await page.goto('/trips');
    await context.setOffline(true);
    // k1553: баннер переименован в сетевую плашку NetworkStatus (data-state="offline").
    const pill = page.getByTestId('network-status');
    await expect(pill).toBeVisible({ timeout: 5000 });
    await expect(pill).toHaveAttribute('data-state', 'offline');
    await expect(pill).toContainText('Нет связи');
    await context.setOffline(false);
  });
});