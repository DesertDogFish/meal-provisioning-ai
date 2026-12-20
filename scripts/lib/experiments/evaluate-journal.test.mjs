// k5055: решение evaluate переносится в журнал experiments.jsonl - одна строка на решение,
// повтор идемпотентен, ошибка журнала не теряет решение.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import { applyDecision, evaluateExperiment } from '../../../dsh-orchestrator/lib/experiments/evaluate.mjs';
import { readJournal } from '../../../dsh-orchestrator/lib/experiments/journal.mjs';

const CLI = fileURLToPath(new URL('../../../dsh-orchestrator/lib/cli/experiments-report.mjs', import.meta.url));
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
const cards = (count, value) => Array.from({ length: count }, (_, index) => ({ cardId: 'k' + (index + 1), value }));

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

/** adopt: B лучше A на 50% при CI, целиком положительном. */
const adoptEvaluation = () => evaluateExperiment({ experiment: experiment(), armA: cards(15, 1), armB: cards(15, 1.5), reps: 200, seed: 1 });

describe('evaluate -> журнал: решение пишется строкой', () => {
  it('adopt пишет одну строку со всеми полями решения', () => {
    const file = journalOf();
    const evaluation = adoptEvaluation();
    expect(evaluation.decision).toBe('adopt');

    const applied = applyDecision(experiment(), evaluation, { file, at: AT });
    expect(applied.status).toBe('adopted');
    expect(applied.journal).toEqual({ status: 'written', id: 'exp-journal' });

    const { records, errors } = readJournal({ file });
    expect(errors).toEqual([]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      id: 'exp-journal',
      ruleId: 'review.wipLimit',
      decision: 'adopt',
      effectPct: evaluation.effectPct,
      ci: evaluation.ciPct,
      nCards: 30,
      nEvents: 30,
      startedAt: START,
      stoppedAt: AT,
      reason: evaluation.reason,
    });
  });

  it('set-aside пишет stoppedAt и null вместо дырявого CI', () => {
    const file = journalOf();
    const evaluation = evaluateExperiment({ experiment: experiment(), armA: cards(15, 1), armB: [] });
    expect(evaluation.decision).toBe('set_aside');
    expect(evaluation.ciPct).toEqual([null, null]);

    applyDecision(experiment(), evaluation, { file, at: AT });
    const [record] = readJournal({ file }).records;
    expect(record).toMatchObject({ decision: 'set_aside', effectPct: null, ci: null, stoppedAt: AT });
  });

  it('extend без stoppedAt не пишет: идущий эксперимент не занимает id', () => {
    const file = journalOf();
    const evaluation = evaluateExperiment({ experiment: experiment(), armA: cards(5, 1), armB: cards(5, 1.5), reps: 200, seed: 1 });
    expect(evaluation.decision).toBe('extend');

    const applied = applyDecision(experiment(), evaluation, { file, at: AT });
    expect(applied.journal.status).toBe('skipped');
    expect(fs.existsSync(file)).toBe(false);
    expect(readJournal({ file }).records).toEqual([]);
  });
});

describe('идемпотентность по id', () => {
  it('повтор того же решения не дублирует строку', () => {
    const file = journalOf();
    const evaluation = adoptEvaluation();
    applyDecision(experiment(), evaluation, { file, at: AT });
    const repeated = applyDecision(experiment(), evaluation, { file, at: AT });

    expect(repeated.status).toBe('adopted');
    expect(repeated.journal).toEqual({ status: 'already', id: 'exp-journal' });
    expect(repeated.warning).toBeUndefined();
    expect(readJournal({ file }).records).toHaveLength(1);
  });
});

describe('ошибка журнала не теряет решение', () => {
  it('недоступный журнал -> решение возвращено с warning', () => {
    const dir = tempDir();
    const blocked = path.join(dir, 'blocked');
    fs.writeFileSync(blocked, 'файл, а не каталог', 'utf8');
    const file = path.join(blocked, 'experiments.jsonl');

    const applied = applyDecision(experiment(), adoptEvaluation(), { file, at: AT });
    expect(applied.status).toBe('adopted');
    expect(applied.result.decision).toBe('adopt');
    expect(applied.journal).toMatchObject({ status: 'failed', id: 'exp-journal' });
    expect(applied.warning).toMatch(/журнал не записан/);
    expect(applied.warning).toMatch(/решение adopt сохранено/);
  });
});

describe('отчёт видит запись журнала', () => {
  it('experiments-report.mjs --json показывает принятое решение', () => {
    const file = journalOf();
    applyDecision(experiment(), adoptEvaluation(), { file, at: AT });

    const run = spawnSync(process.execPath, [CLI, '--file', file, '--json'], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    const report = JSON.parse(run.stdout);
    expect(report.summary).toMatchObject({ total: 1, adopted: 1, errors: 0, adoptedEffectPct: 50 });
    expect(report.records).toHaveLength(1);
    expect(report.records[0]).toMatchObject({ id: 'exp-journal', ruleId: 'review.wipLimit', decision: 'adopt' });
  });
});
