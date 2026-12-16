import { ESLint } from 'eslint';
import { test } from 'vitest';
import assert from 'node:assert/strict';

// k4118: паттерн-правила проверяются на синтаксических фикстурах: типы здесь не нужны,
// поэтому projectService выключен и файлы-фикстуры не обязаны существовать на диске.
const eslint = new ESLint({
  overrideConfig: {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: false } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
      '@typescript-eslint/await-thenable': 'off',
      '@typescript-eslint/switch-exhaustiveness-check': 'off',
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
    },
  },
});

const rulesOf = async (code, filePath) => {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => m.ruleId);
};

test('HTTP только через src/api', async () => {
  const code = "export function p() { return fetch('/x'); }";
  assert.ok((await rulesOf(code, 'src/utils/probe.ts')).includes('no-restricted-globals'));
  assert.ok(!(await rulesOf(code, 'src/api/probe.ts')).includes('no-restricted-globals'));
});

test('хранилище не трогают из UI', async () => {
  const code = "export const read = () => localStorage.getItem('a');";
  assert.ok((await rulesOf(code, 'src/components/probe.ts')).includes('no-restricted-globals'));
  assert.ok(!(await rulesOf(code, 'src/db/probe.ts')).includes('no-restricted-globals'));
});

test('mock-сервер импортируется только в src/api', async () => {
  const code = "import { mockServer } from '../api/mockServer';\nexport const s = mockServer;";
  assert.ok((await rulesOf(code, 'src/pages/probe.ts')).includes('no-restricted-imports'));
  assert.ok(!(await rulesOf(code, 'src/api/probe.ts')).includes('no-restricted-imports'));
});

test('XSS-паттерны запрещены', async () => {
  const jsx = 'export const html = <div dangerouslySetInnerHTML={{ __html: "<b/>" }} />;';
  const dom = "document.body.innerHTML = '<b/>';";
  assert.ok((await rulesOf(jsx, 'src/components/probe.tsx')).includes('no-restricted-syntax'));
  assert.ok((await rulesOf(dom, 'src/utils/probe.ts')).includes('no-restricted-syntax'));
});

test('глубокий относительный импорт запрещён', async () => {
  const deep = "import { pluralize } from '../../../../src/utils/pluralize';\nexport const p = pluralize;";
  const ok = "import { pluralize } from '../../../utils/pluralize';\nexport const p = pluralize;";
  assert.ok((await rulesOf(deep, 'src/pages/mobile/settings/probe.ts')).includes('no-restricted-imports'));
  assert.ok(!(await rulesOf(ok, 'src/pages/mobile/settings/probe.ts')).includes('no-restricted-imports'));
});
