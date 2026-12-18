// Оценка A/B-эксперимента на node:test - порт кейсов evaluate из
// scripts/lib/experiments/experiments.test.mjs и scripts/lib/experiments/evaluate-journal.test.mjs:
// bootstrap эффекта по рукам, решение adopt|revert|extend|set-aside и перенос решения в журнал.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { applyDecision, effectBootstrap, evaluateExperiment } from './evaluate.mjs';
import { readJournal, summary } from './journal.mjs';
import { clusterValues } from './stats.mjs';

const AT = '2026-12-18T10:00:00.000Z';
const START = '2026-12-01T00:00:00.000Z';
const dirs = [];

const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evaluate-journal-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const journalOf = () => path.join(tempDir(), 'tasks', 'experiments.jsonl');
const cards = (count, value) => Array.from({ length: count }, (_, index) => ({
  cardId: 'k' + (index + 1),
  value: typeof value === 'function' ? value(index) : value,
}));
const closeTo = (actual, expected) => assert.ok(
  Math.abs(actual - expected) < 1e-9,
  'ожидалось ' + expected + ', получено ' + actual,
);

describe('bootstrap: CI эффекта по карточкам', () => {
  it('ясное разделение рук: CI не пересекает 0 в нужную сторону', () => {
    const up = effectBootstrap(cards(15, 0.5), cards(15, 0.1), { direction: 'up', reps: 300, seed: 1 });
    closeTo(up.effect, -0.4);
    assert.ok(up.ci[1] < 0);
    assert.equal(up.pPositive, 0);

    const down = effectBootstrap(cards(15, 0.5), cards(15, 0.1), { direction: 'down', reps: 300, seed: 1 });
    closeTo(down.effect, 0.4);
    assert.ok(down.ci[0] > 0);
    assert.equal(down.pPositive, 1);
  });

  it('пустая рука - null, а не ноль', () => {
    const empty = effectBootstrap([], cards(5, 1));
    assert.equal(empty.effect, null);
    assert.deepEqual(empty.ci, [null, null]);
  });

  it('воспроизводим по seed', () => {
    const left = effectBootstrap(cards(10, (i) => i % 2), cards(10, (i) => (i + 1) % 2), { seed: 42, reps: 200 });
    const right = effectBootstrap(cards(10, (i) => i % 2), cards(10, (i) => (i + 1) % 2), { seed: 42, reps: 200 });
    assert.deepEqual(left.ci, right.ci);
  });

  it('кластеризация: n - число карточек, а не строк', () => {
    // clusterBootstrap остаётся в scripts/lib/metrics/queries.mjs; его кейс проверяет
    // здесь ту часть, которую пакет перенёс: свёртку замеров карточки.
    const clusters = clusterValues([
      { cardId: 'k1', value: 1 }, { cardId: 'k1', value: 3 }, { cardId: 'k2', value: 2 },
    ]);
    assert.equal(clusters.length, 2);
    assert.equal(clusters.reduce((sum, value) => sum + value, 0) / clusters.length, 2);
  });
});

describe('evaluate: adopt | revert | extend | set-aside по зафиксированному правилу', () => {
  const experiment = { id: 'exp1', metric: 'rework_rate', direction: 'up', thresholdPct: 20, nStopCards: 15, nStopEvents: 50 };

  it('adopt: CI не пересекает 0 и порог достигнут', () => {
    const result = evaluateExperiment({ experiment, armA: cards(15, 0), armB: cards(15, 1), reps: 300, seed: 1 });
    assert.equal(result.decision, 'adopt');
    assert.ok(result.ci[0] > 0);
  });

  it('revert: B хуже, CI не пересекает 0 в обратную сторону', () => {
    const result = evaluateExperiment({ experiment, armA: cards(15, 1), armB: cards(15, 0), reps: 300, seed: 1 });
    assert.equal(result.decision, 'revert');
    assert.ok(result.ci[1] < 0);
  });

  it('extend: n_stop не достигнут', () => {
    const result = evaluateExperiment({ experiment, armA: cards(5, 0), armB: cards(5, 1), reps: 200, seed: 1 });
    assert.equal(result.decision, 'extend');
    assert.match(result.reason, /n_stop/);
  });

  it('extend: CI пересекает 0', () => {
    const mixed = (offset) => cards(20, (index) => (index + offset) % 2);
    const result = evaluateExperiment({
      experiment, armA: mixed(0), armB: mixed(1), reps: 400, seed: 1, killCriterion: 0,
    });
    assert.ok(result.ci[0] < 0);
    assert.ok(result.ci[1] > 0);
    assert.equal(result.decision, 'extend');
    assert.match(result.reason, /пересекает 0/);
  });

  it('revert: kill-критерий останавливает бесполезный прогон', () => {
    const mixed = (offset) => cards(20, (index) => (index + offset) % 2);
    const result = evaluateExperiment({
      experiment, armA: mixed(0), armB: mixed(1), reps: 400, seed: 1, killCriterion: 0.95,
    });
    assert.equal(result.decision, 'revert');
    assert.match(result.reason, /kill/);
  });

  it('extend: положительный CI, но порог не достигнут', () => {
    const result = evaluateExperiment({
      experiment: { ...experiment, thresholdPct: 50 },
      armA: cards(15, 1), armB: cards(15, 1.1), reps: 200, seed: 1,
    });
    assert.ok(result.ci[0] > 0);
    assert.equal(result.decision, 'extend');
    assert.match(result.reason, /порог/);
  });

  it('set-aside: нет данных одной из рук', () => {
    const result = evaluateExperiment({ experiment, armA: cards(15, 1), armB: [] });
    assert.equal(result.decision, 'set_aside');
  });

  it('applyDecision переносит решение в статус эксперимента', () => {
    // Журнал - во временном каталоге: кейс не пишет в tasks/experiments.jsonl репозитория.
    const file = journalOf();
    assert.equal(applyDecision({ id: 'exp1' }, { decision: 'adopt', effect: 0.3 }, { file }).status, 'adopted');
    assert.equal(applyDecision({ id: 'exp1' }, { decision: 'revert' }, { file }).status, 'reverted');
    assert.equal(applyDecision({ id: 'exp1' }, { decision: 'extend' }, { file }).status, 'extended');
    assert.throws(() => applyDecision({ id: 'exp1' }, { decision: 'nope' }), /решение/);
  });
});

const experiment = (overrides = {}) => ({
  id: 'exp-journal',
  ruleId: 'review.wipLimit',
  flagKey: 'review.wipLimit',
  metric: 'rework_rate',
  direction: 'up',
  thresholdPct: 20,
  nStopCards: 15,
  nStopEvents: 50,
  startedAt: START,
  ...overrides,
});

// adopt: B лучше A на 50% при CI, целиком положительном.
const adoptEvaluation = () => evaluateExperiment({ experiment: experiment(), armA: cards(15, 1), armB: cards(15, 1.5), reps: 200, seed: 1 });

describe('evaluate -> журнал: решение пишется строкой', () => {
  it('adopt пишет одну строку со всеми полями решения', () => {
    const file = journalOf();
    const evaluation = adoptEvaluation();
    assert.equal(evaluation.decision, 'adopt');

    const applied = applyDecision(experiment(), evaluation, { file, at: AT });
    assert.equal(applied.status, 'adopted');
    assert.deepEqual(applied.journal, { status: 'written', id: 'exp-journal' });

    const { records, errors } = readJournal({ file });
    assert.deepEqual(errors, []);
    assert.equal(records.length, 1);
    const record = records[0];
    assert.deepEqual(
      {
        id: record.id, ruleId: record.ruleId, decision: record.decision, effectPct: record.effectPct,
        ci: record.ci, nCards: record.nCards, nEvents: record.nEvents, startedAt: record.startedAt,
        stoppedAt: record.stoppedAt, reason: record.reason,
      },
      {
        id: 'exp-journal', ruleId: 'review.wipLimit', decision: 'adopt', effectPct: evaluation.effectPct,
        ci: evaluation.ciPct, nCards: 30, nEvents: 30, startedAt: START, stoppedAt: AT, reason: evaluation.reason,
      },
    );
  });

  it('set-aside пишет stoppedAt и null вместо дырявого CI', () => {
    const file = journalOf();
    const evaluation = evaluateExperiment({ experiment: experiment(), armA: cards(15, 1), armB: [] });
    assert.equal(evaluation.decision, 'set_aside');
    assert.deepEqual(evaluation.ciPct, [null, null]);

    applyDecision(experiment(), evaluation, { file, at: AT });
    const [record] = readJournal({ file }).records;
    assert.deepEqual(
      { decision: record.decision, effectPct: record.effectPct, ci: record.ci, stoppedAt: record.stoppedAt },
      { decision: 'set_aside', effectPct: null, ci: null, stoppedAt: AT },
    );
  });

  it('extend без stoppedAt не пишет: идущий эксперимент не занимает id', () => {
    const file = journalOf();
    const evaluation = evaluateExperiment({ experiment: experiment(), armA: cards(5, 1), armB: cards(5, 1.5), reps: 200, seed: 1 });
    assert.equal(evaluation.decision, 'extend');

    const applied = applyDecision(experiment(), evaluation, { file, at: AT });
    assert.equal(applied.journal.status, 'skipped');
    assert.equal(fs.existsSync(file), false);
    assert.deepEqual(readJournal({ file }).records, []);
  });
});

describe('идемпотентность по id', () => {
  it('повтор того же решения не дублирует строку', () => {
    const file = journalOf();
    const evaluation = adoptEvaluation();
    applyDecision(experiment(), evaluation, { file, at: AT });
    const repeated = applyDecision(experiment(), evaluation, { file, at: AT });

    assert.equal(repeated.status, 'adopted');
    assert.deepEqual(repeated.journal, { status: 'already', id: 'exp-journal' });
    assert.equal(repeated.warning, undefined);
    assert.equal(readJournal({ file }).records.length, 1);
  });
});

describe('ошибка журнала не теряет решение', () => {
  it('недоступный журнал -> решение возвращено с warning', () => {
    const dir = tempDir();
    const blocked = path.join(dir, 'blocked');
    fs.writeFileSync(blocked, 'файл, а не каталог', 'utf8');
    const file = path.join(blocked, 'experiments.jsonl');

    const applied = applyDecision(experiment(), adoptEvaluation(), { file, at: AT });
    assert.equal(applied.status, 'adopted');
    assert.equal(applied.result.decision, 'adopt');
    assert.deepEqual({ status: applied.journal.status, id: applied.journal.id }, { status: 'failed', id: 'exp-journal' });
    assert.match(applied.warning, /журнал не записан/);
    assert.match(applied.warning, /решение adopt сохранено/);
  });
});

describe('отчёт видит запись журнала', () => {
  it('сводка показывает принятое решение', () => {
    // CLI experiments-report.mjs остаётся в основном репозитории: проверяются его данные.
    const file = journalOf();
    applyDecision(experiment(), adoptEvaluation(), { file, at: AT });

    const result = summary({ file });
    assert.deepEqual(
      { total: result.total, adopted: result.adopted, errors: result.errors, adoptedEffectPct: result.adoptedEffectPct },
      { total: 1, adopted: 1, errors: 0, adoptedEffectPct: 50 },
    );
    const { records } = readJournal({ file });
    assert.equal(records.length, 1);
    assert.deepEqual({ id: records[0].id, ruleId: records[0].ruleId, decision: records[0].decision },
      { id: 'exp-journal', ruleId: 'review.wipLimit', decision: 'adopt' });
  });
});
