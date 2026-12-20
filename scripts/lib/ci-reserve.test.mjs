import { describe, expect, it } from 'vitest';

import { activeReserve, parseReserve, poolOverflow, reserveLimit, reserveProblems, serializeReserve } from '../../dsh-orchestrator/lib/guard/lib/ci-reserve.mjs';

const CI = (id = 'k1', extra = {}) => ({ id, columnId: 'c2', title: 'CI: красный job lint', note: 'Задача: tasks/ci.md', ...extra });
const PRODUCT = (id = 'k2') => ({ id, columnId: 'c2', title: 'Новая фича', note: 'Задача: tasks/feature.md' });
const rec = (card, extra = {}) => ({ at: '2026-12-15T10:00:00Z', card, reason: 'красный CI', ...extra });

describe('ci-reserve: журнал временного расширения пула', () => {
  it('парсит строки журнала и переживает битую строку', () => {
    const text = JSON.stringify(rec('k1')) + '\n{broken\n' + JSON.stringify(rec('k2', { releasedAt: '2026-12-15T11:00:00Z' })) + '\n';
    expect(parseReserve(text).map((r) => r.card)).toEqual(['k1', 'k2']);
    expect(parseReserve('').length).toBe(0);
  });

  it('лимит резерва = размер пула; активные - без releasedAt', () => {
    expect(reserveLimit({ size: 3 })).toBe(3);
    expect(reserveLimit({})).toBe(0);
    expect(activeReserve([rec('k1'), rec('k2', { releasedAt: 'x' })])).toEqual([rec('k1')]);
  });

  it('k3964: потолок сверх пула = размер пула (одна точка для guard и spawn-guard)', () => {
    expect(poolOverflow({ inProgress: 2, poolSize: 3 })).toEqual({ excess: 0, reserveMax: 3, over: false });
    expect(poolOverflow({ inProgress: 6, poolSize: 3 })).toEqual({ excess: 3, reserveMax: 3, over: false });
    expect(poolOverflow({ inProgress: 7, poolSize: 3 })).toEqual({ excess: 4, reserveMax: 3, over: true });
    expect(poolOverflow({ inProgress: 2, poolSize: 0 })).toEqual({ excess: 2, reserveMax: 0, over: true });
    expect(poolOverflow()).toEqual({ excess: 0, reserveMax: 0, over: false });
  });

  it('журнал сериализуется построчно и читается обратно', () => {
    const rows = [rec('k1'), rec('k2', { releasedAt: '2026-12-15T11:00:00Z' })];
    expect(parseReserve(serializeReserve(rows))).toEqual(rows);
    expect(serializeReserve([])).toBe('');
  });

  it('активных резервов больше пула - проблема', () => {
    const problems = reserveProblems({ records: [rec('k1'), rec('k2')], cards: [CI('k1'), CI('k2')], pool: { size: 1 } });
    expect(problems.map((p) => p.text).join(' ')).toMatch(/2 > размера пула 1/);
  });

  it('резерв на карточке вне In Progress или не CI-only - проблема', () => {
    const notInProgress = reserveProblems({ records: [rec('k1')], cards: [CI('k1', { columnId: 'c4' })], pool: { size: 3 } });
    expect(notInProgress.map((p) => p.text).join(' ')).toMatch(/не In Progress/);
    const product = reserveProblems({ records: [rec('k2')], cards: [PRODUCT('k2')], pool: { size: 3 } });
    expect(product.map((p) => p.text).join(' ')).toMatch(/не CI\/гейт-починка/);
  });

  it('правильный резерв и дубль', () => {
    expect(reserveProblems({ records: [rec('k1')], cards: [CI('k1')], pool: { size: 3 } })).toEqual([]);
    const dup = reserveProblems({ records: [rec('k1'), rec('k1')], cards: [CI('k1')], pool: { size: 3 } });
    expect(dup.map((p) => p.text).join(' ')).toMatch(/2 активных записей/);
  });
});
