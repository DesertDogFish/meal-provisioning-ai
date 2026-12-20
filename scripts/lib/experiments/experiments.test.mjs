// k4739: экспериментальная петля - синтетика сквозняком: событие -> рука -> bootstrap -> решение.
// Временная БД собирается из боевой schema.sql, события пишутся в events как их пишет сервис.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import { clusterBootstrap, queryMetric } from '../../../dsh-orchestrator/lib/process/metrics/queries.mjs';
import { schemaSql } from '../../../dsh-orchestrator/lib/store/db.mjs';
import { ARM_A, ARM_B, armBalance, armOf } from '../../../dsh-orchestrator/lib/experiments/arm.mjs';
import { createBandit, seededRng } from '../../../dsh-orchestrator/lib/experiments/bandit.mjs';
import { effectiveSetting, effectiveSettings, experimentArmValues, rulesVersion } from '../../../dsh-orchestrator/lib/experiments/effective-settings.mjs';
import { applyDecision, effectBootstrap, evaluateExperiment } from '../../../dsh-orchestrator/lib/experiments/evaluate.mjs';
import { painOf, painWeights, rankPain, uncertaintyOf, weightFor } from '../../../dsh-orchestrator/lib/experiments/pain.mjs';

const SINCE = '2026-12-01T00:00:00.000Z';
const UNTIL = '2026-12-31T00:00:00.000Z';
const WINDOW = { since: SINCE, until: UNTIL, reps: 300 };
const TS = '2026-12-10T10:00:00.000Z';

/** Боевая схема v3 в памяти: тест не изобретает таблицы, а проверяет на реальных. */
function createDb() {
  // Строки cards в тесте не создаются: карточка - только id, поэтому FK выключен явно.
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  db.exec(schemaSql());
  return db;
}

// PRAGMA foreign_keys у сырого соединения выключен: карточки в тесте - только id, без строк cards.
function addEvent(db, { ts = TS, kind, cardId = 'k1', expId = null, arm = null, payload = {} }) {
  db.prepare(`INSERT INTO events (ts, kind, card_id, agent, model, actor, exp_id, arm, rules_version, payload_json)
    VALUES (?, ?, ?, 'coder-1', 'sub/subq-savant-1.4', 'agent', ?, ?, 'rv-test', ?)`)
    .run(ts, kind, cardId, expId, arm, JSON.stringify(payload));
}

const cards = (count, value, prefix = 'k') => Array.from({ length: count }, (_, index) => ({
  cardId: prefix + (index + 1),
  value: typeof value === 'function' ? value(index) : value,
}));

describe('metrics: SQL по events + кластерный bootstrap', () => {
  it('integrate_refusal_rate: отказы/попытки по карточкам, окно отсекает старые события', () => {
    const db = createDb();
    addEvent(db, { kind: 'integrate_ok', cardId: 'k1' });
    addEvent(db, { kind: 'integrate_refusal', cardId: 'k1' });
    addEvent(db, { kind: 'integrate_ok', cardId: 'k2' });
    addEvent(db, { kind: 'integrate_ok', cardId: 'k2' });
    addEvent(db, { kind: 'integrate_refusal', cardId: 'k3' });
    addEvent(db, { kind: 'integrate_refusal', cardId: 'k4', ts: '2027-01-05T10:00:00.000Z' });
    const result = queryMetric(db, 'integrate_refusal_rate', WINDOW);
    expect(result.value).toBeCloseTo(0.5);
    expect(result.n).toBe(3);
    expect(result.ci[0]).toBeLessThanOrEqual(result.value);
    expect(result.ci[1]).toBeGreaterThanOrEqual(result.value);
  });

  it('rework_rate: возврат ревью или упавший test_verdict среди сдач', () => {
    const db = createDb();
    addEvent(db, { kind: 'ready_for_accept', cardId: 'k1' });
    addEvent(db, { kind: 'review_return', cardId: 'k1' });
    addEvent(db, { kind: 'ready_for_accept', cardId: 'k2' });
    addEvent(db, { kind: 'review_return', cardId: 'k3' }); // без сдачи - не в знаменателе
    addEvent(db, { kind: 'ready_for_accept', cardId: 'k4' });
    addEvent(db, { kind: 'test_verdict', cardId: 'k4', payload: { verdict: 'fail' } });
    addEvent(db, { kind: 'ready_for_accept', cardId: 'k5' });
    addEvent(db, { kind: 'test_verdict', cardId: 'k5', payload: { verdict: 'ok' } });
    const result = queryMetric(db, 'rework_rate', WINDOW);
    expect(result.value).toBeCloseTo(2 / 4);
    expect(result.n).toBe(4);
  });

  it('guard_hits[rule]: только своё правило, нули у карточек без попаданий', () => {
    const db = createDb();
    addEvent(db, { kind: 'guard_hit', cardId: 'k1', payload: { rule: 'commit-msg' } });
    addEvent(db, { kind: 'guard_hit', cardId: 'k1', payload: { rule: 'commit-msg' } });
    addEvent(db, { kind: 'guard_hit', cardId: 'k1', payload: { rule: 'board-schema' } });
    addEvent(db, { kind: 'started', cardId: 'k2' });
    addEvent(db, { kind: 'guard_hit', cardId: 'k3', payload: { rule: 'commit-msg' } });
    const result = queryMetric(db, 'guard_hits', { ...WINDOW, rule: 'commit-msg' });
    expect(result.metric).toBe('guard_hits[commit-msg]');
    expect(result.value).toBeCloseTo(1);
    expect(result.n).toBe(3);
    expect(() => queryMetric(db, 'guard_hits', WINDOW)).toThrow(/rule/);
  });

  it('ci_red + MTTR: доля красных и медианное время до зелёного по веткам', () => {
    const db = createDb();
    addEvent(db, { kind: 'ci_red', cardId: null, ts: '2026-12-10T10:00:00.000Z', payload: { branch: 'dev' } });
    addEvent(db, { kind: 'ci_green', cardId: null, ts: '2026-12-10T10:10:00.000Z', payload: { branch: 'dev' } });
    addEvent(db, { kind: 'ci_red', cardId: null, ts: '2026-12-11T10:00:00.000Z', payload: { branch: 'main' } });
    addEvent(db, { kind: 'ci_green', cardId: null, ts: '2026-12-11T10:05:00.000Z', payload: { branch: 'main' } });
    const result = queryMetric(db, 'ci_red', WINDOW);
    expect(result.value).toBeCloseTo(0.5);
    expect(result.n).toBe(2);
    expect(result.mttr.value).toBeCloseTo(7.5);
    expect(result.mttr.n).toBe(2);
  });

  it('agent_churn: (fail+respawn+ttl) на 10 карточек', () => {
    const db = createDb();
    addEvent(db, { kind: 'agent_fail', cardId: 'k1' });
    addEvent(db, { kind: 'agent_respawn', cardId: 'k1' });
    addEvent(db, { kind: 'agent_ttl', cardId: 'k2' });
    addEvent(db, { kind: 'started', cardId: 'k3' });
    const result = queryMetric(db, 'agent_churn', WINDOW);
    expect(result.value).toBeCloseTo(10); // (2 + 1 + 0) / 3 * 10
    expect(result.n).toBe(3);
  });

  it('start_lag: от spawn_assigned до первого stage, медиана по карточкам', () => {
    const db = createDb();
    addEvent(db, { kind: 'spawn_assigned', cardId: 'k1', ts: '2026-12-10T10:00:00.000Z' });
    addEvent(db, { kind: 'stage', cardId: 'k1', ts: '2026-12-10T10:02:00.000Z' });
    addEvent(db, { kind: 'spawn_assigned', cardId: 'k1', ts: '2026-12-10T11:00:00.000Z' });
    addEvent(db, { kind: 'stage', cardId: 'k1', ts: '2026-12-10T11:00:00.000Z' });
    addEvent(db, { kind: 'spawn_assigned', cardId: 'k2', ts: '2026-12-10T10:00:00.000Z' });
    addEvent(db, { kind: 'stage', cardId: 'k2', ts: '2026-12-10T10:01:00.000Z' });
    const result = queryMetric(db, 'start_lag', WINDOW);
    // k1: среднее (2 + 0) / 2 = 1 мин, k2: 1 мин -> медиана 1
    expect(result.value).toBeCloseTo(1);
    expect(result.n).toBe(2);
  });

  it('queue_time: минуты в review/testing/pre_release по enter/leave', () => {
    const db = createDb();
    addEvent(db, { kind: 'column_enter', cardId: 'k1', ts: '2026-12-10T10:00:00.000Z', payload: { from: 'in_progress', to: 'review' } });
    addEvent(db, { kind: 'column_leave', cardId: 'k1', ts: '2026-12-10T10:05:00.000Z', payload: { from: 'review', to: 'in_progress' } });
    addEvent(db, { kind: 'column_enter', cardId: 'k1', ts: '2026-12-10T10:05:00.000Z', payload: { from: 'in_progress', to: 'testing' } });
    addEvent(db, { kind: 'column_leave', cardId: 'k1', ts: '2026-12-10T10:10:00.000Z', payload: { from: 'testing', to: 'done' } });
    addEvent(db, { kind: 'column_enter', cardId: 'k2', ts: '2026-12-10T10:00:00.000Z', payload: { from: 'todo', to: 'pre_release' } });
    addEvent(db, { kind: 'column_leave', cardId: 'k2', ts: '2026-12-10T10:02:00.000Z', payload: { from: 'pre_release', to: 'done' } });
    const result = queryMetric(db, 'queue_time', WINDOW);
    expect(result.value).toBeCloseTo(6); // медиана из [10, 2]
    expect(result.n).toBe(2);
  });

  it('provider_errors: ошибки провайдера на карточку', () => {
    const db = createDb();
    addEvent(db, { kind: 'provider_error', cardId: 'k1' });
    addEvent(db, { kind: 'provider_error', cardId: 'k1' });
    addEvent(db, { kind: 'started', cardId: 'k2' });
    addEvent(db, { kind: 'provider_error', cardId: 'k3' });
    const result = queryMetric(db, 'provider_errors', WINDOW);
    expect(result.value).toBeCloseTo(1);
    expect(result.n).toBe(3);
  });

  it('неизвестная метрика - ошибка, а не тихий null', () => {
    expect(() => queryMetric(createDb(), 'no_such_metric', WINDOW)).toThrow(/неизвестная метрика/);
  });
});

describe('arm: hash(cardId+expId) % 2', () => {
  it('детерминирована и всегда A или B', () => {
    const context = { cardId: 'k4739', expId: 'exp1' };
    expect(armOf(context)).toBe(armOf(context));
    expect([ARM_A, ARM_B]).toContain(armOf(context));
  });

  it('cardType не входит в назначение: тип карточки руку не меняет', () => {
    const base = { cardId: 'k4739', expId: 'exp1' };
    expect(armOf({ ...base, cardType: 'bug' })).toBe(armOf(base));
    expect(armOf({ ...base, cardType: 'feat' })).toBe(armOf(base));
  });

  it('armBalance: перекос рук по типам - диагностика', () => {
    const assignments = [
      ...Array.from({ length: 200 }, (_, index) => ({ cardId: 'k' + index, expId: 'exp1', cardType: 'feat' })),
      ...Array.from({ length: 200 }, (_, index) => ({ cardId: 'b' + index, expId: 'exp1', cardType: 'bug' })),
    ];
    const balance = armBalance(assignments);
    expect(balance.total).toBe(400);
    expect(Object.keys(balance.byType).sort()).toEqual(['bug', 'feat']);
    expect(balance.maxSkew).toBeLessThan(0.15);
  });

  it('без cardId/expId - ошибка', () => {
    expect(() => armOf({ cardId: '', expId: 'exp1' })).toThrow(/cardId/);
    expect(() => armOf({ cardId: 'k1' })).toThrow(/expId/);
  });
});

describe('bootstrap: CI эффекта по карточкам', () => {
  it('ясное разделение рук: CI не пересекает 0 в нужную сторону', () => {
    const up = effectBootstrap(cards(15, 0.5), cards(15, 0.1), { direction: 'up', reps: 300, seed: 1 });
    expect(up.effect).toBeCloseTo(-0.4);
    expect(up.ci[1]).toBeLessThan(0);
    expect(up.pPositive).toBe(0);

    const down = effectBootstrap(cards(15, 0.5), cards(15, 0.1), { direction: 'down', reps: 300, seed: 1 });
    expect(down.effect).toBeCloseTo(0.4);
    expect(down.ci[0]).toBeGreaterThan(0);
    expect(down.pPositive).toBe(1);
  });

  it('пустая рука - null, а не ноль', () => {
    const empty = effectBootstrap([], cards(5, 1));
    expect(empty.effect).toBeNull();
    expect(empty.ci).toEqual([null, null]);
  });

  it('воспроизводим по seed', () => {
    const left = effectBootstrap(cards(10, (i) => i % 2), cards(10, (i) => (i + 1) % 2), { seed: 42, reps: 200 });
    const right = effectBootstrap(cards(10, (i) => i % 2), cards(10, (i) => (i + 1) % 2), { seed: 42, reps: 200 });
    expect(left.ci).toEqual(right.ci);
  });

  it('clusterBootstrap: n - число карточек, а не строк', () => {
    const result = clusterBootstrap([
      { cardId: 'k1', value: 1 }, { cardId: 'k1', value: 3 }, { cardId: 'k2', value: 2 },
    ], { reps: 100, seed: 1 });
    expect(result.n).toBe(2);
    expect(result.value).toBe(2);
  });
});

describe('evaluate: adopt | revert | extend | set-aside по зафиксированному правилу', () => {
  const experiment = { id: 'exp1', metric: 'rework_rate', direction: 'up', thresholdPct: 20, nStopCards: 15, nStopEvents: 50 };

  it('adopt: CI не пересекает 0 и порог достигнут', () => {
    const result = evaluateExperiment({ experiment, armA: cards(15, 0), armB: cards(15, 1), reps: 300, seed: 1 });
    expect(result.decision).toBe('adopt');
    expect(result.ci[0]).toBeGreaterThan(0);
  });

  it('revert: B хуже, CI не пересекает 0 в обратную сторону', () => {
    const result = evaluateExperiment({ experiment, armA: cards(15, 1), armB: cards(15, 0), reps: 300, seed: 1 });
    expect(result.decision).toBe('revert');
    expect(result.ci[1]).toBeLessThan(0);
  });

  it('extend: n_stop не достигнут', () => {
    const result = evaluateExperiment({ experiment, armA: cards(5, 0), armB: cards(5, 1), reps: 200, seed: 1 });
    expect(result.decision).toBe('extend');
    expect(result.reason).toMatch(/n_stop/);
  });

  it('extend: CI пересекает 0', () => {
    const mixed = (offset) => cards(20, (index) => (index + offset) % 2);
    const result = evaluateExperiment({
      experiment, armA: mixed(0), armB: mixed(1), reps: 400, seed: 1, killCriterion: 0,
    });
    expect(result.ci[0]).toBeLessThan(0);
    expect(result.ci[1]).toBeGreaterThan(0);
    expect(result.decision).toBe('extend');
    expect(result.reason).toMatch(/пересекает 0/);
  });

  it('revert: kill-критерий останавливает бесполезный прогон', () => {
    const mixed = (offset) => cards(20, (index) => (index + offset) % 2);
    const result = evaluateExperiment({
      experiment, armA: mixed(0), armB: mixed(1), reps: 400, seed: 1, killCriterion: 0.95,
    });
    expect(result.decision).toBe('revert');
    expect(result.reason).toMatch(/kill/);
  });

  it('extend: положительный CI, но порог не достигнут', () => {
    const result = evaluateExperiment({
      experiment: { ...experiment, thresholdPct: 50 },
      armA: cards(15, 1), armB: cards(15, 1.1), reps: 200, seed: 1,
    });
    expect(result.ci[0]).toBeGreaterThan(0);
    expect(result.decision).toBe('extend');
    expect(result.reason).toMatch(/порог/);
  });

  it('set-aside: нет данных одной из рук', () => {
    const result = evaluateExperiment({ experiment, armA: cards(15, 1), armB: [] });
    expect(result.decision).toBe('set_aside');
  });

  it('applyDecision переносит решение в статус эксперимента', () => {
    expect(applyDecision({ id: 'exp1' }, { decision: 'adopt', effect: 0.3 }).status).toBe('adopted');
    expect(applyDecision({ id: 'exp1' }, { decision: 'revert' }).status).toBe('reverted');
    expect(applyDecision({ id: 'exp1' }, { decision: 'extend' }).status).toBe('extended');
    expect(() => applyDecision({ id: 'exp1' }, { decision: 'nope' })).toThrow(/решение/);
  });
});

describe('effective settings: рука на карточку поверх глобальной настройки', () => {
  const experiment = {
    id: 'exp1',
    flagKey: 'brief.injectLimit',
    status: 'running',
    decisionRule: { armValues: { A: 'ids', B: 'full' } },
  };
  const settings = { 'brief.injectLimit': 'ids' };
  const cardIn = (arm) => {
    for (let index = 1; index <= 500; index += 1) {
      const cardId = 'k' + index;
      if (armOf({ cardId, expId: 'exp1' }) === arm) return cardId;
    }
    throw new Error('не нашлась карточка руки ' + arm);
  };

  it('карточка руки B получает значение эксперимента, руки A - глобальное', () => {
    expect(effectiveSetting('brief.injectLimit', { settings, experiments: [experiment], cardId: cardIn(ARM_B) })).toBe('full');
    expect(effectiveSetting('brief.injectLimit', { settings, experiments: [experiment], cardId: cardIn(ARM_A) })).toBe('ids');
  });

  it('провал A/B откатывает флаг: после revert рука B больше не действует', () => {
    const cardId = cardIn(ARM_B);
    const running = { settings, experiments: [experiment], cardId };
    expect(effectiveSetting('brief.injectLimit', running)).toBe('full');
    const reverted = { ...experiment, status: 'reverted' };
    expect(effectiveSetting('brief.injectLimit', { settings, experiments: [reverted], cardId })).toBe('ids');
  });

  it('два running-эксперимента применяются к своим ключам, не-running игнорируются', () => {
    const second = { id: 'exp2', flagKey: 'review.wipLimit', status: 'running', decisionRule: { armValues: { A: 3, B: 1 } } };
    // Рука зависит от expId: нужна карточка, которая попала в B обоих экспериментов.
    let cardId = null;
    for (let index = 1; index <= 500 && !cardId; index += 1) {
      if (armOf({ cardId: 'k' + index, expId: 'exp1' }) === ARM_B && armOf({ cardId: 'k' + index, expId: 'exp2' }) === ARM_B) cardId = 'k' + index;
    }
    expect(cardId).not.toBeNull();
    const effective = effectiveSettings({
      settings: { 'brief.injectLimit': 'ids', 'review.wipLimit': 3 },
      experiments: [experiment, second, { ...experiment, id: 'exp3', flagKey: 'slice.maxFiles', status: 'adopted', decisionRule: { armValues: { B: 3 } } }],
      cardId,
    });
    expect(effective['brief.injectLimit']).toBe('full');
    expect(effective['review.wipLimit']).toBe(1);
    expect(effective['slice.maxFiles']).toBeUndefined();
  });

  it('эксперимент из репозитория (snake_case) применяется по flag_key', () => {
    const fromDb = {
      id: 'exp1',
      flag_key: 'brief.injectLimit',
      status: 'running',
      decision_rule_json: JSON.stringify({ arm_values: { A: 'ids', B: 'full' } }),
    };
    expect(effectiveSetting('brief.injectLimit', { settings, experiments: [fromDb], cardId: cardIn(ARM_B) })).toBe('full');
    expect(effectiveSetting('brief.injectLimit', { settings, experiments: [fromDb], cardId: cardIn(ARM_A) })).toBe('ids');
  });

  it('running-эксперимент без flagKey - ошибка, а не тихий пропуск', () => {
    expect(() => effectiveSettings({
      settings,
      experiments: [{ id: 'exp1', status: 'running', decisionRule: { armValues: { B: 'full' } } }],
      cardId: 'k1',
    })).toThrow(/flagKey/);
  });

  it('armValues читаются и из snake_case JSON-строки БД', () => {
    expect(experimentArmValues({ decision_rule_json: JSON.stringify({ arm_values: { A: 15, B: 10 } }) }))
      .toEqual({ A: 15, B: 10 });
  });

  it('rulesVersion: стабильный короткий хэш эффективных значений', () => {
    const version = rulesVersion({ a: 1, b: 'x' });
    expect(version).toMatch(/^[0-9a-f]{16}$/);
    expect(rulesVersion({ b: 'x', a: 1 })).toBe(version);
    expect(rulesVersion({ a: 1, b: 'y' })).not.toBe(version);
  });

  it('без cardId - ошибка', () => {
    expect(() => effectiveSettings({ settings, experiments: [experiment] })).toThrow(/cardId/);
  });

  it('кривые входы отклоняются, decisionRule строкой разбирается, пустые эксперименты пропускаются', () => {
    expect(() => effectiveSettings({ settings: 'нет', cardId: 'k1' })).toThrow(/settings/);
    expect(() => effectiveSettings({ settings: {}, experiments: 'нет', cardId: 'k1' })).toThrow(/experiments/);
    expect(() => effectiveSetting('  ', { settings, cardId: 'k1' })).toThrow(/key/);

    const ruleAsString = { ...experiment, decisionRule: JSON.stringify({ armValues: { A: 'ids', B: 'full' } }) };
    expect(effectiveSetting('brief.injectLimit', { settings, experiments: [ruleAsString], cardId: cardIn(ARM_B) })).toBe('full');

    const withoutId = { flagKey: 'brief.injectLimit', status: 'running', decisionRule: { armValues: { B: 'full' } } };
    const onlyA = { ...experiment, id: 'exp9', decisionRule: { armValues: { A: 'ids' } } };
    expect(effectiveSettings({ settings, experiments: [withoutId, onlyA], cardId: cardIn(ARM_B) })['brief.injectLimit']).toBe('ids');
  });
});

describe('pain: value x weight x (1 + uncertainty)', () => {
  it('неопределённость - относительная полуширина CI', () => {
    expect(uncertaintyOf({ value: 0.4, ci: [0.2, 0.6] })).toBeCloseTo(0.5);
    expect(painOf({ value: 0.4, ci: [0.2, 0.6], n: 10 }, 2)).toBeCloseTo(1.2);
  });

  it('нет данных - нет боли (set-aside, не ноль)', () => {
    expect(painOf({ value: null, ci: [null, null] }, 1)).toBeNull();
  });

  it('веса: дефолты O.6 переопределяются настройкой, guard_hits[rule] берёт базовый вес', () => {
    const weights = painWeights({ 'experiments.painWeights': { rework_rate: 3 } });
    expect(weights.rework_rate).toBe(3);
    expect(weights.integrate_refusal_rate).toBe(1);
    expect(weightFor('guard_hits[commit-msg]', weights)).toBe(1);
    expect(weightFor('custom_metric', weights)).toBe(1);
  });

  it('валидация: нет данных - единица неопределённости, отрицательный вес - отказ', () => {
    expect(uncertaintyOf({ value: Number.NaN, ci: [0, 1] })).toBe(1);
    expect(uncertaintyOf({ value: 1 })).toBe(1);
    expect(() => painOf({ value: 1, ci: [0, 2] }, -1)).toThrow(/weight/);
    const fromRepo = painWeights({ get: (key, fallback) => (key === 'experiments.painWeights' ? { rework_rate: 5 } : fallback) });
    expect(fromRepo.rework_rate).toBe(5);
  });

  it('rankPain: по убыванию боли, метрики без данных выброшены', () => {
    const ranked = rankPain({
      low: { value: 0.1, ci: [0.05, 0.15], n: 5 },
      high: { value: 0.8, ci: [0.7, 0.9], n: 5 },
      empty: { value: null, ci: [null, null], n: 0 },
    }, { weights: { low: 1, high: 1 } });
    expect(ranked.map((entry) => entry.metric)).toEqual(['high', 'low']);
    expect(ranked[0].pain).toBeGreaterThan(ranked[1].pain);
  });
});

describe('bandit: Thompson sampling и maxConcurrent', () => {
  const build = () => {
    const bandit = createBandit({ rng: seededRng(7) });
    for (let index = 0; index < 10; index += 1) bandit.observe('good', { effect: 2 });
    for (let index = 0; index < 10; index += 1) bandit.observe('bad', { effect: -1 });
    return bandit;
  };

  it('ожидаемый score больше у рычага с лучшим постериором', () => {
    const bandit = build();
    expect(bandit.expectedScore('good')).toBeGreaterThan(bandit.expectedScore('bad'));
    expect(bandit.expectedScore('good')).toBeGreaterThan(0);
  });

  it('стоимость делит score', () => {
    const cheap = createBandit();
    cheap.observe('lever', { effect: 2, cost: 1 });
    const expensive = createBandit();
    expensive.observe('lever', { effect: 2, cost: 4 });
    expect(expensive.expectedScore('lever')).toBeCloseTo(cheap.expectedScore('lever') / 4);
  });

  it('Thompson выбирает лучший рычаг в большинстве прогонов', () => {
    const bandit = build();
    let good = 0;
    for (let draw = 0; draw < 100; draw += 1) {
      if (bandit.choose({ maxConcurrent: 1, leverIds: ['good', 'bad'] })[0] === 'good') good += 1;
    }
    expect(good).toBeGreaterThan(70);
  });

  it('не более maxConcurrent рычагов одновременно', () => {
    const bandit = createBandit({ rng: seededRng(3) });
    bandit.observe('a', { effect: 1 });
    bandit.observe('b', { effect: 0.5 });
    bandit.observe('c', { effect: 0.2 });
    expect(new Set(bandit.choose({ maxConcurrent: 2 })).size).toBe(2);
  });

  it('валидация: effect числом, приоры положительные', () => {
    const bandit = createBandit();
    expect(() => bandit.observe('a', { effect: Number.NaN })).toThrow(/effect/);
    expect(() => createBandit({ priors: { sigma: 0 } })).toThrow(/sigma/);
  });

  it('валидация: rng, приор mu, id рычага и maxConcurrent', () => {
    expect(() => createBandit({ rng: 1 })).toThrow(/rng/);
    expect(() => createBandit({ priors: { mu: Number.NaN } })).toThrow(/mu/);
    const bandit = createBandit();
    expect(() => bandit.observe('', { effect: 1 })).toThrow(/leverId/);
    expect(() => bandit.choose({ maxConcurrent: 0 })).toThrow(/maxConcurrent/);
    expect(bandit.choose({ maxConcurrent: 2 })).toEqual([]);
  });
});

describe('сквозной сценарий: событие -> рука -> bootstrap -> решение', () => {
  it('данные руки из events дают adopt, провал откатывает флаг', () => {
    const db = createDb();
    const expId = 'exp1';
    const flag = 'brief.injectLimit';
    // 30 карточек на руку: в A возврат у половины, в B - у десятой части (B лучше).
    for (let index = 1; index <= 60; index += 1) {
      const cardId = 'k' + index;
      const arm = armOf({ cardId, expId });
      addEvent(db, { kind: 'ready_for_accept', cardId, expId, arm });
      const returnRate = arm === ARM_A ? 0.5 : 0.1;
      if ((index % 10) / 10 < returnRate) addEvent(db, { kind: 'review_return', cardId, expId, arm });
    }
    const armASamples = queryMetric(db, 'rework_rate', { ...WINDOW, expId, arm: ARM_A }).samples;
    const armBSamples = queryMetric(db, 'rework_rate', { ...WINDOW, expId, arm: ARM_B }).samples;
    expect(armASamples.length).toBeGreaterThan(10);
    expect(armBSamples.length).toBeGreaterThan(10);

    const experiment = {
      id: expId, flagKey: flag, metric: 'rework_rate', direction: 'down',
      thresholdPct: 20, nStopCards: 15, nStopEvents: 50,
      decisionRule: { armValues: { A: 'ids', B: 'full' } },
    };
    const evaluation = evaluateExperiment({ experiment, armA: armASamples, armB: armBSamples, reps: 500, seed: 1 });
    expect(evaluation.decision).toBe('adopt');
    expect(evaluation.effect).toBeGreaterThan(0);
    expect(evaluation.ci[0]).toBeGreaterThan(0);

    const adopted = applyDecision(experiment, evaluation);
    expect(adopted.status).toBe('adopted');
    // accepted flag: глобальная настройка обновлена до B, effective возвращает B всем.
    expect(effectiveSetting(flag, { settings: { [flag]: 'full' }, experiments: [adopted], cardId: 'k1' })).toBe('full');

    // Провал A/B: B хуже, решение revert -> рука B больше не действует.
    const failed = evaluateExperiment({
      experiment: { ...experiment, direction: 'up' },
      armA: armASamples, armB: armBSamples, reps: 500, seed: 1,
    });
    expect(failed.decision).toBe('revert');
    const reverted = applyDecision(experiment, failed);
    expect(reverted.status).toBe('reverted');
    expect(effectiveSetting(flag, { settings: { [flag]: 'ids' }, experiments: [reverted], cardId: 'k1' })).toBe('ids');
  });
});
