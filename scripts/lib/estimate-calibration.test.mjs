// k3530: калибровка оценок - дедуп, окно, усадка, доверие группы и LOO-прогноз.
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WINDOW, KIND_UNKNOWN, MIN_TRUST, MODEL_UNKNOWN, calibrationWindow, calibrateCoefficients,
  estimateMinutes, estimatePairs, estimateStats, groupKey, lastFinishByCard, looStats, median, periodLabel,
  predictFor,
} from './estimate-calibration.mjs';

const finish = (over = {}) => ({
  kind: 'finish', card: 'k1', role: 'coder', agent: 'c1', model: 'm1', task_kind: 'bug',
  complexity: 3, estimate_min: 30, total_min: 30, ts: '2026-12-14T10:00:00.000Z', ...over,
});

describe('estimate-calibration: одна строка на карточку', () => {
  it('повторный finish карточки не удваивает пару - побеждает последний', () => {
    const records = [finish({ total_min: 10 }), finish({ total_min: 20 })];
    const pairs = estimatePairs(records);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].fact).toBe(20);
  });

  it('finish ревьюера - отдельная работа, в пары кодера не входит', () => {
    const records = [finish({ role: 'reviewer', total_min: 5 }), finish({ total_min: 20 })];
    expect(lastFinishByCard(records)).toHaveLength(1);
    expect(estimatePairs(records)[0].fact).toBe(20);
  });

  it('без роли запись считается кодером (старый формат журнала не теряется)', () => {
    const legacy = finish();
    delete legacy.role;
    expect(estimatePairs([legacy])).toHaveLength(1);
  });

  it('записи без оценки или факта пропускаются: «не замерено» ≠ 0', () => {
    expect(estimatePairs([finish({ estimate_min: null }), finish({ total_min: null }), finish({ total_min: 0 })])).toHaveLength(1);
  });
});

describe('estimate-calibration: окно', () => {
  it('сначала признак C, потом окно - замеры без C не вытесняют калибровку', () => {
    const records = [
      finish({ card: 'a', complexity: 2, total_min: 10 }),
      finish({ card: 'b', complexity: null, total_min: 99 }),
      finish({ card: 'c', complexity: 4, total_min: 20 }),
      finish({ card: 'd', complexity: null, total_min: 99 }),
    ];
    const window = calibrationWindow(records, { window: 2 });
    expect(window.map((p) => p.card)).toEqual(['a', 'c']);
    expect(calibrateCoefficients(records, { window: 2 }).n).toBe(2);
  });

  it('период подписи - по фактическому окну, а не по обещанию', () => {
    const records = [
      finish({ card: 'a', ts: '2026-12-14T08:00:00.000Z' }),
      finish({ card: 'b', ts: '2026-12-15T09:00:00.000Z' }),
    ];
    expect(periodLabel(calibrationWindow(records))).toBe('2026-12-14 → 2026-12-15');
    expect(periodLabel([])).toBe('даты не записаны');
  });
});

describe('estimate-calibration: усадка и доверие группы', () => {
  // Группа C2 (m1 × bug): unit = 5, 5, 5, 6 → медиана 5.
  // Остальные пары C4 с unit = 2 тянут общий k вниз: медиана всех unit = 3.5.
  const trusted = [
    ...[10, 10, 10, 12].map((fact, i) => finish({ card: 'g' + i, complexity: 2, estimate_min: 20, total_min: fact })),
    ...[0, 1, 2, 3, 4, 5].map((i) => finish({ card: 'o' + i, complexity: 4, estimate_min: 30, total_min: 8 })),
  ];

  it('мало данных (n < MIN_TRUST): группа не доверенная и берёт глобальный k', () => {
    const small = trusted.slice(0, 2).concat(trusted.slice(4));
    const cal = calibrateCoefficients(small);
    const group = cal.groups.find((g) => g.complexity === 2);
    expect(group.n).toBe(2);
    expect(group.trust).toBe('глобальный');
    expect(group.k).toBe(cal.global);
    expect(cal.levels[2].source).toBe('глобальный k (мало данных)');
  });

  it('достаточно данных: k - между медианой группы и общим k (усадка), доверие «группа»', () => {
    const cal = calibrateCoefficients(trusted);
    const group = cal.groups.find((g) => g.complexity === 2);
    expect(group.n).toBe(4);
    expect(group.trust).toBe('группа');
    expect(group.kRaw).toBe(5);
    expect(cal.global).toBeLessThan(5);
    expect(group.k).toBeGreaterThan(cal.global);
    expect(group.k).toBeLessThan(5);
  });

  it('k пересчитывается из журнала: новые замеры меняют коэффициент', () => {
    const before = calibrateCoefficients(trusted).groups.find((g) => g.complexity === 2).k;
    const after = calibrateCoefficients([...trusted, ...Array.from({ length: 6 }, (_, i) => finish({ card: 'n' + i, complexity: 2, estimate_min: 20, total_min: 2 }))]).groups.find((g) => g.complexity === 2).k;
    expect(after).not.toBe(before);
    expect(after).toBeLessThan(before);
  });

  it('группа = модель × тип × C, одинаковый ключ у расчёта и показа', () => {
    expect(groupKey({ model: 'm1', kind: 'bug', complexity: 3 })).toBe('m1 × bug × C3');
    expect(groupKey({})).toBe(MODEL_UNKNOWN + ' × ' + KIND_UNKNOWN + ' × C?');
  });
});

describe('estimate-calibration: прогноз', () => {
  const trusted = [
    ...[10, 10, 10, 12].map((fact, i) => finish({ card: 'g' + i, complexity: 2, estimate_min: 20, total_min: fact })),
    ...[0, 1, 2, 3, 4, 5].map((i) => finish({ card: 'o' + i, complexity: 4, estimate_min: 30, total_min: 8 })),
  ];

  it('своя группа - её k; нет группы - честный глобальный k', () => {
    const cal = calibrateCoefficients(trusted);
    const own = predictFor(2, { model: 'm1', kind: 'bug' }, cal);
    expect(own.group).toBe('m1 × bug × C2');
    expect(own.trust).toBe('группа');
    const foreign = predictFor(2, { model: 'm2', kind: 'feature' }, cal);
    expect(foreign.group).toBe('глобальный k');
    expect(foreign.k).toBe(cal.global);
  });

  it('без калибровки - null, а не выдуманное число', () => {
    expect(predictFor(3, {}, calibrateCoefficients([]))).toMatchObject({ k: null, minutes: null });
    expect(estimateMinutes(3, calibrateCoefficients([]))).toBeNull();
  });

  it('минуты уровня берутся из коэффициента уровня', () => {
    const cal = calibrateCoefficients(trusted);
    expect(estimateMinutes(2, cal)).toBe(Math.round(2 * cal.levels[2].coefficient));
  });
});

describe('estimate-calibration: LOO', () => {
  const records = [30, 60, 90].map((fact, i) => finish({ card: 'k' + i, complexity: 3, estimate_min: 40, total_min: fact }));

  it('прогноз пары считается без неё самой: n > 0 и ошибка не нулевая', () => {
    const loo = looStats(records);
    expect(loo.n).toBe(3);
    expect(loo.total).toBe(3);
    // для первой пары остаток: unit 20 и 30 → глобальный k = 25 → прогноз C3×25 = 75
    expect(loo.rows[0].forecast).toBe(75);
    expect(loo.rows[0].errorPct).toBe(-60);
    expect(loo.medianAbsErrorPct).toBeGreaterThan(0);
  });

  it('единственная пара: LOO без остатка - нет прогноза, а не 100% ошибки', () => {
    const loo = looStats([finish({ complexity: 3, total_min: 10 })]);
    expect(loo.n).toBe(0);
    expect(loo.rows[0].forecast).toBeNull();
    expect(loo.medianAbsErrorPct).toBeNull();
  });
});

describe('estimate-calibration: пустой случай', () => {
  it('нет данных - честные null и «нет данных», никаких нулей и 3.7', () => {
    const cal = calibrateCoefficients([]);
    expect(cal).toMatchObject({ n: 0, global: null, total: 0, withoutC: 0 });
    expect(cal.levels[1]).toMatchObject({ coefficient: null, n: 0, source: 'нет данных' });
    expect(cal.groups).toEqual([]);
    expect(median([])).toBeNull();
    expect(estimateStats([])).toMatchObject({ n: 0, medianAbsError: null, shareWithin30: null });
    expect(DEFAULT_WINDOW).toBeGreaterThan(0);
    expect(MIN_TRUST).toBeGreaterThan(1);
  });
});
