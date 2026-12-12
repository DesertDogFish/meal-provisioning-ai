import { describe, expect, it } from 'vitest';

import { invariantDiff, polygonTripId } from './polygon-invariant.mjs';

const ETALON_SNAPSHOT = {
  overrides: 0,
  bought: 0,
  exclusions: 0,
  manualItems: 0,
  checksGrandTotal: null,
  progress: { stage: 'shopping', meals: 1, checklistTotal: 4, facts: 0, totalCost: 266.12 },
  days: [
    { id: 112, meals: [{ id: 97 }] },
    { id: 113, meals: [] },
    { id: 114, meals: [] },
  ],
};

describe('polygon-invariant: эталон полигона проверяется кодом', () => {
  it('походы владельца и чужие id отвергаются, 37 принимается', () => {
    expect(polygonTripId()).toBe('37');
    expect(polygonTripId('37')).toBe('37');
    expect(() => polygonTripId('1')).toThrow(/владельца 1/);
    expect(() => polygonTripId('2')).toThrow(/владельца 2/);
    expect(() => polygonTripId('50')).toThrow(/не полигон/);
  });

  it('эталонное состояние - 0 расхождений', () => {
    expect(invariantDiff(ETALON_SNAPSHOT)).toEqual([]);
  });

  it('чеки/куплено/исключения/ручные/общая сумма - каждое отклонение видно', () => {
    const d = invariantDiff({ ...ETALON_SNAPSHOT, overrides: 2, bought: 3, exclusions: 1, manualItems: 4, checksGrandTotal: 500 });
    expect(d).toHaveLength(5);
    expect(d.join('\n')).toMatch(/чеки: 2/);
    expect(d.join('\n')).toMatch(/куплено: 3/);
    expect(d.join('\n')).toMatch(/исключено: 1/);
    expect(d.join('\n')).toMatch(/ручные позиции: 4/);
    expect(d.join('\n')).toMatch(/общая сумма чека: 500/);
  });

  it('прогресс сверяется по всем полям эталона, включая стоимость', () => {
    const d = invariantDiff({ ...ETALON_SNAPSHOT, progress: { ...ETALON_SNAPSHOT.progress, meals: 13, totalCost: 999 } });
    expect(d).toHaveLength(2);
    expect(d.join('\n')).toMatch(/прогресс meals: 13 \(эталон 1\)/);
    expect(d.join('\n')).toMatch(/прогресс totalCost: 999 \(эталон 266.12\)/);
  });

  it('дни: ровно 112-114, без лишних и пропавших', () => {
    const extra = invariantDiff({ ...ETALON_SNAPSHOT, days: [...ETALON_SNAPSHOT.days, { id: 115, meals: [] }] });
    expect(extra.join('\n')).toMatch(/лишние дни: 115/);
    const missing = invariantDiff({ ...ETALON_SNAPSHOT, days: [{ id: 112, meals: [{ id: 97 }] }] });
    expect(missing.join('\n')).toMatch(/нет дней: 113, 114/);
  });

  it('блюда: лишнее, чужое и отсутствие эталонного - расхождение', () => {
    const d = invariantDiff({ ...ETALON_SNAPSHOT, days: [{ id: 112, meals: [{ id: 97 }, { id: 5 }] }, { id: 113, meals: [] }, { id: 114, meals: [] }] });
    expect(d).toHaveLength(1);
    expect(d[0]).toMatch(/блюда дня 112: 97,5 \(эталон 97\)/);
    const none = invariantDiff({ ...ETALON_SNAPSHOT, days: [{ id: 112, meals: [] }, { id: 113, meals: [] }, { id: 114, meals: [] }] });
    expect(none[0]).toMatch(/блюда дня 112: нет \(эталон 97\)/);
  });

  it('expected переопределяет эталон (экспериментальные дни/блюда)', () => {
    const snapshot = { ...ETALON_SNAPSHOT, days: [{ id: 200, meals: [{ id: 1 }] }] };
    expect(invariantDiff(snapshot).length).toBeGreaterThan(0);
    expect(invariantDiff(snapshot, { days: ['200'], meals: { '200': ['1'] } })).toEqual([]);
  });
});
