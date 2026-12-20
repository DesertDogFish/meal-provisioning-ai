// k5954: pool.ciReserve (enabled/journal) читается резервом, а не лежит для галочки.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CI_RESERVE_FILE, ciReserveConfig, poolOverflow, reserveLimit, reserveProblems } from './ci-reserve.mjs';

describe('pool.ciReserve: конфигурация резерва', () => {
  it('дефолты: резерв включён, журнал tasks/ci-reserve.jsonl', () => {
    assert.deepEqual(ciReserveConfig(undefined), { enabled: true, journal: CI_RESERVE_FILE, extra: 'pool.size' });
    assert.deepEqual(ciReserveConfig('мусор'), { enabled: true, journal: CI_RESERVE_FILE, extra: 'pool.size' });
  });

  it('читает enabled и journal из настройки', () => {
    const cfg = ciReserveConfig({ enabled: false, journal: 'tmp/my-reserve.jsonl', extra: 'pool.size' });
    assert.deepEqual(cfg, { enabled: false, journal: 'tmp/my-reserve.jsonl', extra: 'pool.size' });
  });

  it('enabled=false обнуляет лимит резерва и запрещает выход сверх пула', () => {
    assert.equal(reserveLimit({ size: 3 }, { enabled: false }), 0);
    assert.equal(reserveLimit({ size: 3 }, { enabled: true }), 3);
    assert.deepEqual(poolOverflow({ inProgress: 4, poolSize: 3, reserve: { enabled: true } }), { excess: 1, reserveMax: 3, over: false });
    assert.deepEqual(poolOverflow({ inProgress: 4, poolSize: 3, reserve: { enabled: false } }), { excess: 1, reserveMax: 0, over: true });
  });

  it('reserveProblems при выключенном резерве считает активный журнал нарушением', () => {
    const records = [{ card: 'k1', at: '2026-12-19T00:00:00Z', reason: 'CI' }];
    const cards = [{ id: 'k1', columnId: 'c2', note: 'Категория: ci-red' }];
    assert.deepEqual(reserveProblems({ records, cards, pool: { size: 2 }, reserve: { enabled: true } }), []);
    const problems = reserveProblems({ records, cards, pool: { size: 2 }, reserve: { enabled: false } });
    assert.equal(problems.length, 1);
    assert.match(problems[0].text, /активных CI-резервов 1/);
  });
});
