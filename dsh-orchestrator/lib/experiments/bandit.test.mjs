// Бандит на node:test - порт секции bandit из scripts/lib/experiments/experiments.test.mjs.
// Кейсы сохранены 1:1; expect заменён на assert, toBeCloseTo - на closeTo с тем же смыслом.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createBandit, seededRng } from './bandit.mjs';

const closeTo = (actual, expected, tolerance = 1e-9) => assert.ok(
  Math.abs(actual - expected) <= tolerance,
  `${actual} != ${expected} (допуск ${tolerance})`,
);

describe('bandit: Thompson sampling и maxConcurrent', () => {
  const build = () => {
    const bandit = createBandit({ rng: seededRng(7) });
    for (let index = 0; index < 10; index += 1) bandit.observe('good', { effect: 2 });
    for (let index = 0; index < 10; index += 1) bandit.observe('bad', { effect: -1 });
    return bandit;
  };

  it('ожидаемый score больше у рычага с лучшим постериором', () => {
    const bandit = build();
    assert.ok(bandit.expectedScore('good') > bandit.expectedScore('bad'));
    assert.ok(bandit.expectedScore('good') > 0);
  });

  it('стоимость делит score', () => {
    const cheap = createBandit();
    cheap.observe('lever', { effect: 2, cost: 1 });
    const expensive = createBandit();
    expensive.observe('lever', { effect: 2, cost: 4 });
    closeTo(expensive.expectedScore('lever'), cheap.expectedScore('lever') / 4);
  });

  it('Thompson выбирает лучший рычаг в большинстве прогонов', () => {
    const bandit = build();
    let good = 0;
    for (let draw = 0; draw < 100; draw += 1) {
      if (bandit.choose({ maxConcurrent: 1, leverIds: ['good', 'bad'] })[0] === 'good') good += 1;
    }
    assert.ok(good > 70, `лучший рычаг выбран ${good}/100`);
  });

  it('не более maxConcurrent рычагов одновременно', () => {
    const bandit = createBandit({ rng: seededRng(3) });
    bandit.observe('a', { effect: 1 });
    bandit.observe('b', { effect: 0.5 });
    bandit.observe('c', { effect: 0.2 });
    assert.equal(new Set(bandit.choose({ maxConcurrent: 2 })).size, 2);
  });

  it('валидация: effect числом, приоры положительные', () => {
    const bandit = createBandit();
    assert.throws(() => bandit.observe('a', { effect: Number.NaN }), /effect/);
    assert.throws(() => createBandit({ priors: { sigma: 0 } }), /sigma/);
  });

  it('валидация: rng, приор mu, id рычага и maxConcurrent', () => {
    assert.throws(() => createBandit({ rng: 1 }), /rng/);
    assert.throws(() => createBandit({ priors: { mu: Number.NaN } }), /mu/);
    const bandit = createBandit();
    assert.throws(() => bandit.observe('', { effect: 1 }), /leverId/);
    assert.throws(() => bandit.choose({ maxConcurrent: 0 }), /maxConcurrent/);
    assert.deepEqual(bandit.choose({ maxConcurrent: 2 }), []);
  });
});
