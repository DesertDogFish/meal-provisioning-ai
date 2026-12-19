// spawn_request / agent_status / agent_ping: решения сервиса спавна и живой статус на временном store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { busyAgents } from '../services/spawn.mjs';
import { ERROR_CODES, createSpawnTools } from './spawn.mjs';
import { createCardTools } from './cards.mjs';

const CARD = 'k6001';
const NEXT = 'k6002';
const MODEL = 'test/subq';
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'done']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let spawn;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Спавн потока' });
  store.cards.create({ id: NEXT, columnId: 'todo', title: 'Второй поток' });
  store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
  spawn = createSpawnTools({ store });
});

afterEach(() => {
  store?.close();
  store = null;
  dir = null;
});

/** Код отказа инструмента: 'OK', если вызов прошёл. */
const codeOf = async (call) => {
  try {
    await call();
  } catch (error) {
    assert.equal(error.name, 'SpawnToolError', error?.stack);
    return error.code;
  }
  return 'OK';
};

/** Инструменты с адаптером живых субагентов сессии; sent собирает доставленные пинги. */
const withLive = (rows, sent = []) => createSpawnTools({
  store,
  liveAgents: {
    list: async () => rows,
    send: async (name, text) => {
      sent.push({ name, text });
      return { messageId: 'msg-' + name };
    },
  },
});

describe('spawn_request', () => {
  it('на карточке со свободным слотом - assigned с агентом, моделью и слотом', async () => {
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
    // k5907: перенос spawn в In Progress фиксируется во флоу-журнале для реплея этапа.
    const transition = store.events.list({ cardId: CARD, kind: 'flow_transition' })[0];
    assert.equal(transition.payload.event, 'manual_move');
    assert.deepEqual([transition.payload.from, transition.payload.to], ['todo', 'in_progress']);
  });

  it('занятый пул - idle(no_slots), а не второй поток', async () => {
    spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = spawn.spawnRequest({ card: NEXT, role: 'coder' });

    assert.equal(result.decision, 'idle');
    assert.equal(result.reason, 'no_slots');
    assert.equal(store.cards.get(NEXT).columnId, 'todo');
    assert.equal(store.events.list({ cardId: NEXT, kind: 'spawn_idle' }).length, 1);
  });

  it('assigned → Done освобождает слот: следующий spawn снова assigned', async () => {
    const assigned = spawn.spawnRequest({ card: CARD, role: 'coder' });
    assert.equal(assigned.decision, 'assigned');
    assert.equal(spawn.spawnRequest({ card: NEXT, role: 'coder' }).reason, 'no_slots');

    const cards = createCardTools({ store, actor: 'lead' });
    cards.move(CARD, 'done', 'работа принята', { confirm: true });

    const done = store.cards.get(CARD);
    assert.equal(done.columnId, 'done');
    assert.equal(done.status, 'done');
    assert.equal(done.currentAgent, null);
    assert.equal(done.currentModel, null);
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' }).length, 1, 'история назначения в событиях');
    assert.equal(store.events.list({ cardId: CARD, kind: 'done' }).length, 1, 'закрытие карточки - событие done');
    assert.deepEqual(busyAgents(store), []);

    const next = spawn.spawnRequest({ card: NEXT, role: 'coder' });
    assert.equal(next.decision, 'assigned');
    assert.equal(next.cardId, NEXT);
    assert.equal(store.cards.get(NEXT).columnId, 'in_progress');
  });

  it('карточка в Done/Archive не держит агента, даже если status остался running', async () => {
    const assigned = spawn.spawnRequest({ card: CARD, role: 'coder' });
    store.cards.move(CARD, 'done');
    assert.equal(store.cards.get(CARD).status, 'running');
    assert.equal(store.cards.get(CARD).currentAgent, assigned.agent);

    assert.deepEqual(busyAgents(store), []);
    const next = spawn.spawnRequest({ card: NEXT, role: 'coder' });
    assert.equal(next.decision, 'assigned');
  });
});

describe('agent_status', () => {
  it('по агенту отдаёт живой статус и его карточку', async () => {
    const spawned = spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = await spawn.agentStatus({ agent: spawned.agent });

    assert.equal(result.agents.length, 1);
    assert.equal(result.agents[0].name, spawned.agent);
    assert.equal(result.agents[0].cardId, CARD);
    assert.equal(result.agents[0].model, MODEL);
    assert.ok(result.at);
    assert.deepEqual(result.failures, []);
  });

  it('по карточке фильтрует агентов карточки', async () => {
    const spawned = spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = await spawn.agentStatus({ card: CARD });

    assert.deepEqual(result.agents.map((item) => item.name), [spawned.agent]);
  });

  it('живой субагент сессии без строки в store виден по имени со статусом running и карточкой', async () => {
    store.cards.update(CARD, { currentAgent: 'coder-84h', currentModel: MODEL, status: 'running' });
    const live = withLive([{ name: 'coder-84h', status: 'running', sessionId: 's-84h' }]);

    const byName = await live.agentStatus({ agent: 'coder-84h' });

    assert.equal(byName.agents.length, 1);
    assert.equal(byName.agents[0].name, 'coder-84h');
    assert.equal(byName.agents[0].status, 'running');
    assert.equal(byName.agents[0].cardId, CARD);
    assert.equal(byName.agents[0].lastActionLabel, 'session');
    assert.deepEqual(byName.failures, []);
    assert.deepEqual(byName.pings, []);

    const all = await live.agentStatus({});
    assert.deepEqual(all.agents.map((item) => item.name), ['coder-84h']);

    const byCard = await live.agentStatus({ card: CARD });
    assert.deepEqual(byCard.agents.map((item) => item.name), ['coder-84h']);
  });

  it('running из сессии перекрывает dead по данным store и убирает failure', async () => {
    const old = new Date(Date.now() - 120 * 60000).toISOString();
    store.agents.register({ name: 'coder-old', baseName: 'coder', model: MODEL, createdAt: old });
    assert.equal((await spawn.agentStatus({ agent: 'coder-old' })).agents[0].status, 'dead');

    const live = withLive([{ name: 'coder-old', status: 'running', sessionId: 's-old' }]);
    const result = await live.agentStatus({ agent: 'coder-old' });

    assert.equal(result.agents[0].status, 'running');
    assert.deepEqual(result.failures, []);
    assert.deepEqual(result.pings, []);
  });

  it('сбой чтения сессии - фолбэк на реестр store, а не отказ', async () => {
    const spawned = spawn.spawnRequest({ card: CARD, role: 'coder' });
    const broken = createSpawnTools({
      store,
      liveAgents: { list: async () => { throw new Error('сессия недоступна'); }, send: async () => ({}) },
    });

    const result = await broken.agentStatus({ agent: spawned.agent });

    assert.deepEqual(result.agents.map((item) => item.name), [spawned.agent]);
  });
});

describe('agent_ping', () => {
  it('отдаёт шаблон пинга с форматом ответа', async () => {
    const spawned = spawn.spawnRequest({ card: CARD, role: 'coder' });

    const result = await spawn.agentPing({ agent: spawned.agent });

    assert.equal(result.agent, spawned.agent);
    assert.equal(result.delivered, false);
    assert.match(result.message, /^\[live-status\] coder-1\w*: нет действий \d+ мин\. /);
    assert.match(result.message, /status=<running\|idle\|blocked> next=/);
  });

  it('живому субагенту сессии пинг доставляется через адаптер', async () => {
    store.cards.update(CARD, { currentAgent: 'coder-84h', currentModel: MODEL, status: 'running' });
    const sent = [];
    const live = withLive([{ name: 'coder-84h', status: 'running', sessionId: 's-84h' }], sent);

    const result = await live.agentPing({ agent: 'coder-84h' });

    assert.equal(result.agent, 'coder-84h');
    assert.equal(result.status, 'running');
    assert.equal(result.delivered, true);
    assert.equal(result.messageId, 'msg-coder-84h');
    assert.deepEqual(sent, [{ name: 'coder-84h', text: result.message }]);
  });

  it('retired в store, но жив в сессии - пинг доставляется', async () => {
    store.agents.register({ name: 'coder-84h', baseName: 'coder', model: MODEL });
    store.agents.retire('coder-84h');
    const sent = [];
    const live = withLive([{ name: 'coder-84h', status: 'running', sessionId: 's-84h' }], sent);

    const result = await live.agentPing({ agent: 'coder-84h' });

    assert.equal(result.status, 'running');
    assert.equal(result.delivered, true);
    assert.equal(sent.length, 1);
  });

  it('сбой доставки возвращается в ответе, а не роняет пинг', async () => {
    const live = createSpawnTools({
      store,
      liveAgents: {
        list: async () => [{ name: 'coder-84h', status: 'running', sessionId: 's-84h' }],
        send: async () => { throw new Error('inbox недоступен'); },
      },
    });

    const result = await live.agentPing({ agent: 'coder-84h' });

    assert.equal(result.delivered, false);
    assert.match(result.deliveryError, /inbox недоступен/);
    assert.match(result.message, /^\[live-status\] coder-84h: /);
  });
});

describe('отказы', () => {
  it('коды для неизвестной карточки, агента и аргументов', async () => {
    assert.equal(await codeOf(() => spawn.spawnRequest({ card: 'k404' })), ERROR_CODES.CARD_NOT_FOUND);
    assert.equal(await codeOf(() => spawn.agentStatus({ agent: 'ghost' })), ERROR_CODES.AGENT_NOT_FOUND);
    assert.equal(await codeOf(() => spawn.agentPing({ agent: 'ghost' })), ERROR_CODES.AGENT_NOT_FOUND);
    assert.equal(await codeOf(() => spawn.agentPing({})), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(await codeOf(() => spawn.spawnRequest({ card: CARD, role: 'chef' })), ERROR_CODES.INVALID_ARGUMENT);
  });

  it('неизвестный агент - AGENT_NOT_FOUND и при живом адаптере с другими именами', async () => {
    const live = withLive([{ name: 'coder-84h', status: 'running', sessionId: 's-84h' }]);

    assert.equal(await codeOf(() => live.agentStatus({ agent: 'ghost' })), ERROR_CODES.AGENT_NOT_FOUND);
    assert.equal(await codeOf(() => live.agentPing({ agent: 'ghost' })), ERROR_CODES.AGENT_NOT_FOUND);
  });

  it('испорченная конфигурация пула - CONFIG, а не TypeError сервиса', async () => {
    store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
    const brokenSettings = {
      ...store.settings,
      all: () => ({ 'pool.models': [{ model: MODEL, count: -1 }] }),
    };
    const broken = createSpawnTools({ store: { ...store, settings: brokenSettings } });

    assert.equal(await codeOf(() => broken.spawnRequest({ card: CARD })), ERROR_CODES.CONFIG);
  });
});
