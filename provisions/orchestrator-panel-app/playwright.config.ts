import { defineConfig, devices } from '@playwright/test';

/** Порт превью фиксирован, чтобы webServer и baseURL не разъезжались; можно переопределить из env. */
const PORT = Number(process.env.PANEL_E2E_PORT ?? 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  /* Smoke идёт последовательно: один сервер превью и общий порядок проверок. */
  fullyParallel: false,
  workers: 1,
  /* Флейк не перезапускается «просто так»: причина и число повторов пишутся в e2e/flakes.json. */
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  /* Отчёты и трейсы - в node_modules (он в .gitignore), дерево остаётся чистым. */
  outputDir: 'node_modules/.cache/panel-e2e',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
