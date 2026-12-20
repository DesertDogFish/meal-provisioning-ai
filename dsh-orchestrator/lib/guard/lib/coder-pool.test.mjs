// k5947: модель с count 0 выключена - guard принимает запись, но ёмкости она не даёт.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { maxWorkersOf, parsePool, poolImageModels, poolModelLoad, poolSizeOf } from './coder-pool.mjs';

const config = (models) => JSON.stringify({
  models, approvedBy: 'владелец', date: '2026-12-19', worktreePolicy: 'all-coders',
});

describe('parsePool: count 0', () => {
  it('выключенная модель принимается без проблем и не даёт штук/ревьюеров', () => {
    const info = parsePool(config([{ model: 'sub/alpha', count: 2 }, { model: 'sub/beta', count: 0, maxWorkers: 0 }]));

    assert.deepEqual(info.problems, []);
    assert.equal(info.pool.size, 2);
    assert.equal(info.pool.reviewer, 2);
    assert.deepEqual(info.pool.modelUnits.map((unit) => [unit.model, unit.count]), [['sub/alpha', 2], ['sub/beta', 0]]);
  });

  it('все модели выключены - 0 слотов и предупреждение, а не ошибка', () => {
    const info = parsePool(config([{ model: 'sub/alpha', count: 0, maxWorkers: 0 }]));

    assert.deepEqual(info.problems, []);
    assert.equal(info.pool.size, 0);
    assert.equal(info.pool.reviewer, 0);
    assert.match(info.warnings.join(' '), /все модели выключены/);
  });

  it('отрицательный count - по-прежнему ошибка конфига', () => {
    const info = parsePool(config([{ model: 'sub/alpha', count: -1 }]));

    assert.match(info.problems.join(' '), /count - целое >= 0/);
  });
});

describe('выключенная модель не даёт слотов', () => {
  it('maxWorkersOf: count 0 обнуляет заявленный maxWorkers', () => {
    assert.equal(maxWorkersOf({ count: 0, maxWorkers: 5 }), 0);
    assert.equal(maxWorkersOf({ count: 2, maxWorkers: 3 }), 3);
  });

  it('poolSizeOf: все выключены - 0, иначе прежний безопасный дефолт', () => {
    assert.equal(poolSizeOf([{ count: 0, maxWorkers: 0 }]), 0);
    assert.equal(poolSizeOf([{ count: 0, maxWorkers: 0 }, { count: 2, maxWorkers: 0 }]), 1);
    assert.equal(poolSizeOf([{ count: 2, maxWorkers: 2 }]), 2);
    assert.equal(poolSizeOf([]), 1);
  });

  it('poolImageModels и poolModelLoad пропускают выключенную модель', () => {
    const pool = {
      modelUnits: [
        { model: 'sub/img', count: 0, maxWorkers: 0, supportsImages: true },
        { model: 'sub/alpha', count: 1, maxWorkers: 1, supportsImages: false },
      ],
      members: ['coder-1'],
      models: { 'coder-1': 'sub/alpha' },
    };

    assert.deepEqual(poolImageModels(pool), []);
    const load = poolModelLoad({ pool, active: [] });
    const img = load.rows.find((row) => row.model === 'sub/img');
    assert.deepEqual([img.declared, img.free], [0, 0]);
    assert.deepEqual(load.freeModels, ['sub/alpha']);
  });
});
