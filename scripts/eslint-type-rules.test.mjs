import { ESLint } from 'eslint';
import { test } from 'vitest';
import assert from 'node:assert/strict';

const eslint = new ESLint({ overrideConfigFile: 'scripts/eslint.fixtures.config.mjs' });

test('type-aware правила ловят нарушения и не трогают разрешённый код', async () => {
  const results = await eslint.lintFiles([
    'src/test/quality-fixtures/floating.ts',
    'src/test/quality-fixtures/misused.ts',
    'src/test/quality-fixtures/allowed.ts',
  ]);
  const byFile = Object.fromEntries(results.map((r) => [r.filePath.split(/[\\/]/).pop(), r.messages.map((m) => m.ruleId)]));
  assert.ok(byFile['floating.ts'].includes('@typescript-eslint/no-floating-promises'));
  assert.ok(byFile['misused.ts'].includes('@typescript-eslint/no-misused-promises'));
  assert.deepEqual(byFile['allowed.ts'], []);
});
