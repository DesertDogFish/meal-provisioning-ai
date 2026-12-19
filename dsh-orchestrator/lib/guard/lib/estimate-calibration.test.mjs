// k5929: методика k5926 в коде - синтетические пары, известные k/квантили,
// роль во всех уровнях, работа vs other/blocked, усадка, метрики от факта и rolling-origin.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CALIBRATION_WARN_FACTOR, DEFAULT_WINDOW, KIND_UNKNOWN, MIN_TRUST, MODEL_UNKNOWN, ROLE_UNKNOWN, SHRINK,
  TRUST, backtestStats, calibrateCoefficients, calibrationWindowOf,
  estimatePairs, estimateStats, groupKey, looStats, predictFor, qualityStats,
} from './estimate-calibration.mjs';

const finish = (over = {}) => ({
  kind: 'finish', card: 'k1', role: 'coder', agent: 'coder-1', model: 'm1', task_kind: 'feat',
  complexity: 2, estimate_min: 20, total_min: 20, ts: '2026-12-14T10:00:00.000Z', ...over,
});

/** Факт-работа через named stage (implement), чтобы не попасть в авто-other. */
const work = (card, complexity, minutes, over = {}) => finish({
  card, complexity, total_min: minutes, estimate_min: complexity * 3,
  stage_min: { implement: minutes }, ...over,
});

describe('k5929: константы и окно', () => {
  it('одни константы: окно 180, MIN_TRUST=5, SHRINK=4, фактор 1.5', () => {
    assert.equal(DEFAULT_WINDOW, 180);
    assert.equal(MIN_TRUST, 5);
    assert.equal(SHRINK, 4);
    assert.equal(CALIBRATION_WARN_FACTOR, 1.5);
    assert.equal(TRUST.none, 'нет данных');
  });

  it('окно из store (experiments.calibrationWindow), фолбэк 180', () => {
    assert.equal(calibrationWindowOf({ settings: { get: (_key, def) => def } }), 180);
    assert.equal(calibrationWindowOf({ settings: { get: () => 90 } }), 90);
    assert.equal(calibrationWindowOf({ settings: { get: () => 'bad' } }), 180);
    assert.equal(calibrationWindowOf(null), 180);
  });

  it('k5924: 0 - штатное значение «вся история», а не откат к дефолту', () => {
    assert.equal(calibrationWindowOf({ settings: { get: () => 0 } }), 0);
    assert.equal(calibrationWindowOf({ settings: { get: () => -1 } }), 180);
    assert.equal(calibrationWindowOf({ settings: { get: () => 2.5 } }), 180);
  });
});

describe('k5924: окно 0 считается по всей истории пар', () => {
  // 20 старых пар с unit=5 (C2 × 10 мин) и 10 новых с unit=50 (C2 × 100 мин).
  const history = [
    ...Array.from({ length: 20 }, (_, i) => work('old' + i, 2, 10, { ts: new Date(Date.UTC(2026, 11, 1, i)).toISOString() })),
    ...Array.from({ length: 10 }, (_, i) => work('new' + i, 2, 100, { ts: new Date(Date.UTC(2026, 11, 2, i)).toISOString() })),
  ];

  it('window=0 берёт все пары, window=20 - только последние; k разный', () => {
    const all = calibrateCoefficients(history, { window: 0 });
    const recent = calibrateCoefficients(history, { window: 20 });
    assert.equal(all.n, 30);
    assert.equal(recent.n, 20);
    assert.ok(all.global < recent.global, 'старая история должна тянуть k вниз: ' + all.global + ' vs ' + recent.global);
  });

  it('window=0 не ломает метрики, LOO и rolling-origin', () => {
    assert.equal(estimateStats(history, { window: 0 }).n, 30);
    assert.equal(looStats(history, { window: 0 }).n, 30);
    assert.equal(backtestStats(history, { window: 0 }).totalPairs, 30);
    assert.equal(backtestStats(history, { window: 0 }).window, 0);
  });
});

describe('k5929: работа против ожидания и other', () => {
  it('stage-работа: implement/study без blocked; ожидание отдельно; факт=работа', () => {
    const pair = estimatePairs([finish({
      complexity: 2, estimate_min: 10, total_min: 30, start_lag_min: 5,
      stage_min: { study: 4, implement: 6, blocked: 3 },
    })])[0];
    assert.equal(pair.basis, 'work');
    assert.equal(pair.fact, 10);
    assert.equal(pair.waitMin, 20);
    assert.equal(pair.unit, 5);
    assert.equal(pair.includesWait, false);
  });

  it('только авто-other - work_unknown, в k не входит, но wall-clock виден', () => {
    const pair = estimatePairs([finish({ complexity: 2, total_min: 25, stage_min: { other: 25 } })])[0];
    assert.equal(pair.basis, 'unknown');
    assert.equal(pair.workUnknown, true);
    assert.equal(pair.fact, 25);
    assert.equal(pair.unit, null);
    const cal = calibrateCoefficients([finish({ card: 'a', complexity: 2, total_min: 25, stage_min: { other: 25 } })]);
    assert.equal(cal.n, 0);
    assert.equal(cal.global, null);
    assert.equal(cal.excludedUnknownWork, 1);
    assert.equal(cal.unknownShare, 100);
    assert.equal(cal.namedWork, 0);
  });

  it('k5933: замер с именованными этапами даёт work, доля work_unknown видна среди пар с C', () => {
    const records = [
      finish({ card: 'w1', complexity: 2, total_min: 12, stage_min: { study: 4, implement: 8 } }),
      finish({ card: 'w2', complexity: 2, total_min: 12, stage_min: { implement: 12 } }),
      finish({ card: 'u1', complexity: 2, total_min: 25, stage_min: { other: 25 } }),
      finish({ card: 'u2', complexity: 2, total_min: 20, stage_min: { other: 20 } }),
    ];
    const pairs = estimatePairs(records);
    assert.equal(pairs.find((p) => p.card === 'w1').basis, 'work');
    assert.equal(pairs.find((p) => p.card === 'w1').fact, 12);
    assert.equal(pairs.find((p) => p.card === 'u1').basis, 'unknown');
    assert.equal(pairs.find((p) => p.card === 'u1').workUnknown, true);
    const cal = calibrateCoefficients(records);
    assert.equal(cal.withC, 4);
    assert.equal(cal.namedWork, 2);
    assert.equal(cal.excludedUnknownWork, 2);
    assert.equal(cal.unknownShare, 50);
    assert.equal(cal.n, 2, 'в k идут только именованные работы');
  });

  it('blocked-only/стартлаг без этапов - ожидание, не работа', () => {
    const blockedOnly = estimatePairs([finish({ card: 'w1', complexity: 3, total_min: 12, stage_min: { blocked: 8 } })])[0];
    assert.equal(blockedOnly.basis, 'wait');
    assert.equal(blockedOnly.unit, null);
    const lag = estimatePairs([finish({ card: 'w2', complexity: 2, total_min: 30, start_lag_min: 12 })])[0];
    assert.equal(lag.basis, 'wait');
    assert.equal(lag.unit, null);
    const cal = calibrateCoefficients([
      finish({ card: 'w1', complexity: 3, total_min: 12, stage_min: { blocked: 8 } }),
      finish({ card: 'w2', complexity: 2, total_min: 30, start_lag_min: 12 }),
    ]);
    assert.equal(cal.n, 0);
    assert.equal(cal.excludedWait, 2);
  });

  it('без stage-минут чистый замер остаётся фактом total; длинная задача не выброс', () => {
    const pairs = estimatePairs([
      finish({ card: 'c1', complexity: 2, total_min: 12 }),
      finish({ card: 'c2', complexity: 2, total_min: 400 }),
    ]);
    assert.deepEqual(pairs.map((p) => p.basis), ['clean', 'clean']);
    const cal = calibrateCoefficients(pairs.map(() => finish({ card: 'x' })));
    assert.ok(cal.total >= 0);
    const longCal = calibrateCoefficients([
      work('l1', 2, 200), work('l2', 2, 200), work('l3', 2, 200), work('l4', 2, 200), work('l5', 2, 200),
    ]);
    assert.equal(longCal.n, 5);
    assert.ok(longCal.global > 0);
  });

  it('дедуп карточка×роль: побеждает последний finish; дубли считаются; ревью отдельно', () => {
    const records = [
      finish({ card: 'c1', role: 'coder', total_min: 10, ts: '2026-12-14T10:00:00.000Z' }),
      finish({ card: 'c1', role: 'coder', total_min: 20, ts: '2026-12-14T11:00:00.000Z' }),
      finish({ card: 'c1', role: 'reviewer', total_min: 5, ts: '2026-12-14T11:30:00.000Z' }),
    ];
    const pairs = estimatePairs(records);
    assert.equal(pairs.length, 2);
    assert.equal(pairs.find((p) => p.role === 'coder').fact, 20);
    assert.equal(pairs.find((p) => p.role === 'reviewer').fact, 5);
    const cal = calibrateCoefficients(records);
    assert.equal(cal.total, 2);
    assert.equal(cal.excludedDuplicate, 1);
  });

  it('пустой замер исключается как excludedEmpty', () => {
    const records = [finish({ card: 'e1', complexity: 2, total_min: 0.3, stage_min: { other: 0.3 } })];
    const cal = calibrateCoefficients(records);
    assert.equal(cal.total, 0);
    assert.equal(cal.excludedEmpty, 1);
  });
});

describe('k5929: иерархия с ролью, усадка и квантили', () => {
  it('ключ уровня несёт роль и режим; ROLE_UNKNOWN не смешивается с coder/reviewer', () => {
    const key = groupKey({ model: 'm1', kind: 'feat', role: 'reviewer', lite: true, complexity: 3 });
    assert.match(key, /m1 × feat × reviewer × lite × C3/);
    assert.notEqual(
      groupKey({ model: 'm1', kind: 'feat', role: 'coder', complexity: 3 }),
      groupKey({ model: 'm1', kind: 'feat', role: 'unknown', complexity: 3 }),
    );
    const records = [];
    for (let i = 0; i < 5; i += 1) records.push(work('r' + i, 2, 10, { role: 'reviewer', ts: '2026-12-14T10:0' + i + ':00.000Z' }));
    for (let i = 0; i < 5; i += 1) records.push(work('c' + i, 2, 100, { ts: '2026-12-14T10:1' + i + ':00.000Z' }));
    const cal = calibrateCoefficients(records);
    const coder = predictFor(2, { model: 'm1', kind: 'feat', role: 'coder' }, cal);
    const reviewer = predictFor(2, { model: 'm1', kind: 'feat', role: 'reviewer' }, cal);
    const unknown = predictFor(2, { model: 'm1', kind: 'feat', role: 'zzz' }, cal);
    assert.equal(coder.trust, TRUST.group);
    assert.equal(reviewer.trust, TRUST.group);
    assert.ok(coder.minutes > reviewer.minutes * 2);
    assert.equal(unknown.trust, TRUST.level);
    assert.equal(unknown.group, 'C2');
    assert.ok(cal.groups.some((g) => g.role === 'coder') && cal.groups.some((g) => g.role === 'reviewer'));
    assert.equal(groupKey({ model: 'm1', kind: 'feat', role: ROLE_UNKNOWN, complexity: 2 }).includes(ROLE_UNKNOWN), true);
  });

  it('n=8: известные k, P50/P80/[P10;P90] без усадки квантилей', () => {
    const facts = [20, 30, 40, 50, 60, 70, 80, 90];
    const records = facts.map((f, i) => work('x' + i, 2, f, { ts: '2026-12-14T10:0' + i + ':00.000Z' }));
    const cal = calibrateCoefficients(records);
    assert.equal(cal.n, 8);
    assert.equal(cal.global, 27.5);
    const pred = predictFor(2, { model: 'm1', kind: 'feat', role: 'coder' }, cal);
    assert.equal(pred.trust, TRUST.group);
    assert.equal(pred.k, 27.5);
    assert.equal(pred.minutes, 55);
    assert.equal(pred.p50, 55);
    assert.equal(pred.p80, 76);
    assert.equal(pred.p10, 27);
    assert.equal(pred.p90, 83);
    assert.equal(pred.lowData, false);
  });

  it('n=5..7: k усаживается к глобальному, q80/P10/P90 - к родительским (SHRINK=4)', () => {
    const records = [];
    for (let i = 0; i < 5; i += 1) records.push(work('a' + i, 1, 100, { ts: '2026-12-14T10:0' + i + ':00.000Z' }));
    for (const [i, f] of [20, 40, 60, 80, 100].entries()) records.push(work('b' + i, 2, f, { ts: '2026-12-14T10:1' + i + ':00.000Z' }));
    const cal = calibrateCoefficients(records);
    // global k = median units (10,20,30,40,50,100x5) = 75; C2 bucket n=5 median 30:
    // k = (5*30 + 4*75)/9 = 50.
    assert.equal(cal.global, 75);
    assert.equal(cal.levels[2].coefficient, 50);
    assert.equal(cal.levels[2].n, 5);
    assert.equal(cal.levels[2].q80, 67.8);
    const pred = predictFor(2, { model: 'zzz', kind: 'zzz', role: undefined, lite: null }, cal);
    assert.equal(pred.trust, TRUST.level);
    assert.equal(pred.k, 50);
    assert.equal(pred.minutes, 100);
    assert.equal(pred.p80, 136);
    assert.equal(pred.p10, 32);
    assert.equal(pred.p90, 140);
  });

  it('n<MIN_TRUST не доверенная корзина: спуск на следующий уровень, без истории - null', () => {
    const records = [
      ...Array.from({ length: 4 }, (_, i) => work('f' + i, 2, 20, { ts: '2026-12-14T10:0' + i + ':00.000Z' })),
      work('b1', 2, 20, { task_kind: 'bug', ts: '2026-12-14T10:09:00.000Z' }),
    ];
    const cal = calibrateCoefficients(records);
    // группы feat n=4 < 5; C×модель×роль n=5 доверенная.
    const pred = predictFor(2, { model: 'm1', kind: 'feat', role: 'coder' }, cal);
    assert.equal(pred.trust, TRUST.model);
    assert.equal(pred.n, 5);
    const only4 = calibrateCoefficients(records.slice(0, 4));
    const none = predictFor(2, { model: 'm1', kind: 'feat', role: 'coder' }, only4);
    assert.equal(none.minutes, null);
    assert.equal(none.p80, null);
    assert.equal(none.p10, null);
    assert.equal(none.p90, null);
    assert.equal(none.lowData, true);
    assert.equal(none.trust, TRUST.none);
  });

  it('веса свежести: w=0.5^(возраст/60), n_eff вместо n для доверия/усадки', () => {
    const base = Date.parse('2026-12-19T00:00:00.000Z');
    const records = [];
    for (let i = 0; i < 20; i += 1) records.push(work('old' + i, 2, 20, { ts: new Date(base - (100 - i) * 86400000).toISOString() }));
    for (let i = 0; i < 20; i += 1) records.push(work('new' + i, 2, 40, { ts: new Date(base - i * 86400000).toISOString() }));
    const equal = calibrateCoefficients(records, { weights: 'none' });
    const weighted = calibrateCoefficients(records, { weights: 'recency' });
    assert.equal(equal.global, 15);
    assert.equal(equal.nEff, 40);
    assert.ok(weighted.nEff < 40 && weighted.nEff > 20);
    assert.ok(weighted.global > 15 && weighted.global <= 20);
    assert.equal(weighted.weighting.mode, 'recency');
    const pred = predictFor(2, { model: 'm1', kind: 'feat', role: 'coder' }, weighted);
    assert.equal(pred.trust, TRUST.group);
    assert.equal(pred.nEff, Math.round(weighted.nEff * 10) / 10);
  });

  it('C5 не прогнозируется минутами среза', () => {
    const records = Array.from({ length: 5 }, (_, i) => work('c5-' + i, 5, 50));
    const pred = predictFor(5, { model: 'm1', kind: 'feat', role: 'coder' }, calibrateCoefficients(records));
    assert.equal(pred.minutes, null);
    assert.match(pred.source, /C5/);
  });
});

describe('k5929: метрики качества от факта и rolling-origin', () => {
  it('APE/±30% - знаменатель факт; bias>0 - прогноз завышает', () => {
    const cal = calibrateCoefficients([finish({ card: 'x', complexity: 2, estimate_min: 100, total_min: 80 })]);
    assert.equal(cal.n, 1);
    const pair = estimatePairs([finish({ card: 'x', complexity: 2, estimate_min: 100, total_min: 80 })])[0];
    assert.equal(pair.errorPct, -25); // (80 - 100) / 80
    assert.equal(pair.within30, true); // |20| <= 0.3 * 80 = 24
    const stats = estimateStats([finish({ card: 'x', complexity: 2, estimate_min: 100, total_min: 80 })]);
    assert.equal(stats.medApe, 25);
    assert.equal(stats.biasMedian, 25);
    assert.equal(stats.shareWithin30, 100);
    const under = estimateStats([finish({ card: 'y', complexity: 2, estimate_min: 20, total_min: 100 })]);
    assert.equal(under.medApe, 80);
    assert.equal(under.biasMedian, -80);
    assert.equal(under.shareWithin30, 0);
  });

  it('rolling-origin: 11-я пара прогнозируется только по первым 10 (без утечки факта)', () => {
    const records = [];
    for (let i = 0; i < 10; i += 1) records.push(work('h' + i, 2, 20, { ts: '2026-12-14T10:0' + i + ':00.000Z' }));
    records.push(work('big', 2, 100, { ts: '2026-12-14T10:59:00.000Z' }));
    const bt = backtestStats(records);
    assert.equal(bt.basis, 'rolling-origin');
    assert.equal(bt.totalPairs, 11);
    assert.equal(bt.n, 1);
    assert.equal(bt.rows[0].card, 'big');
    assert.equal(bt.rows[0].forecast, 20); // медиана первых 10: unit 10 × C2
    assert.equal(bt.rows[0].fact, 100);
    assert.equal(bt.rows[0].apePct, 80);
    assert.equal(bt.rows[0].miss, true);
    assert.equal(bt.misses.length, 1);
    assert.equal(bt.baselines.base.medApe, 94); // сырая оценка 6 против факта 100
    assert.equal(bt.baselines.globalK.medApe, 80);
  });

  it('rolling-origin порядок по ts: перемешанный вход не меняет прогноз и использует прошлое', () => {
    const records = [];
    for (let i = 0; i < 10; i += 1) records.push(work('q' + i, 2, 20, { ts: '2026-12-14T10:' + String(i).padStart(2, '0') + ':00.000Z' }));
    records.push(work('late', 2, 60, { ts: '2026-12-14T10:59:00.000Z' }));
    const shuffled = [records[10], ...records.slice(0, 10).reverse()];
    const a = backtestStats(records);
    const b = backtestStats(shuffled);
    assert.deepEqual(a.rows.map((r) => [r.card, r.forecast, r.fact]), b.rows.map((r) => [r.card, r.forecast, r.fact]));
  });

  it('LOO - диагностика: для n пар считает прогноз без самой пары', () => {
    const records = Array.from({ length: 8 }, (_, i) => work('l' + i, 2, 20 + i * 10));
    const loo = looStats(records);
    assert.equal(loo.n, 8);
    assert.equal(loo.rows[0].forecast, 60);
    assert.ok(loo.medApe !== null);
    assert.equal(qualityStats(records).basis, 'rolling-origin');
  });
});
