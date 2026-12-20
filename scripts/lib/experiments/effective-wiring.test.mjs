// k4899: провода эффективных настроек - эксперимент реально меняет флоу и спавн.
//
// effectiveSettings - единственная точка чтения настроек, зависящих от рычага (§15.5):
// без running-эксперимента карта совпадает с глобальной, карточка руки B получает
// значение из decision_rule_json.armValues, рука A остаётся на глобальном. Здесь -
// сквозной путь через flow-runner (пресет/attention/checks) и spawn
// (slotSemantics/maxWorkers); юнит-тесты самой функции - experiments.test.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { FLOW_EVENT, applyEvent } from '../../../dsh-orchestrator/lib/flow-runner.mjs';
import { chooseForStage } from '../../../dsh-orchestrator/lib/services/spawn.mjs';
import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import { ARM_A, ARM_B, armOf } from '../../../dsh-orchestrator/lib/experiments/arm.mjs';
import { effectiveSettings, rulesVersion } from '../../../dsh-orchestrator/lib/experiments/effective-settings.mjs';

const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done']
  .map((id, position) => ({ id, title: id, position }));
const TYPES = [{ name: 'feat', color: '#111111', preset: 'full', testing: true, needsImages: false }];
const MODEL = 'test/model-a';
const NOW = new Date('2026-12-18T00:00:00.000Z');

const stores = [];
const dirs = [];

function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'effective-wiring-'));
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

/** Пре-регистрированный эксперимент: по умолчанию рука B включает ручной режим флоу. */
function startExperiment(store, overrides = {}) {
  return store.settings.experiments.create({
    id: 'exp1',
    leverId: 'lever-manual-mode',
    title: 'Провода эффективных настроек',
    flagKey: 'flow.manualMode',
    metric: 'minutes_to_done',
    direction: 'down',
    thresholdPct: 5,
    nStopCards: 15,
    nStopEvents: 50,
    decisionRule: { armValues: { A: false, B: true } },
    ...overrides,
  });
}

const apply = (store, cardId, params = {}) => applyEvent({
  store, cardId, actor: 'lead', settings: store.settings.all(), ...params,
});
const flowPayloads = (store, cardId) => store.events.list({ cardId, kind: FLOW_EVENT }).map((event) => event.payload);
const readyReport = (store, cardId) => store.events.append({
  kind: 'ready_for_accept', cardId, actor: 'agent',
  payload: { numbers: { passed: 1, failed: 0 }, artifacts: ['tmp/report-k4899.md'] },
});

describe('правило совместимости: без running-эксперимента дерево глобальное', () => {
  const settings = { 'flow.manualMode': false, 'pool.slotSemantics': 'exclusive' };
  const experiment = { id: 'exp1', flagKey: 'flow.manualMode', status: 'running', decisionRule: { armValues: { A: false, B: true } } };

  it('effectiveSettings равен settings: нет экспериментов или все не-running', () => {
    expect(effectiveSettings({ settings, experiments: [], cardId: 'k1' })).toEqual(settings);
    for (const status of ['adopted', 'reverted', 'extended', 'set_aside']) {
      expect(effectiveSettings({ settings, experiments: [{ ...experiment, status }], cardId: cardInArm('exp1', ARM_B) }))
        .toEqual(settings);
    }
  });

  it('rulesVersion: одинаков без эксперимента, различается по рукам', () => {
    const armA = effectiveSettings({ settings, experiments: [experiment], cardId: cardInArm('exp1', ARM_A) });
    const armB = effectiveSettings({ settings, experiments: [experiment], cardId: cardInArm('exp1', ARM_B) });
    expect(armA).toEqual(settings);
    expect(armB['flow.manualMode']).toBe(true);
    expect(rulesVersion(armA)).toBe(rulesVersion(settings));
    expect(rulesVersion(armB)).not.toBe(rulesVersion(armA));
  });
});

describe('flow-runner: пресет/attention/checks через effectiveSettings', () => {
  it('без running-эксперимента переход идентичен: reverted ничего не меняет', () => {
    const clean = makeStore();
    clean.cards.create({ id: 'k1', columnId: 'todo', title: 'Карточка', type: 'feat' });
    const baseline = applyEvent({ store: clean, cardId: 'k1', actor: 'lead', event: 'start' });

    const withReverted = makeStore();
    startExperiment(withReverted, { status: 'reverted' });
    withReverted.cards.create({ id: 'k1', columnId: 'todo', title: 'Карточка', type: 'feat' });
    const actual = applyEvent({ store: withReverted, cardId: 'k1', actor: 'lead', event: 'start' });

    expect(actual).toEqual(baseline);
    expect(flowPayloads(withReverted, 'k1')).toEqual(flowPayloads(clean, 'k1'));
  });

  it('рука B получает attention эксперимента, рука A - глобальный', () => {
    const store = makeStore();
    startExperiment(store, { flagKey: 'flow.manualMode' });
    const armA = cardInArm('exp1', ARM_A);
    const armB = cardInArm('exp1', ARM_B);
    for (const id of [armA, armB]) {
      store.cards.create({ id, columnId: 'in_progress', title: 'Карточка', type: 'feat' });
      readyReport(store, id);
    }
    expect(apply(store, armB, { event: 'submit' })).toMatchObject({ ok: false, reason: 'нужно решение оркестратора' });
    expect(apply(store, armA, { event: 'submit' })).toMatchObject({ ok: true, moved: true, from: 'coding', to: 'review' });
  });

  it('рука B меняет пресет из flow.types: lite вместо full', () => {
    const store = makeStore();
    const liteTypes = [{ name: 'feat', color: '#111111', preset: 'lite', testing: false, needsImages: false }];
    startExperiment(store, { flagKey: 'flow.types', decisionRule: { armValues: { A: TYPES, B: liteTypes } } });
    const armA = cardInArm('exp1', ARM_A);
    const armB = cardInArm('exp1', ARM_B);
    for (const id of [armA, armB]) {
      store.cards.create({ id, columnId: 'in_progress', title: 'Карточка', type: 'feat' });
      readyReport(store, id);
    }
    // k5907: в живом цикле lite заканчивается на done (этапа pre_release в пресетах нет).
    expect(apply(store, armA, { event: 'submit' }).to).toBe('review');
    expect(apply(store, armB, { event: 'submit' }).to).toBe('done');
  });

  it('рука B меняет пресет из flow.types: testing=false деградирует full до standard', () => {
    const store = makeStore();
    const noTesting = [{ name: 'feat', color: '#111111', preset: 'full', testing: false, needsImages: false }];
    startExperiment(store, { flagKey: 'flow.types', decisionRule: { armValues: { A: TYPES, B: noTesting } } });
    const armA = cardInArm('exp1', ARM_A);
    const armB = cardInArm('exp1', ARM_B);
    for (const id of [armA, armB]) {
      store.cards.create({ id, columnId: 'review', title: 'Карточка', type: 'feat' });
      readyReport(store, id);
    }
    expect(apply(store, armA, { event: 'approve' }).to).toBe('testing');
    expect(apply(store, armB, { event: 'approve' }).to).toBe('done');
  });
});

describe('spawn: slotSemantics/maxWorkers через effectiveSettings', () => {
  const busy = (store, agent, column) => {
    store.agents.register({ name: agent, baseName: agent, model: MODEL, createdAt: NOW.toISOString() });
    store.cards.create({ id: 'busy-' + agent, columnId: column, title: 'Занято', type: 'process', currentAgent: agent, status: 'running' });
  };
  const newCard = (store, id) => store.cards.create({ id, columnId: 'todo', title: 'Карточка', type: 'process' });

  it('без running-эксперимента решение идентично: reverted ничего не меняет', () => {
    const run = (withReverted) => {
      const store = makeStore();
      if (withReverted) {
        startExperiment(store, {
          status: 'reverted',
          flagKey: 'pool.slotSemantics',
          decisionRule: { armValues: { A: 'exclusive', B: 'pair' } },
        });
      }
      newCard(store, 'k1');
      return chooseForStage(store.cards.get('k1'), 'coder', {
        store, settings: { 'board.stop': false, 'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }] }, now: NOW,
      });
    };
    expect(run(true)).toEqual(run(false));
  });

  it('рука B получает slotSemantics pair, рука A остаётся на exclusive', () => {
    const store = makeStore();
    startExperiment(store, { flagKey: 'pool.slotSemantics', decisionRule: { armValues: { A: 'exclusive', B: 'pair' } } });
    busy(store, 'review-1m', 'review');
    const settings = {
      'board.stop': false,
      'pool.models': [{ model: MODEL, count: 1, maxWorkers: 1 }],
      'pool.slotSemantics': 'exclusive',
    };
    const armA = cardInArm('exp1', ARM_A);
    const armB = cardInArm('exp1', ARM_B);
    newCard(store, armA);
    newCard(store, armB);
    expect(chooseForStage(store.cards.get(armA), 'coder', { store, settings, now: NOW }).idle.reason).toBe('no_slots');
    expect(chooseForStage(store.cards.get(armB), 'coder', { store, settings, now: NOW }).assigned).toBeTruthy();
  });

  it('рука B получает maxWorkers из pool.models эксперимента', () => {
    const store = makeStore();
    const base = [{ model: MODEL, count: 2, maxWorkers: 1 }];
    const wider = [{ model: MODEL, count: 2, maxWorkers: 2 }];
    startExperiment(store, { flagKey: 'pool.models', decisionRule: { armValues: { A: base, B: wider } } });
    busy(store, 'coder-1m', 'in_progress');
    const settings = { 'board.stop': false, 'pool.models': base };
    const armA = cardInArm('exp1', ARM_A);
    const armB = cardInArm('exp1', ARM_B);
    newCard(store, armA);
    newCard(store, armB);
    expect(chooseForStage(store.cards.get(armA), 'coder', { store, settings, now: NOW }).idle.reason).toBe('no_slots');
    expect(chooseForStage(store.cards.get(armB), 'coder', { store, settings, now: NOW }).assigned).toBeTruthy();
  });
});
