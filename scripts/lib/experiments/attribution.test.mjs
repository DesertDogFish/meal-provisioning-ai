// k5680: атрибуция A/B в события - хелпер attributionContext и живые писатели.
//
// Проверяем не форму вызова, а данные в БД: после реального перехода флоу и спавна
// в events лежат exp_id, arm и rules_version, а queries по рукам дают непустые выборки.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';

import { FLOW_EVENT, applyEvent } from '../../../dsh-orchestrator/lib/flow-runner.mjs';
import { queryMetric } from '../../../dsh-orchestrator/lib/process/metrics/queries.mjs';
import { chooseForStage } from '../../../dsh-orchestrator/lib/services/spawn.mjs';
import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { TICK_KINDS, tick } from '../../../dsh-orchestrator/lib/services/tick.mjs';
import { ARM_A, ARM_B, armOf } from '../../../dsh-orchestrator/lib/experiments/arm.mjs';
import { attributionContext, effectiveSettings, rulesVersion } from '../../../dsh-orchestrator/lib/experiments/effective-settings.mjs';

const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done']
  .map((id, position) => ({ id, title: id, position }));
const TYPES = [{ name: 'feat', color: '#111111', preset: 'full', testing: true, needsImages: false }];
const LITE_TYPES = [{ name: 'feat', color: '#111111', preset: 'lite', testing: false, needsImages: false }];
const MODEL = 'test/model-a';
const NOW = new Date('2026-12-18T00:00:00.000Z');
const SINCE = '2026-12-01T00:00:00.000Z';
const UNTIL = '2026-12-31T00:00:00.000Z';

const stores = [];
const dirs = [];

function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'attribution-'));
  dirs.push(dir);
  const store = openStore({ file: path.join(dir, 'orchestrator.db') });
  stores.push(store);
  for (const column of COLUMNS) store.columns.save(column);
  store.settings.set('flow.types', TYPES);
  store.settings.set('flow.manualMode', false);
  return store;
}

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** Карточка нужной руки: рука - детерминированный hash(cardId+expId), перебор дешёвый. */
function cardInArm(expId, arm) {
  for (let index = 1; index <= 500; index += 1) {
    const cardId = 'k' + index;
    if (armOf({ cardId, expId }) === arm) return cardId;
  }
  throw new Error('не нашлась карточка руки ' + arm + ' для ' + expId);
}

function startExperiment(store, overrides = {}) {
  return store.settings.experiments.create({
    id: 'exp1',
    leverId: 'lever-flow-types',
    title: 'Атрибуция A/B',
    flagKey: 'flow.types',
    metric: 'minutes_to_done',
    direction: 'down',
    thresholdPct: 5,
    nStopCards: 15,
    nStopEvents: 50,
    decisionRule: { armValues: { A: TYPES, B: LITE_TYPES } },
    ...overrides,
  });
}

/** Ожидаемая атрибуция карточки - собрана из нижних функций, не из самого хелпера. */
function expectedAttribution(store, cardId) {
  const experiments = store.settings.experiments.list();
  const effective = effectiveSettings({ settings: store.settings.all(), experiments, cardId });
  const experiment = experiments.find((item) => item.status === 'running');
  return {
    expId: experiment ? experiment.id : null,
    arm: experiment ? armOf({ cardId, expId: experiment.id }) : null,
    rulesVersion: rulesVersion(effective),
  };
}

describe('attributionContext: один хелпер на все писатели', () => {
  it('без running-эксперимента рук нет, rules_version - хэш настроек', () => {
    const settings = { 'flow.manualMode': false };
    expect(attributionContext(settings, { experiments: [], cardId: 'k1' })).toEqual({
      expId: null, arm: null, rulesVersion: rulesVersion(settings),
    });
  });

  it('карточка в эксперименте: expId и arm по hash(cardId+expId), rules_version по руке', () => {
    const settings = { 'flow.types': TYPES };
    const experiment = { id: 'exp1', flagKey: 'flow.types', status: 'running', decisionRule: { armValues: { A: TYPES, B: LITE_TYPES } } };
    const armA = attributionContext(settings, { experiments: [experiment], cardId: cardInArm('exp1', ARM_A) });
    const armB = attributionContext(settings, { experiments: [experiment], cardId: cardInArm('exp1', ARM_B) });
    expect(armA).toMatchObject({ expId: 'exp1', arm: ARM_A });
    expect(armB).toMatchObject({ expId: 'exp1', arm: ARM_B });
    expect(armA.rulesVersion).toBe(rulesVersion(settings));
    expect(armB.rulesVersion).not.toBe(armA.rulesVersion);
  });

  it('системное событие без карточки: руки нет, rules_version остаётся', () => {
    const experiment = { id: 'exp1', flagKey: 'flow.types', status: 'running', decisionRule: { armValues: { A: TYPES, B: LITE_TYPES } } };
    const result = attributionContext({ a: 1 }, { experiments: [experiment], cardId: null });
    expect(result).toEqual({ expId: null, arm: null, rulesVersion: rulesVersion({ a: 1 }) });
  });
});

describe('живые события: атрибуция реально в БД', () => {
  it('flow-runner: flow_transition и column_enter несут exp_id, arm, rules_version', () => {
    const store = makeStore();
    startExperiment(store);
    const cardId = cardInArm('exp1', ARM_B);
    store.cards.create({ id: cardId, columnId: 'in_progress', title: 'Карточка', type: 'feat' });
    store.events.append({
      kind: 'ready_for_accept', cardId, actor: 'agent',
      payload: { numbers: { passed: 1, failed: 0 }, artifacts: ['tmp/report-k5680.md'] },
    });
    const result = applyEvent({ store, cardId, event: 'submit', actor: 'lead', settings: store.settings.all() });
    expect(result).toMatchObject({ ok: true, moved: true });

    const expected = expectedAttribution(store, cardId);
    expect(expected.arm).toBe(ARM_B);
    const [transition] = store.events.list({ cardId, kind: FLOW_EVENT });
    expect(transition).toMatchObject(expected);
    const [enter] = store.events.list({ cardId, kind: 'column_enter' });
    expect(enter).toMatchObject(expected);
  });

  it('spawn: spawn_assigned и переход колонки несут атрибуцию карточки', () => {
    const store = makeStore();
    startExperiment(store, { flagKey: 'pool.slotSemantics', decisionRule: { armValues: { A: 'exclusive', B: 'pair' } } });
    const cardId = cardInArm('exp1', ARM_B);
    store.cards.create({ id: cardId, columnId: 'todo', title: 'Карточка', type: 'process' });
    const result = chooseForStage(store.cards.get(cardId), 'coder', {
      store, settings: store.settings.all(), now: NOW, pool: [{ model: MODEL, count: 1, maxWorkers: 1 }],
    });
    expect(result.assigned).toBeTruthy();

    const expected = expectedAttribution(store, cardId);
    expect(expected.arm).toBe(ARM_B);
    expect(store.events.list({ cardId, kind: 'spawn_assigned' })[0]).toMatchObject(expected);
    for (const kind of ['column_leave', 'column_enter']) {
      expect(store.events.list({ cardId, kind })[0]).toMatchObject(expected);
    }
  });

  it('tick: board_rollback несёт атрибуцию карточки', () => {
    const store = makeStore();
    startExperiment(store);
    const cardId = cardInArm('exp1', ARM_B);
    store.cards.create({ id: cardId, columnId: 'in_progress', title: 'Карточка' });
    const events = tick({ store, now: NOW });
    const rollback = events.find((event) => event.kind === TICK_KINDS.boardRollback);
    expect(rollback).toMatchObject(expectedAttribution(store, cardId));
  });
});

describe('выборка по рукам: 3 события делятся на A/B', () => {
  it('store.list и queryMetric по arm дают непустые выборки', () => {
    const store = makeStore();
    const arms = [ARM_A, ARM_B, ARM_A];
    arms.forEach((arm, index) => {
      const cardId = 'k' + (index + 1);
      store.cards.create({ id: cardId, columnId: 'todo', title: 'Карточка' });
      store.events.append({
        kind: 'ready_for_accept', cardId, expId: 'exp1', arm, actor: 'agent', rulesVersion: 'rv-test',
        payload: { numbers: { passed: 1, failed: 0 }, artifacts: [] },
      });
    });
    expect(store.events.list({ expId: 'exp1', arm: ARM_A })).toHaveLength(2);
    expect(store.events.list({ expId: 'exp1', arm: ARM_B })).toHaveLength(1);

    // Второе короткоживущее соединение: queries.mjs работает по SQL, store соединение не отдаёт.
    const db = new DatabaseSync(store.file);
    try {
      const window = { since: SINCE, until: UNTIL, reps: 50 };
      const armA = queryMetric(db, 'rework_rate', { ...window, expId: 'exp1', arm: ARM_A });
      const armB = queryMetric(db, 'rework_rate', { ...window, expId: 'exp1', arm: ARM_B });
      expect(armA.samples).toHaveLength(2);
      expect(armB.samples).toHaveLength(1);
    } finally {
      db.close();
    }
  });
});
