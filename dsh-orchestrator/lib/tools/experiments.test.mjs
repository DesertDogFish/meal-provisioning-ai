// Инструменты экспериментальной петли на временном store: старт, список, стоп, повторный стоп, права.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { EXPERIMENT_EVENTS, ExperimentToolError, createExperimentTools } from './experiments.mjs';

const isCode = (code) => (error) => error instanceof ExperimentToolError && error.code === code;
const ids = (list) => list.map((experiment) => experiment.id);

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'experiment-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const toolsFor = (actor) => createExperimentTools({ store, actor });

describe('experiment_start', () => {
  it('создаёт running-эксперимент и событие experiment_started', () => {
    const result = toolsFor('lead').experimentStart({ name: 'review.wipLimit', arm: 1, rulesVersion: 'rv-1' });

    assert.equal(result.ok, true);
    assert.equal(result.experiment.status, 'running');
    assert.equal(result.experiment.leverId, 'review.wipLimit');
    assert.equal(result.experiment.flagKey, 'review.wipLimit');
    assert.ok(result.experiment.startedAt);
    assert.equal(store.settings.experiments.get(result.experiment.id).status, 'running');

    const event = store.events.get(result.eventId);
    assert.equal(event.kind, 'settings_change');
    assert.equal(event.expId, result.experiment.id);
    assert.equal(event.arm, 1);
    assert.equal(event.rulesVersion, 'rv-1');
    assert.equal(event.payload.experimentEvent, EXPERIMENT_EVENTS.STARTED);
    assert.equal(event.payload.new.id, result.experiment.id);
    assert.equal(event.payload.old, null);
  });

  it('аргументы: name обязателен, arm только 0/1, пустой rulesVersion - INVALID_ARGUMENT', () => {
    const tools = toolsFor('lead');

    assert.throws(() => tools.experimentStart({}), isCode('INVALID_ARGUMENT'));
    assert.throws(() => tools.experimentStart({ name: '   ' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => tools.experimentStart({ name: 'review.wipLimit', arm: 2 }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => tools.experimentStart({ name: 'review.wipLimit', rulesVersion: '' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => tools.experimentStart('review.wipLimit'), isCode('INVALID_ARGUMENT'));
  });
});

describe('experiment_list', () => {
  it('отдаёт все эксперименты и фильтрует по статусу репозитория', () => {
    const tools = toolsFor('lead');
    const first = tools.experimentStart({ name: 'review.wipLimit' }).experiment;
    const second = tools.experimentStart({ name: 'slice.maxFiles' }).experiment;
    tools.experimentStop({ id: second.id, reason: 'нет данных' });

    assert.deepEqual(ids(tools.experimentList()), [first.id, second.id]);
    assert.deepEqual(ids(tools.experimentList({ status: 'running' })), [first.id]);
    assert.deepEqual(ids(tools.experimentList({ status: 'reverted' })), [second.id]);
    assert.deepEqual(tools.experimentList({ status: 'adopted' }), []);
  });

  it('неизвестный статус или не-объект аргументов - INVALID_ARGUMENT', () => {
    const tools = toolsFor('lead');

    assert.throws(() => tools.experimentList({ status: 'stopped' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => tools.experimentList('running'), isCode('INVALID_ARGUMENT'));
  });
});

describe('experiment_stop', () => {
  it('останавливает running и пишет experiment_stopped', () => {
    const tools = toolsFor('lead');
    const started = tools.experimentStart({ name: 'review.wipLimit', rulesVersion: 'rv-1' }).experiment;

    const result = tools.experimentStop({ id: started.id, reason: 'CI красный' });

    assert.equal(result.ok, true);
    assert.equal(result.experiment.status, 'reverted');
    assert.equal(result.experiment.result.reason, 'CI красный');
    assert.equal(result.experiment.result.stoppedBy, 'lead');
    assert.ok(result.experiment.stoppedAt);

    const event = store.events.get(result.eventId);
    assert.equal(event.payload.experimentEvent, EXPERIMENT_EVENTS.STOPPED);
    assert.equal(event.expId, started.id);
    assert.equal(event.rulesVersion, 'rv-1');
    assert.equal(event.payload.old.status, 'running');
    assert.equal(event.payload.new.status, 'reverted');
  });

  it('повторный стоп - отказ INVALID_ARGUMENT, второго события нет', () => {
    const tools = toolsFor('lead');
    const started = tools.experimentStart({ name: 'review.wipLimit' }).experiment;
    tools.experimentStop({ id: started.id, reason: 'первый' });
    const events = store.events.list({ expId: started.id }).length;

    assert.throws(() => tools.experimentStop({ id: started.id, reason: 'второй' }), isCode('INVALID_ARGUMENT'));
    assert.equal(store.events.list({ expId: started.id }).length, events);
    assert.equal(store.settings.experiments.get(started.id).result.reason, 'первый');
  });

  it('неизвестный id - EXPERIMENT_NOT_FOUND, reason обязателен', () => {
    const tools = toolsFor('lead');

    assert.throws(() => tools.experimentStop({ id: 'exp-nope', reason: 'x' }), isCode('EXPERIMENT_NOT_FOUND'));
    const started = tools.experimentStart({ name: 'review.wipLimit' }).experiment;
    assert.throws(() => tools.experimentStop({ id: started.id }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => tools.experimentStop({ id: started.id, reason: '  ' }), isCode('INVALID_ARGUMENT'));
  });
});

describe('права актора', () => {
  it('agent не стартует и не останавливает, но список читает', () => {
    const lead = toolsFor('lead');
    const started = lead.experimentStart({ name: 'review.wipLimit' }).experiment;
    const agent = toolsFor('agent');

    assert.throws(() => agent.experimentStart({ name: 'slice.maxFiles' }), isCode('INVALID_ARGUMENT'));
    assert.throws(() => agent.experimentStop({ id: started.id, reason: 'x' }), isCode('INVALID_ARGUMENT'));
    assert.deepEqual(ids(agent.experimentList()), [started.id]);
    assert.equal(store.settings.experiments.get(started.id).status, 'running');
  });

  it('user стартует и останавливает', () => {
    const owner = toolsFor('user');
    const started = owner.experimentStart({ name: 'review.wipLimit' }).experiment;

    assert.equal(owner.experimentStop({ id: started.id, reason: 'владелец' }).experiment.result.stoppedBy, 'user');
  });
});

describe('конфигурация', () => {
  it('без store или репозитория - CONFIG, чужой актор - INVALID_ARGUMENT', () => {
    assert.throws(() => createExperimentTools({}), isCode('CONFIG'));
    assert.throws(() => createExperimentTools({ store: {} }), isCode('CONFIG'));
    assert.throws(
      () => createExperimentTools({ store: { experiments: store.settings.experiments, transaction: store.transaction } }),
      isCode('CONFIG'),
    );
    assert.throws(() => createExperimentTools({ store, actor: 'chef' }), isCode('INVALID_ARGUMENT'));
  });

  it('контракт брифа store.experiments тоже принимается', () => {
    const scoped = {
      experiments: store.settings.experiments,
      settings: store.settings,
      events: store.events,
      transaction: store.transaction,
    };
    const tools = createExperimentTools({ store: scoped });
    const started = tools.experimentStart({ name: 'review.wipLimit' }).experiment;

    assert.equal(tools.experimentList()[0].id, started.id);
    assert.equal(tools.experimentStop({ id: started.id, reason: 'ok' }).experiment.status, 'reverted');
  });
});
