import { defineConfig, devices } from '@playwright/test';

/**
 * P2 (PLAN.md): Playwright e2e — 6–10 сценариев основного user-флоу.
 * Локальный гейт: `npx playwright test` (запускает dev-сервер сам, webServer).
 */

/* Фолбэки окружения (AGENTS.md §10 — причины пишем комментарием):
   - `--disable-dev-shm-usage`: в контейнерах (песочница агента, docker-CI)
     /dev/shm часто 64 МБ, и Chromium падает с «Target crashed» на рендере;
   - `--no-sandbox`/`--disable-setuid-sandbox` + `chromiumSandbox: false`:
     в контейнере без user-namespace sandbox не поднимается.
   Только для Chromium-проектов: WebKit получает launchOptions.args сырыми
   аргументами командной строки (playwright-core webkit defaultArgs), а это
   флаги Chromium. mobile-390 (iPhone 12) - WebKit.
   ВАЖНО: в песочнице агента (2 vCPU / 1 ГБ RAM, /dev/shm 64 МБ) test-runner
   Playwright всё равно падает с «Target crashed» (V8 CodeRange OOM в
   gpu-process) — на обоих проектах и на чистом HEAD, т.е. это ограничение
   среды, а не дефект спеков. Библиотечный `chromium.launch()` в той же
   среде работает — им и проверяли мобильную вёрстку (см. план, «Результаты»). */
const chromiumLaunchOptions = {
  chromiumSandbox: false,
  args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-setuid-sandbox'],
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // mock-сервер делит localStorage per-context, но последовательность стабильнее
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  // list — для локального запуска; html — артефакт в CI (e2e-nightly.yml)
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: process.env.CI ? 'on' : 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: chromiumLaunchOptions }, testIgnore: /mobile\.spec\.ts/ },
    /* Подзадача 10 (plans/done/2026-10-29-ui-nowrap-and-mobile.md): мобильные viewport.
       `mobile-390` — iPhone 12 (390×844, hasTouch/isMobile), `mobile-360` — узкий
       Android (360×640): на этой ширине ловятся горизонтальный скролл и разрывы
       смысловых связок. Оба прогоняют только e2e/mobile.spec.ts. */
    // trace off: копирование trace-артефактов в WebKit на Windows даёт ENOENT и красит тест,
    // даже когда он прошёл (k1728: подтверждено прогонами с --trace=off).
    { name: 'mobile-390', use: { ...devices['iPhone 12'], trace: 'off' }, testMatch: /mobile\.spec\.ts/ },
    {
      name: 'mobile-360',
      use: { ...devices['Pixel 5'], viewport: { width: 360, height: 640 }, trace: 'off', launchOptions: chromiumLaunchOptions },
      testMatch: /mobile\.spec\.ts/,
    },
  ],
  webServer: {
    command: 'npm run dev', // порт берётся из vite.config.js (5173, strictPort)
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
    // k2116: e2e-проект включает offline-репозитории (тестовое окружение, прод не меняется).
    // Важно: при reuseExistingServer уже поднятый dev-сервер этого env не получит.
    env: { VITE_OFFLINE_ENABLED: 'true' },
  },
});
