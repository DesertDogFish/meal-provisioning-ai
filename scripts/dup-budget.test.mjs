import { test } from 'vitest';
import assert from 'node:assert/strict';

import { compare, nextBudget, summarize } from './dup-budget.mjs';

const REPORT = { statistics: { total: { clones: 12, duplicatedLines: 340, percentage: 4.0567 } } };

test('итог jscpd округляется до сотых', () => {
  assert.deepEqual(summarize(REPORT), { clones: 12, lines: 340, percentage: 4.06 });
});

test('пустой отчёт - нули', () => {
  assert.deepEqual(summarize({}), { clones: 0, lines: 0, percentage: 0 });
});

test('рост процента - проблема', () => {
  assert.equal(compare({ percentage: 4.2 }, { percentage: 4.05 }).length, 1);
});

test('в пределах бюджета - чисто', () => {
  assert.deepEqual(compare({ percentage: 4.05 }, { percentage: 4.05 }), []);
});

test('ratchet опускает только вниз', () => {
  assert.deepEqual(nextBudget({ percentage: 3, clones: 5, lines: 10 }, { percentage: 4, clones: 9, lines: 20 }), { percentage: 3, clones: 5, lines: 10 });
});

test('ratchet не поднимает', () => {
  assert.deepEqual(nextBudget({ percentage: 5, clones: 30, lines: 99 }, { percentage: 4, clones: 9, lines: 20 }), { percentage: 4, clones: 9, lines: 20 });
});
