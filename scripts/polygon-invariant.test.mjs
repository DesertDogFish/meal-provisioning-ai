import { describe, expect, it } from 'vitest';

import { ETALON_SNAPSHOT, invariantDiff, polygonTripId, standDownMessage } from './polygon-invariant.mjs';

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

describe('polygon-invariant: недоступный стенд - причина, а не стектрейс', () => {
  it('сетевой отказ fetch -> «стенд не поднят» с адресом и командой подъёма', () => {
    const refused = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    const msg = standDownMessage('http://localhost:8080/api/v1', refused);
    expect(msg).toMatch(/стенд не поднят/);
    expect(msg).toMatch(/localhost:8080/);
    expect(msg).toMatch(/ECONNREFUSED/);
    expect(msg).toMatch(/node scripts\/backend\.mjs up/);
  });

  it('не сетевая ошибка -> null: её не прячем под «стенд не поднят»', () => {
    expect(standDownMessage('http://x', new Error('логин не удался: 401'))).toBeNull();
  });
});
