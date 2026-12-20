// Боль метрики на node:test - порт секции pain из scripts/lib/experiments/experiments.test.mjs.
// Кейсы сохранены 1:1; expect заменён на assert, toBeCloseTo - на closeTo с тем же смыслом.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { painOf, painWeights, rankPain, uncertaintyOf, weightFor } from './pain.mjs';

const closeTo = (actual, expected, tolerance = 1e-9) => assert.ok(
  Math.abs(actual - expected) <= tolerance,
  `${actual} != ${expected} (допуск ${tolerance})`,
);

describe('pain: value x weight x (1 + uncertainty)', () => {
  it('неопределённость - относительная полуширина CI', () => {
    closeTo(uncertaintyOf({ value: 0.4, ci: [0.2, 0.6] }), 0.5);
    closeTo(painOf({ value: 0.4, ci: [0.2, 0.6], n: 10 }, 2), 1.2);
  });

  it('нет данных - нет боли (set-aside, не ноль)', () => {
    assert.equal(painOf({ value: null, ci: [null, null] }, 1), null);
  });

  it('веса: дефолты O.6 переопределяются настройкой, guard_hits[rule] берёт базовый вес', () => {
    const weights = painWeights({ 'experiments.painWeights': { rework_rate: 3 } });
    assert.equal(weights.rework_rate, 3);
    assert.equal(weights.integrate_refusal_rate, 1);
    assert.equal(weightFor('guard_hits[commit-msg]', weights), 1);
    assert.equal(weightFor('custom_metric', weights), 1);
  });

  it('валидация: нет данных - единица неопределённости, отрицательный вес - отказ', () => {
    assert.equal(uncertaintyOf({ value: Number.NaN, ci: [0, 1] }), 1);
    assert.equal(uncertaintyOf({ value: 1 }), 1);
    assert.throws(() => painOf({ value: 1, ci: [0, 2] }, -1), /weight/);
    const fromRepo = painWeights({ get: (key, fallback) => (key === 'experiments.painWeights' ? { rework_rate: 5 } : fallback) });
    assert.equal(fromRepo.rework_rate, 5);
  });

  it('rankPain: по убыванию боли, метрики без данных выброшены', () => {
    const ranked = rankPain({
      low: { value: 0.1, ci: [0.05, 0.15], n: 5 },
      high: { value: 0.8, ci: [0.7, 0.9], n: 5 },
      empty: { value: null, ci: [null, null], n: 0 },
    }, { weights: { low: 1, high: 1 } });
    assert.deepEqual(ranked.map((entry) => entry.metric), ['high', 'low']);
    assert.ok(ranked[0].pain > ranked[1].pain);
  });
});
