import base from '../eslint.config.js';

// k4118: правила для фикстур type-aware гейта. Обычный lint держит их выключенными
// в eslint.config.js, а тест scripts/eslint-type-rules.test.mjs включает их здесь.
export default [
  ...base,
  {
    files: ['src/test/quality-fixtures/**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
    },
  },
];
