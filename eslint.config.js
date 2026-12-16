import js from '@eslint/js';
import globals from 'globals';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import importPlugin from 'eslint-plugin-import-x';
import boundaries from 'eslint-plugin-boundaries';

// k4118: паттерны проекта как исполняемые правила (skills/coding-rules.md, ADR 18).
const HTTP_GLOBALS = [
  { name: 'fetch', message: 'HTTP только через src/api (клиент/репозитории), не напрямую.' },
  { name: 'XMLHttpRequest', message: 'HTTP только через src/api.' },
];
const STORAGE_GLOBALS = [
  { name: 'localStorage', message: 'Хранилище - через src/db, src/offline, src/sync или src/api, не из UI.' },
  { name: 'sessionStorage', message: 'Хранилище - через слой данных, не из UI.' },
  { name: 'indexedDB', message: 'IndexedDB - через src/db и репозитории, не из UI.' },
];

// k1655: селекторы слоёв для eslint-plugin-boundaries v7 (entity selector, не строка).
const layer = (type) => ({ element: { type } });
const policy = (from, allow) => ({ from: [layer(from)], allow: allow.map((type) => ({ to: layer(type) })) });

export default [
  {
    files: ['**/*.{js,cjs,mjs}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.es2021,
      },
    },
  },
  {
    ignores: [
      'dist',
      'tmp',
      'public/mock-compare',
      'provisions',
      'playwright-report',
      'coverage',
      'node_modules',
      'backend',
      // Аудит 2026-12: вложенные worktree агентов (в .gitignore, но eslint
      // flat-config не читает .gitignore) давали 5450 из 6251 warning'ов.
      '.worktrees',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2020,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.es2021,
        ...globals.jest,
        React: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
      'jsx-a11y-x': jsxA11y,
      'import-x': importPlugin,
    },
    rules: {
      ...Object.fromEntries(
        Object.entries(jsxA11y.configs.recommended.rules)
          .filter(([rule]) => Object.hasOwn(jsxA11y.rules, rule.slice('jsx-a11y-x/'.length)))
          .map(([rule]) => [rule, 'warn'])
      ),
      ...tsPlugin.configs.recommended.rules,
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-undef': 'off',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': true, 'ts-expect-error': true, 'ts-nocheck': false }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': 'off',
      'jsx-a11y-x/alt-text': 'warn',
      'import-x/order': [
        'warn',
        { groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'], 'newlines-between': 'always' },
      ],
      'import-x/no-cycle': ['error', { maxDepth: Infinity, ignoreExternal: true }],
      'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }],
      'max-params': ['error', 5],
    },
  },
  // k4118: type-aware правила только для src/ - у него есть tsconfig.json.
  // e2e/ и корневые config-файлы живут в tsconfig.e2e.json / tsconfig.node.json, которые
  // projectService автоматически не находит; их type-aware линт - отдельным решением.
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
    },
  },

  // k4118: фикстуры самих type-aware правил. Обычный lint их не наказывает,
  // scripts/eslint-type-rules.test.mjs включает правила заново через свой конфиг.
  {
    files: ['src/test/quality-fixtures/**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
      '@typescript-eslint/await-thenable': 'off',
      '@typescript-eslint/switch-exhaustiveness-check': 'off',
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/api/**', 'src/data/mockData.ts', 'src/components/ToastProvider.tsx', 'src/components/ErrorBoundary.tsx', '**/*.{test,spec}.{ts,tsx}', 'src/test/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/AppContext'], message: 'Запрещено вне src/api/' },
            { group: ['**/mockData'], message: 'Запрещено вне src/api/' },
            { group: ['**/mockSeed'], message: 'Запрещено вне src/api/' },
            { group: ['**/mockServer'], message: 'Запрещено вне src/api/' },
            { group: ['**/mockPersistence'], message: 'Запрещено вне src/api/' },
            { group: ['axios'], message: 'HTTP только через src/api.' },
            { group: ['../../../../**'], message: 'Слишком глубокий относительный импорт - перестрой путь короче.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    // k4118: XSS-исключения - только статичный SVG из design-pack/замороженного рекорда, без входа пользователя.
    ignores: ['src/pages/TripPrintPage.tsx', 'src/components/BrandMark.tsx', 'src/components/recipes/RecipeCategoryArt.tsx', '**/*.{test,spec}.{ts,tsx}', 'src/test/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
          message: 'Hex-литералы запрещены в компонентах — используйте design tokens (var(--…)).',
        },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'HTML-инъекция запрещена: собирайте DOM элементами (или статичный SVG - с исключением и причиной).' },
        { selector: "AssignmentExpression[left.property.name='innerHTML']", message: 'innerHTML запрещён - используйте DOM API.' },
        { selector: "CallExpression[callee.name='eval']", message: 'eval запрещён.' },
        { selector: "NewExpression[callee.name='Function']", message: 'new Function запрещён.' },
      ],
    },
  },
  // k4118: HTTP только через src/api; в UI и прочих слоях - запрещён. Хранилище напрямую - только вне UI.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/api/**', 'src/db/**', 'src/offline/**', 'src/repositories/**', 'src/sync/**', 'src/utils/**', 'src/theme.ts',
      'src/components/AuthProvider.tsx', 'src/pages/LoginPage.tsx', 'src/pages/sync/useSyncQueuePage.ts',
      '**/*.{test,spec}.{ts,tsx}', 'src/test/**',
    ],
    rules: {
      'no-restricted-globals': ['error', ...HTTP_GLOBALS, ...STORAGE_GLOBALS],
    },
  },
  // k4118: инфраструктурные слои хранят данные сами; прямой HTTP им тоже запрещён.
  {
    files: [
      'src/db/**/*.{ts,tsx}', 'src/offline/**/*.{ts,tsx}', 'src/repositories/**/*.{ts,tsx}', 'src/sync/**/*.{ts,tsx}',
      'src/utils/**/*.{ts,tsx}', 'src/theme.ts', 'src/components/AuthProvider.tsx', 'src/pages/LoginPage.tsx',
      'src/pages/sync/useSyncQueuePage.ts',
    ],
    rules: {
      'no-restricted-globals': ['error', ...HTTP_GLOBALS],
    },
  },
  // ADR 18 (k1655): границы слоёв фронта исполняемым правилом, как ArchUnit на бэкенде.
  // Карта — по каталогам src/; правила из задачи architecture-boundaries.md.
  // Старый долг не замаскирован allow-ами: нарушения идут в eslint-suppressions.json
  // (ratchet: только уменьшается, см. ADR 18). Тестовые файлы вне слоёв — они не прод-код.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      // Разрешение импортов: проект пишет без расширений ('./fileSize' → .ts/.tsx),
      // иначе target не резолвится и границы не проверяются вовсе.
      'import/resolver': { node: { extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'] } },
      'boundaries/elements': [
        { type: 'pages', pattern: 'src/pages/**' },
        { type: 'components', pattern: 'src/components/**' },
        { type: 'hooks', pattern: 'src/hooks/**' },
        { type: 'api', pattern: 'src/api/**' },
        { type: 'db', pattern: 'src/db/**' },
        { type: 'repositories', pattern: 'src/repositories/**' },
        { type: 'offline', pattern: 'src/offline/**' },
        { type: 'sync', pattern: 'src/sync/**' },
        { type: 'utils', pattern: 'src/utils/**' },
        { type: 'types', pattern: 'src/types/**' },
        { type: 'data', pattern: 'src/data/**' },
        { type: 'routes', pattern: 'src/routes/**' },
        { type: 'pwa', pattern: 'src/pwa/**' },
        { type: 'ui', pattern: 'src/ui/**' },
      ],
    },
    rules: {
      // v7-API: boundaries/dependencies + policies (element-types/rules устарели).
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            // черновик задачи: pages → hooks/components/api/repositories (+ листья)
            policy('pages', ['components', 'hooks', 'api', 'repositories', 'offline', 'utils', 'types', 'data', 'ui']),
            // черновик: components НЕ db/repositories/pages
            policy('components', ['components', 'hooks', 'api', 'utils', 'types', 'data', 'ui']),
            policy('hooks', ['hooks', 'api', 'repositories', 'db', 'offline', 'sync', 'utils', 'types']),
            // черновик: api НЕ components/pages/hooks
            policy('api', ['api', 'db', 'repositories', 'offline', 'sync', 'data', 'utils', 'types']),
            // черновик: db/repositories НЕ pages/components
            policy('repositories', ['repositories', 'db', 'utils', 'types']),
            policy('db', ['db', 'utils', 'types']),
            policy('offline', ['offline', 'db', 'repositories', 'api', 'sync', 'utils', 'types']),
            policy('sync', ['sync', 'api', 'db', 'offline', 'utils', 'types']),
            // черновик: utils — лист (types и другие utils)
            policy('utils', ['utils', 'types']),
            policy('types', ['types']),
            policy('data', ['data', 'types', 'utils']),
            policy('routes', ['routes', 'pages', 'components', 'hooks', 'utils', 'types']),
            policy('pwa', ['pwa', 'utils', 'types']),
            policy('ui', ['ui', 'hooks', 'utils', 'types']),
          ],
        },
      ],
    },
  },
  // Тесты проверяют поведение и вправе ходить через слои (моки, фикстуры) — границы к ним не применяем.
  {
    files: ['src/**/*.{test,spec}.{ts,tsx}', 'src/test/**'],
    rules: { 'boundaries/dependencies': 'off' },
  },
];
