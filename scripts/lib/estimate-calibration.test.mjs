// k3530/k4595: калибровка оценок - дедуп, окно, усадка, доверие уровней, работа vs ожидание, LOO.
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WINDOW, KIND_UNKNOWN, MIN_TRUST, MODEL_UNKNOWN, TRUST, calibrationWindow, calibrateCoefficients,
  estimateMinutes, estimatePairs, estimateStats, groupKey, lastFinishByCard, lastFinishByCardAndRole, looStats,
  median, periodLabel, predictFor,
} from './estimate-calibration.mjs';

const finish = (over = {}) => ({
  kind: 'finish', card: 'k1', role: 'coder', agent: 'c1', model: 'm1', task_kind: 'bug',
  complexity: 3, estimate_min: 30, total_min: 30, ts: '2026-12-14T10:00:00.000Z', ...over,
});

/** n чистых замеров с разными карточками: одинаковые признаки, unit = total / C. */
const repeats = (n, over = {}) => Array.from({ length: n }, (_, i) => finish({ card: 'r' + i, ...over }));

describe('estimate-calibration: одна строка на карточку и роль', () => {
  it('повторный finish карточки не удваивает пару - побеждает последний', () => {
    const records = [finish({ total_min: 10 }), finish({ total_min: 20 })];
    const pairs = estimatePairs(records);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].fact).toBe(20);
  });

  it('finish ревьюера - отдельная работа: своя пара с ролью reviewer', () => {
    const records = [finish({ role: 'reviewer', total_min: 5 }), finish({ total_min: 20 })];
    expect(lastFinishByCardAndRole(records)).toHaveLength(2);
    expect(lastFinishByCard(records)).toHaveLength(1);
    expect(estimatePairs(records).map((p) => p.role).sort()).toEqual(['coder', 'reviewer']);
  });

  it('без роли запись считается кодером (старый формат журнала не теряется)', () => {
    const legacy = finish();
    delete legacy.role;
    expect(estimatePairs([legacy])[0].role).toBe('coder');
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

  it('окно - по времени finish, а не по порядку первого появления карточки в журнале', () => {
    const records = [
      finish({ card: 'late', ts: '2026-12-14T12:00:00.000Z' }),
      finish({ card: 'early', ts: '2026-12-14T09:00:00.000Z' }),
    ];
    expect(calibrationWindow(records, { window: 1 }).map((p) => p.card)).toEqual(['late']);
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

describe('estimate-calibration: работа отдельно от ожидания', () => {
  it('при stage-минутах факт - сумма работы без blocked', () => {
    const pair = estimatePairs([finish({ complexity: 2, estimate_min: 10, total_min: 30, start_lag_min: 5, stage_min: { study: 4, implement: 6, blocked: 3 } })])[0];
    expect(pair.basis).toBe('work');
    expect(pair.fact).toBe(10);
    expect(pair.total).toBe(30);
    expect(pair.waitMin).toBe(20);
    expect(pair.unit).toBe(5);
    expect(pair.includesWait).toBe(false);
  });

  it('без stage-минут, но с разгоном - помечен «включает разгон/blocked» и в k не идёт', () => {
    const pair = estimatePairs([finish({ complexity: 2, total_min: 30, start_lag_min: 12 })])[0];
    expect(pair.basis).toBe('wait');
    expect(pair.includesWait).toBe(true);
    expect(pair.basisLabel).toMatch(/разгон\/blocked/);
    expect(pair.fact).toBe(30);
    expect(pair.unit).toBeNull();
  });

  it('ожидание не смешивается с чистыми замерами в одной подгруппе', () => {
    const clean = repeats(3, { complexity: 2, estimate_min: 20, total_min: 20 });
    const withWait = [...clean, finish({ card: 'w', complexity: 2, estimate_min: 20, total_min: 80, start_lag_min: 60 })];
    const before = calibrateCoefficients(clean);
    const after = calibrateCoefficients(withWait);
    expect(after.excludedWait).toBe(1);
    expect(after.n).toBe(before.n);
    expect(after.global).toBe(before.global);
    expect(after.groups.map((g) => g.k)).toEqual(before.groups.map((g) => g.k));
  });

  it('только ожидание в stage-минутах - не работа: пара исключается', () => {
    const pair = estimatePairs([finish({ complexity: 3, stage_min: { blocked: 8 }, total_min: 12 })])[0];
    expect(pair.basis).toBe('wait');
    expect(pair.unit).toBeNull();
  });
});

describe('estimate-calibration: усадка и доверие подгруппы', () => {
  const trusted = [
    ...[10, 10, 10, 12].map((fact, i) => finish({ card: 'g' + i, complexity: 2, estimate_min: 20, total_min: fact })),
    ...[0, 1, 2, 3, 4, 5].map((i) => finish({ card: 'o' + i, complexity: 4, estimate_min: 30, total_min: 8 })),
  ];

  it('мало данных (n < MIN_TRUST): подгруппа не доверенная и берёт k родителя', () => {
    const small = trusted.slice(0, 2).concat(trusted.slice(4));
    const cal = calibrateCoefficients(small);
    const group = cal.groups.find((g) => g.complexity === 2);
    expect(group.n).toBe(2);
    expect(group.trust).toBe(TRUST.global);
    expect(group.k).toBe(cal.global);
    expect(cal.levels[2].source).toContain('мало данных C2');
  });

  it('достаточно данных: k - между медианой подгруппы и k родителя (усадка)', () => {
    const cal = calibrateCoefficients(trusted);
    const group = cal.groups.find((g) => g.complexity === 2);
    expect(group.n).toBe(4);
    expect(group.trust).toBe(TRUST.group);
    expect(group.kRaw).toBe(5);
    expect(cal.global).toBeLessThan(5);
    expect(group.k).toBeGreaterThan(cal.global);
    expect(group.k).toBeLessThanOrEqual(5);
  });

  it('k пересчитывается из журнала: новые замеры меняют коэффициент', () => {
    const before = calibrateCoefficients(trusted).groups.find((g) => g.complexity === 2).k;
    const after = calibrateCoefficients([...trusted, ...Array.from({ length: 6 }, (_, i) => finish({ card: 'n' + i, complexity: 2, estimate_min: 20, total_min: 2 }))]).groups.find((g) => g.complexity === 2).k;
    expect(after).not.toBe(before);
    expect(after).toBeLessThan(before);
  });

  it('ключ полной группы: модель × тип × роль × lite × C (старый ключ без новых признаков)', () => {
    expect(groupKey({ model: 'm1', kind: 'bug', complexity: 3 })).toBe('m1 × bug × C3');
    expect(groupKey({ model: 'm1', kind: 'bug', role: 'reviewer', lite: true, complexity: 3 })).toBe('m1 × bug × reviewer × lite × C3');
    expect(groupKey({})).toBe(MODEL_UNKNOWN + ' × ' + KIND_UNKNOWN + ' × C?');
  });
});

describe('estimate-calibration: роль и lite - отдельные подгруппы', () => {
  it('reviewer и coder с одинаковыми C/моделью/типом не смешиваются', () => {
    const records = [finish({ card: 'a', complexity: 2, total_min: 20 }), finish({ card: 'b', complexity: 2, total_min: 4, role: 'reviewer' })];
    expect(estimatePairs(records).map((p) => p.role)).toEqual(['coder', 'reviewer']);
    expect(calibrateCoefficients(records).groups).toHaveLength(2);
  });

  it('lite отделяется от полного/неуказанного', () => {
    const records = [finish({ card: 'a', complexity: 2, total_min: 20 }), finish({ card: 'b', complexity: 2, total_min: 10, lite: true })];
    expect(estimatePairs(records).map((p) => p.mode)).toEqual(['не указано', 'lite']);
    expect(calibrateCoefficients(records).groups).toHaveLength(2);
  });

  it('lite распознаётся по mode/modes старой записи, а не только по флагу', () => {
    expect(estimatePairs([finish({ mode: 'lite' })])[0].mode).toBe('lite');
    expect(estimatePairs([finish({ modes: ['code', 'lite'] })])[0].mode).toBe('lite');
    expect(estimatePairs([finish({ lite: false })])[0].mode).toBe('полный');
  });
});

describe('estimate-calibration: уровни доверия прогноза', () => {
  it('полная группа: k своей подгруппы', () => {
    const cal = calibrateCoefficients(repeats(3, { complexity: 2, estimate_min: 20, total_min: 20 }));
    const pred = predictFor(2, { model: 'm1', kind: 'bug' }, cal);
    expect(pred.trust).toBe(TRUST.group);
    expect(pred.n).toBe(3);
  });

  it('нет полной группы - фолбэк на C×модель×тип', () => {
    const records = [
      finish({ card: 'a', complexity: 2, total_min: 20 }),
      finish({ card: 'b', complexity: 2, total_min: 20, role: 'reviewer' }),
      finish({ card: 'c', complexity: 2, total_min: 20, role: 'reviewer' }),
    ];
    const pred = predictFor(2, { model: 'm1', kind: 'bug' }, calibrateCoefficients(records));
    expect(pred.trust).toBe(TRUST.modelKind);
  });

  it('нет модели с типом - фолбэк на C×модель', () => {
    const records = ['bug', 'ci', 'process'].map((kind, i) => finish({ card: 'x' + i, complexity: 2, task_kind: kind, total_min: 20 }));
    const pred = predictFor(2, { model: 'm1', kind: 'feature' }, calibrateCoefficients(records));
    expect(pred.trust).toBe(TRUST.model);
  });

  it('нет модели - фолбэк на C', () => {
    const records = ['m1', 'm2', 'm3'].map((model, i) => finish({ card: 'x' + i, model, complexity: 2, total_min: 20 }));
    const pred = predictFor(2, { model: 'm9', kind: 'bug' }, calibrateCoefficients(records));
    expect(pred.trust).toBe(TRUST.level);
  });

  it('мало данных - честный глобальный k', () => {
    const cal = calibrateCoefficients([finish({ complexity: 2, total_min: 20 })]);
    const pred = predictFor(2, { model: 'm1', kind: 'bug' }, cal);
    expect(pred.trust).toBe(TRUST.global);
    expect(pred.k).toBe(cal.global);
  });

  it('без калибровки - null, а не выдуманное число', () => {
    expect(predictFor(3, {}, calibrateCoefficients([]))).toMatchObject({ k: null, minutes: null });
    expect(estimateMinutes(3, calibrateCoefficients([]))).toBeNull();
  });

  it('минуты уровня берутся из коэффициента уровня', () => {
    const cal = calibrateCoefficients([10, 10, 10, 12].map((fact, i) => finish({ card: 'g' + i, complexity: 2, estimate_min: 20, total_min: fact })));
    expect(estimateMinutes(2, cal)).toBe(Math.round(2 * cal.levels[2].coefficient));
  });
});

describe('estimate-calibration: k по признакам', () => {
  it('модель, тип, роль и режим видны отдельными строками', () => {
    const records = [...repeats(3, { complexity: 2, estimate_min: 20, total_min: 20 }), finish({ card: 'rev', role: 'reviewer', complexity: 2, estimate_min: 5, total_min: 5 })];
    const cal = calibrateCoefficients(records);
    const role = cal.features.find((f) => f.dim === 'role' && f.value === 'reviewer');
    expect(role).toMatchObject({ n: 1, trust: TRUST.global });
    expect(cal.features.find((f) => f.dim === 'model' && f.value === 'm1')).toMatchObject({ n: 4, trust: 'признак' });
    expect(cal.features.some((f) => f.dim === 'lite' && f.value === 'не указано')).toBe(true);
  });
});

describe('estimate-calibration: старые k читаются', () => {
  it('журнал без новых признаков даёт те же коэффициенты', () => {
    const legacy = [10, 10, 10, 12].map((fact, i) => ({
      kind: 'finish', card: 'old' + i, complexity: 2, estimate_min: 20, total_min: fact, ts: '2026-12-01T10:00:00.000Z',
    }));
    const cal = calibrateCoefficients(legacy);
    expect(cal.global).toBe(5);
    expect(cal.levels[2].coefficient).toBe(5);
    expect(cal.groups[0].model).toBe(MODEL_UNKNOWN);
    expect(cal.groups[0].kind).toBe(KIND_UNKNOWN);
  });
});

describe('estimate-calibration: LOO', () => {
  const records = [30, 60, 90].map((fact, i) => finish({ card: 'k' + i, complexity: 3, estimate_min: 40, total_min: fact }));

  it('прогноз пары считается без неё самой: n > 0 и ошибка не нулевая', () => {
    const loo = looStats(records);
    expect(loo.n).toBe(3);
    expect(loo.total).toBe(3);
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
    expect(cal).toMatchObject({ n: 0, global: null, total: 0, withoutC: 0, excludedWait: 0 });
    expect(cal.levels[1]).toMatchObject({ coefficient: null, n: 0, source: 'нет данных' });
    expect(cal.groups).toEqual([]);
    expect(cal.features).toEqual([]);
    expect(median([])).toBeNull();
    expect(estimateStats([])).toMatchObject({ n: 0, medianAbsError: null, shareWithin30: null });
    expect(DEFAULT_WINDOW).toBeGreaterThan(0);
    expect(MIN_TRUST).toBeGreaterThan(1);
  });
});
