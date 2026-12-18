// spawn_request / agent_status / agent_ping: решения сервиса спавна и живой статус на временном store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { ERROR_CODES, createSpawnTools } from './spawn.mjs';

const CARD = 'k6001';
const NEXT = 'k6002';
const MODEL = 'test/subq';
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'done']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let spawn;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Спавн потока' });
  store.cards.create({ id: NEXT, columnId: 'todo', title: 'Второй поток' });
  store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
  spawn = createSpawnTools({ store });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

/** Код отказа инструмента: 'OK', если вызов прошёл. */
const codeOf = (call) => {
  try {
    call();
  } catch (error) {
    assert.equal(error.name, 'SpawnToolError', error?.stack);
    return error.code;
  }
  return 'OK';
};

describe('spawn_request', () => {
  it('на карточке со свободным слотом - assigned с агентом, моделью и слотом', () => {
    const result = spawn.spawnRequest({ card: CARD, role: 'coder' });

    assert.equal(result.decision, 'assigned');
    assert.equal(result.cardId, CARD);
    assert.equal(result.model, MODEL);
    assert.equal(result.role, 'coder');
    assert.equal(result.slot, 'subq#1');
    assert.match(result.agent, /^coder-1/);
    assert.equal(store.cards.get(CARD).columnId, 'in_progress');
    assert.equal(store.cards.get(CARD).currentAgent, result.agent);
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' }).length, 1);
  });

  it('занятый пул - idle(no_slots), а не второй поток', () => {
    spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = spawn.spawnRequest({ card: NEXT, role: 'coder' });

    assert.equal(result.decision, 'idle');
    assert.equal(result.reason, 'no_slots');
    assert.equal(store.cards.get(NEXT).columnId, 'todo');
    assert.equal(store.events.list({ cardId: NEXT, kind: 'spawn_idle' }).length, 1);
  });
});

describe('agent_status', () => {
  it('по агенту отдаёт живой статус и его карточку', () => {
    const spawned = spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = spawn.agentStatus({ agent: spawned.agent });

    assert.equal(result.agents.length, 1);
    assert.equal(result.agents[0].name, spawned.agent);
    assert.equal(result.agents[0].cardId, CARD);
    assert.equal(result.agents[0].model, MODEL);
    assert.ok(result.at);
    assert.deepEqual(result.failures, []);
  });

  it('по карточке фильтрует агентов карточки', () => {
    const spawned = spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = spawn.agentStatus({ card: CARD });

    assert.deepEqual(result.agents.map((item) => item.name), [spawned.agent]);
  });
});

describe('agent_ping', () => {
  it('отдаёт шаблон пинга с форматом ответа', () => {
    const spawned = spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = spawn.agentPing({ agent: spawned.agent });

    assert.equal(result.agent, spawned.agent);
    assert.match(result.message, /^\[live-status\] coder-1\w*: нет действий \d+ мин\. /);
    assert.match(result.message, /status=<running\|idle\|blocked> next=/);
  });
});

describe('отказы', () => {
  it('коды для неизвестной карточки, агента и аргументов', () => {
    assert.equal(codeOf(() => spawn.spawnRequest({ card: 'k404' })), ERROR_CODES.CARD_NOT_FOUND);
    assert.equal(codeOf(() => spawn.agentStatus({ agent: 'ghost' })), ERROR_CODES.AGENT_NOT_FOUND);
    assert.equal(codeOf(() => spawn.agentPing({ agent: 'ghost' })), ERROR_CODES.AGENT_NOT_FOUND);
    assert.equal(codeOf(() => spawn.agentPing({})), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(codeOf(() => spawn.spawnRequest({ card: CARD, role: 'chef' })), ERROR_CODES.INVALID_ARGUMENT);
  });

  it('испорченная конфигурация пула - CONFIG, а не TypeError сервиса', () => {
    store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
    const brokenSettings = {
      ...store.settings,
      all: () => ({ 'pool.models': [{ model: MODEL, count: -1 }] }),
    };
    const broken = createSpawnTools({ store: { ...store, settings: brokenSettings } });

    assert.equal(codeOf(() => broken.spawnRequest({ card: CARD })), ERROR_CODES.CONFIG);
  });
});
