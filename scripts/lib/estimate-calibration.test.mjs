// k5929: тонкий реэкспорт scripts/lib/estimate-calibration.mjs проверяется на методике k5926
// (подробные синтетические тесты - в пакете dsh-orchestrator/lib/guard/lib/estimate-calibration.test.mjs).
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WINDOW, MIN_TRUST, ROLE_UNKNOWN, SHRINK, TRUST, backtestStats, calibrateCoefficients,
  calibrationWindow, calibrationWindowOf, estimatePairs, estimateStats, groupKey, predictFor,
} from './estimate-calibration.mjs';

const finish = (over = {}) => ({
  kind: 'finish', card: 'k1', role: 'coder', model: 'm1', task_kind: 'feat',
  complexity: 2, estimate_min: 20, total_min: 20, ts: '2026-12-14T10:00:00.000Z', ...over,
});
const work = (card, complexity, minutes, over = {}) => finish({
  card, complexity, total_min: minutes, estimate_min: complexity * 3, stage_min: { implement: minutes }, ...over,
});

describe('estimate-calibration (scripts): константы и окно', () => {
  it('окно 180, MIN_TRUST=5, SHRINK=4; окно читается из store', () => {
    expect(DEFAULT_WINDOW).toBe(180);
    expect(MIN_TRUST).toBe(5);
    expect(SHRINK).toBe(4);
    expect(calibrationWindowOf({ settings: { get: () => 90 } })).toBe(90);
    expect(calibrationWindowOf({ settings: { get: (_k, d) => d } })).toBe(180);
  });
});

describe('estimate-calibration (scripts): работа vs ожидание', () => {
  it('stage-работа без blocked; авто-other - work_unknown; дубли считаются', () => {
    const pair = estimatePairs([finish({ complexity: 2, total_min: 30, stage_min: { study: 4, implement: 6, blocked: 3 } })])[0];
    expect(pair).toMatchObject({ basis: 'work', fact: 10, unit: 5 });
    const unknown = estimatePairs([finish({ card: 'o1', complexity: 2, total_min: 20, stage_min: { other: 20 } })])[0];
    expect(unknown).toMatchObject({ basis: 'unknown', workUnknown: true, unit: null });
    const cal = calibrateCoefficients([
      finish({ card: 'd1', total_min: 10 }), finish({ card: 'd1', total_min: 12 }),
      finish({ card: 'o1', complexity: 2, total_min: 20, stage_min: { other: 20 } }),
    ]);
    expect(cal.excludedDuplicate).toBe(1);
    expect(cal.excludedUnknownWork).toBe(1);
  });
});

describe('estimate-calibration (scripts): иерархия и прогноз', () => {
  it('n=8: k и квантили дают P50/P80/[P10;P90]', () => {
    const records = [20, 30, 40, 50, 60, 70, 80, 90].map((f, i) => work('x' + i, 2, f));
    const cal = calibrateCoefficients(records);
    expect(cal.global).toBe(27.5);
    const pred = predictFor(2, { model: 'm1', kind: 'feat', role: 'coder' }, cal);
    expect(pred).toMatchObject({ trust: TRUST.group, k: 27.5, minutes: 55, p80: 76, p10: 27, p90: 83 });
  });

  it('роль в каждом уровне: ROLE_UNKNOWN не смешивается с coder', () => {
    const key = groupKey({ model: 'm1', kind: 'feat', role: 'reviewer', lite: true, complexity: 3 });
    expect(key).toContain('reviewer × lite × C3');
    expect(groupKey({ model: 'm1', kind: 'feat', role: ROLE_UNKNOWN, complexity: 2 })).toContain(ROLE_UNKNOWN);
    expect(predictFor(2, { model: 'm1', kind: 'feat' }, calibrateCoefficients([work('a', 2, 10)]))).toMatchObject({ minutes: null, lowData: true });
  });
});

describe('estimate-calibration (scripts): метрики от факта и бэктест', () => {
  it('MedAPE/±30%/bias - знаменатель факт', () => {
    const stats = estimateStats([finish({ card: 'x', complexity: 2, estimate_min: 100, total_min: 80 })]);
    expect(stats).toMatchObject({ medApe: 25, biasMedian: 25, shareWithin30: 100 });
  });

  it('rolling-origin не видит будущее', () => {
    const records = Array.from({ length: 10 }, (_, i) => work('h' + i, 2, 20));
    records.push(work('big', 2, 100));
    const bt = backtestStats(records);
    expect(bt).toMatchObject({ n: 1, totalPairs: 11 });
    expect(bt.rows[0]).toMatchObject({ card: 'big', forecast: 20, fact: 100, apePct: 80, miss: true });
  });
});
