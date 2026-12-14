import base from '../eslint.config.js';

// k3013: конфиг ФАКТА линт-бюджета (k2207) - отслеживаемый файл, а не tmp/.
// tmp/ в .gitignore: в чистом чекауте CI конфига не было, и шаг «Lint budget» краснел
// «факт не измерен» (k2445). Базовый конфиг один - корневой eslint.config.js.
export default [
  ...base,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'max-lines': ['error', 400],
      complexity: ['error', 15],
      'no-console': 'error',
    },
  },
];
