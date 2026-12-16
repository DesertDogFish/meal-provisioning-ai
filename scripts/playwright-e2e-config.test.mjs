import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import baseConfig, { STAND_SPECS } from '../playwright.config';
import standConfig from '../playwright.stand.config';

// k4071: конфиги Playwright - часть контракта параллельного E2E. Тест держит правило:
// стенд идёт отдельным конфигом в 1 воркер, а параллельный прогон его не касается.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');

/** Все файлы, которые делят общий внешний стенд (:5173 + :8080). */
const STAND_FILES = [
  'offline-fallback.spec.ts',
  'offline-real.spec.ts',
  'real-mode.spec.ts',
  'recheck-nav-states-sync.spec.ts',
  'recheck-nav-states.spec.ts',
  'recheck-products-catalog.spec.ts',
  'recheck-recipes.spec.ts',
  'recheck-trips.spec.ts',
];

/** Спеки, которые ходят только в mock (свой BrowserContext на тест). */
const MOCK_FILES = ['api-crud.spec.ts', 'main-flow.spec.ts', 'mobile.spec.ts', 'mock-persistence.spec.ts'];

const matches = (pattern, file) =>
  pattern instanceof RegExp ? pattern.test(file) : String(pattern).includes(file);

describe('k4071: параллельный конфиг Playwright', () => {
  it('гонит независимые спеки параллельно в 8 воркеров', () => {
    expect(baseConfig.fullyParallel).toBe(true);
    expect(baseConfig.workers).toBe(8);
  });

  it('не содержит стендового проекта, а chromium исключает стендовые файлы', () => {
    expect(baseConfig.projects.map((p) => p.name)).toEqual(['chromium', 'mobile-390', 'mobile-360']);
    const chromium = baseConfig.projects.find((p) => p.name === 'chromium');
    const ignore = chromium?.testIgnore ?? [];
    for (const file of STAND_FILES) {
      expect(ignore.some((pattern) => matches(pattern, file)), file).toBe(true);
    }
  });
});

describe('k4071: стендовый конфиг', () => {
  it('изолирует общий стенд одним воркером из конфига, а не флагом команды', () => {
    expect(standConfig.workers).toBe(1);
    expect(standConfig.fullyParallel).toBe(false);
    expect(standConfig.projects).toHaveLength(1);
    expect(standConfig.projects[0].name).toBe('stand-serial');
    expect(standConfig.projects[0].fullyParallel).toBe(false);
  });

  it('STAND_SPECS покрывает все стендовые спеки и не задевает mock-спеки', () => {
    for (const file of STAND_FILES) expect(STAND_SPECS.test(file), file).toBe(true);
    for (const file of MOCK_FILES) expect(STAND_SPECS.test(file), file).toBe(false);
  });

  it('STAND_SPECS покрывает список стендовых файлов из docs/e2e.md', () => {
    const docs = read('docs/e2e.md');
    const start = docs.indexOf('- Спеки общего внешнего стенда');
    const end = docs.indexOf('\n- ', start + 1);
    expect(start, 'раздел про стенд есть в docs/e2e.md').toBeGreaterThan(-1);
    const named = [...new Set([...docs.slice(start, end).matchAll(/`([\w-]+\.spec\.ts)`/g)].map((m) => m[1]))];
    expect(named.length).toBeGreaterThanOrEqual(STAND_FILES.length);
    for (const file of named) expect(STAND_SPECS.test(file), file).toBe(true);
  });

  it('новая стендовая спека без записи в STAND_SPECS краснеет', () => {
    // стендовая спека видна по обращению к реальному backend
    const e2eFiles = readdirSync(path.join(ROOT, 'e2e')).filter((f) => f.endsWith('.spec.ts'));
    const standTouching = e2eFiles.filter((f) =>
      /localhost:8080|E2E_BACKEND_URL/.test(readFileSync(path.join(ROOT, 'e2e', f), 'utf8')),
    );
    // 4 - измеренный пол: спеки, которые прямо называют backend (:8080/E2E_BACKEND_URL)
    expect(standTouching.length, 'стендовые спеки по обращению к :8080').toBeGreaterThanOrEqual(4);
    for (const file of standTouching) expect(STAND_SPECS.test(file), file).toBe(true);
  });
});

describe('k4071: запуск стендового прогона', () => {
  it('package.json, CI и nightly зовут test:e2e:stand', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.scripts['test:e2e:stand']).toBe('playwright test --config=playwright.stand.config.ts');
    for (const workflow of ['.github/workflows/ci.yml', '.github/workflows/e2e-nightly.yml']) {
      const text = read(workflow);
      expect(text, workflow).toContain('npm run test:e2e:stand');
      expect(text, workflow).not.toContain('--project=stand-serial --workers=1');
    }
  });
});
