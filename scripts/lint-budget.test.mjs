import { test } from 'vitest';
import assert from 'node:assert/strict';

import { collectCounts, compareBudgets, ratchet } from './lint-budget.mjs';

test('в пределах бюджета - проблем нет', () => {
  assert.deepEqual(compareBudgets({ complexity: 94, 'max-lines': 21 }, { complexity: 94, 'max-lines': 21 }), []);
});

test('превышение - проблема (красный кейс)', () => {
  const over = compareBudgets({ complexity: 95, 'max-lines': 21 }, { complexity: 94, 'max-lines': 21 });
  assert.equal(over.length, 1);
  assert.match(over[0], /complexity: 95 > бюджета 94/);
});

test('ratchet опускает к факту, но не поднимает', () => {
  assert.deepEqual(ratchet({ a: 3, b: 10 }, { a: 5, b: 10 }), { a: 3, b: 10 });
});

test('collectCounts считает только правила бюджета', () => {
  const report = [
    { messages: [{ ruleId: 'complexity' }, { ruleId: 'no-console' }, { ruleId: 'other' }] },
    { messages: [{ ruleId: 'complexity' }] },
  ];
  assert.deepEqual(collectCounts(report, ['complexity', 'no-console']), { complexity: 2, 'no-console': 1 });
});
