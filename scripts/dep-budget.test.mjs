import { test } from 'vitest';
import assert from 'node:assert/strict';

import { compare, nextBudget, summarize } from './dep-budget.mjs';

const REPORT = {
  summary: {
    violations: [
      { rule: { name: 'no-circular' } },
      { rule: { name: 'no-circular' } },
      { rule: { name: 'components-not-to-api' } },
    ],
  },
};

test('нарушения суммируются по правилам', () => {
  assert.deepEqual(summarize(REPORT), { 'no-circular': 2, 'components-not-to-api': 1 });
});

test('пустой отчёт - пусто', () => {
  assert.deepEqual(summarize({}), {});
});

test('рост - проблема', () => {
  assert.equal(compare({ 'no-circular': 11 }, { 'no-circular': 10 }).length, 1);
});

test('в пределах бюджета - чисто', () => {
  assert.deepEqual(compare({ 'no-circular': 10 }, { 'no-circular': 10 }), []);
});

test('ratchet опускает только вниз', () => {
  assert.deepEqual(nextBudget({ a: 3, b: 10 }, { a: 5, b: 10 }), { a: 3, b: 10 });
});
