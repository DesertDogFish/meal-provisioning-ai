import { defineConfig, devices } from '@playwright/test';

import baseConfig, { STAND_SPECS, chromiumLaunchOptions } from './playwright.config';

/**
 * Отдельный конфиг для спеков общего внешнего стенда (k4071, эпик tests-parallel-epic).
 *
 * Почему не проект внутри playwright.config.ts: `workers` в Playwright - глобальная
 * опция конфига, у проекта её нет, и `--project=stand-serial` без флага запускал
 * стендовые файлы в N воркеров (проверено: 3 файла - 3 воркера). Здесь `workers: 1`
 * записан в конфиг, поэтому изоляцию держит конфиг, а не команда запуска.
 *
 * Запуск: `npm run test:e2e:stand`. В worktree нужны переменные из основного .env:
 * `set -a; . <основной-checkout>/.env; set +a`, потому что стендовые спеки читают пароли.
 */
export default defineConfig({
  ...baseConfig,
  fullyParallel: false,
  workers: 1,
  projects: [
    {
      name: 'stand-serial',
      fullyParallel: false,
      testMatch: STAND_SPECS,
      use: { ...devices['Desktop Chrome'], launchOptions: chromiumLaunchOptions },
    },
  ],
});
