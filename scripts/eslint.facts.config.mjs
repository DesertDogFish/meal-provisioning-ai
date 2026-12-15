import base from '../eslint.config.js';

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
