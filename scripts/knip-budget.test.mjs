import { test } from 'vitest';
import assert from 'node:assert/strict';

import { compare, nextBudget, summarize } from './knip-budget.mjs';

const REPORT = {
  issues: [
    { file: 'a.ts', files: [{ name: 'a.ts' }], exports: [{ name: 'x' }, { name: 'y' }], types: [] },
    { file: 'b.ts', files: [], exports: [], types: [{ name: 'T' }], dependencies: [{ name: 'dep' }] },
  ],
};

test('проблемы суммируются по типам', () => {
  assert.deepEqual(summarize(REPORT), { files: 1, exports: 2, types: 1, dependencies: 1 });
});

test('пустой отчёт - пусто', () => {
  assert.deepEqual(summarize({}), {});
});

test('рост - проблема', () => {
  assert.equal(compare({ exports: 12 }, { exports: 11 }).length, 1);
});

test('новый тип без бюджета - проблема', () => {
  assert.equal(compare({ types: 1 }, { exports: 5 }).length, 1);
});

test('в пределах бюджета - чисто', () => {
  assert.deepEqual(compare({ exports: 11 }, { exports: 11 }), []);
});

test('ratchet опускает только вниз', () => {
  assert.deepEqual(nextBudget({ exports: 3, types: 1 }, { exports: 5, types: 10 }), { exports: 3, types: 1 });
});
