// spawn_request / agent_status / agent_ping: решения сервиса спавна и живой статус на временном store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { execFileSync } from 'node:child_process';

import { openStore } from '../store/index.mjs';
import { busyAgents } from '../services/spawn.mjs';
import { tempDir } from '../../testlib/temp.mjs';
import { copyBaseRepo, commitRepo } from '../../testlib/repo-fixture.mjs';
import { acquireLease, leaseFileIn, normalizeWorktree } from '../worktree-lease.mjs';
import { ERROR_CODES, createSpawnTools } from './spawn.mjs';
import { createCardTools } from './cards.mjs';
import { createFlowTools } from './flow.mjs';

const CARD = 'k6001';
const NEXT = 'k6002';
const MODEL = 'test/subq';
const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'done']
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

  it('k6005: card_move из In Progress в Triage освобождает слот - следующий spawn assigned', () => {
    const assigned = spawn.spawnRequest({ card: CARD, role: 'coder' });
    assert.equal(assigned.decision, 'assigned');
    assert.equal(spawn.spawnRequest({ card: NEXT, role: 'coder' }).reason, 'no_slots');
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 1);

    const cards = createCardTools({ store, actor: 'lead' });
    // k6007: возврат в Triage требует комментария с причиной после последнего старта.
    cards.comment(CARD, 'нужна декомпозиция');
    cards.move(CARD, 'triage', 'нужна декомпозиция');

    const card = store.cards.get(CARD);
    assert.equal(card.columnId, 'triage');
    assert.equal(card.status, 'suspended');
    assert.equal(card.currentAgent, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    assert.deepEqual(busyAgents(store), []);

    const next = spawn.spawnRequest({ card: NEXT, role: 'coder' });
    assert.equal(next.decision, 'assigned');
    assert.equal(next.cardId, NEXT);
    assert.equal(store.cards.get(NEXT).columnId, 'in_progress');
  });

  it('k6019: flow_event из In Progress в Review освобождает слот - следующий spawn assigned', () => {
    const assigned = spawn.spawnRequest({ card: CARD, role: 'coder' });
    assert.equal(assigned.decision, 'assigned');
    assert.equal(spawn.spawnRequest({ card: NEXT, role: 'coder' }).reason, 'no_slots');
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 1);

    const flow = createFlowTools({ store, actor: 'lead' });
    const submitted = flow.flowEvent({ card: CARD, event: 'submit' });

    assert.equal(submitted.ok, true);
    assert.equal(submitted.to, 'review');
    const card = store.cards.get(CARD);
    assert.equal(card.columnId, 'review');
    assert.equal(card.status, 'waiting');
    assert.equal(card.currentAgent, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    assert.deepEqual(busyAgents(store), []);

    const next = spawn.spawnRequest({ card: NEXT, role: 'coder' });
    assert.equal(next.decision, 'assigned');
    assert.equal(next.cardId, NEXT);
  });

  it('k5958: открытый замер карточки уже занимает слот - spawn_request возобновляет того же агента', async () => {
    const started = [];
    const live = createSpawnTools({
      store,
      liveAgents: {
        list: async () => [],
        start: (args) => {
          started.push(args);
          return { name: args.name, childId: 'child-1' };
        },
      },
    });
    store.cards.update(CARD, { columnId: 'in_progress', currentAgent: 'coder-9x', currentModel: MODEL, status: 'running' });
    store.agents.register({ name: 'coder-9x', baseName: 'coder-9x', model: MODEL, createdAt: new Date().toISOString() });
    store.measurements.add({ cardId: CARD, agent: 'coder-9x', model: MODEL, startTs: new Date().toISOString() });

    const result = await live.spawnRequest({ card: CARD, role: 'coder' });

    assert.equal(result.decision, 'assigned');
    assert.equal(result.agent, 'coder-9x');
    assert.equal(result.reused, true);
    assert.equal(started.length, 1);
    assert.equal(started[0].name, 'coder-9x');
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 1);
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' }).length, 1);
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

  it('caller - sessionId субагента: agent_status({card}) и agent_status({}) не падают на своём id', async () => {
    store.cards.update(CARD, { currentAgent: 'coder-84h', currentModel: MODEL, status: 'running' });
    const own = createSpawnTools({
      store,
      agent: 'session-84h',
      liveAgents: {
        list: async () => [{ name: 'coder-84h', status: 'running', sessionId: 'session-84h' }],
        send: async () => ({ messageId: 'msg-1' }),
      },
    });

    const byCard = await own.agentStatus({ card: CARD });
    assert.deepEqual(byCard.agents.map((item) => item.name), ['coder-84h']);

    const byCaller = await own.agentStatus({});
    assert.deepEqual(byCaller.agents.map((item) => item.name), ['coder-84h']);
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
describe('зависание, стоп и перехват (k5931)', () => {
  it('agent_status показывает stalled и stalls по agents.stallMin', async () => {
    // Часы пробы привязаны к реальному «сейчас», а не к фиксированной дате: store пишет
    // отметки активности системными часами, и T0/T1 из прошлого со временем давали
    // отрицательный простой - stalled пропадал (time-bomb, k5999).
    let clock = new Date();
    store.settings.set('agents.stallMin', 20);
    store.settings.set('agents.stalePingMin', 10);
    const timed = createSpawnTools({ store, now: () => clock });

    const spawned = timed.spawnRequest({ card: CARD, role: 'coder' });
    assert.equal(spawned.decision, 'assigned');
    clock = new Date(Date.now() + 19 * 60_000);
    const almost = await timed.agentStatus({ agent: spawned.agent });
    assert.equal(almost.agents[0].stalled, undefined, '19 минут простоя - ниже порога agents.stallMin=20');
    assert.deepEqual(almost.stalls, []);
    clock = new Date(Date.now() + 30 * 60_000);
    const status = await timed.agentStatus({ agent: spawned.agent });

    assert.equal(status.agents.length, 1);
    assert.equal(status.agents[0].stalled, true);
    assert.equal(status.agents[0].stallMin, 20);
    assert.equal(status.agents[0].stallMinutes, 30);
    assert.equal(status.stalls.length, 1);
    assert.equal(status.stalls[0].cardId, CARD);

    store.cards.update(CARD, { status: 'suspended', statusReason: 'manual' });
    const paused = await timed.agentStatus({ agent: spawned.agent });
    assert.equal(paused.agents[0].stalled, undefined);
    assert.deepEqual(paused.stalls, []);
  });

  it('agent_stop вызывает адаптер interrupt, пишет agent_stop; без API - явный отказ', async () => {
    const stopped = [];
    const live = createSpawnTools({
      store,
      liveAgents: {
        list: async () => [{ name: 'coder-84h', status: 'running', sessionId: 's-84h' }],
        send: async () => ({ messageId: 'm' }),
        stop: async (name) => {
          stopped.push(name);
          return { accepted: true, sessionId: 's-84h' };
        },
      },
    });

    const result = await live.agentStop({ agent: 'coder-84h', reason: 'завис' });

    assert.deepEqual(stopped, ['coder-84h']);
    assert.equal(result.stopped, true);
    assert.equal(result.sessionId, 's-84h');
    const event = store.events.list({ agent: 'coder-84h', kind: 'agent_stop' })[0];
    assert.equal(event.payload.accepted, true);
    assert.equal(event.payload.reason, 'завис');
    assert.equal(event.payload.sessionId, 's-84h');

    const noApi = createSpawnTools({ store, liveAgents: { list: async () => [{ name: 'coder-84h', status: 'running' }], send: async () => ({}) } });
    assert.equal(await codeOf(() => noApi.agentStop({ agent: 'coder-84h' })), ERROR_CODES.SESSION_STOP_UNAVAILABLE);

    const failing = createSpawnTools({
      store,
      liveAgents: {
        list: async () => [{ name: 'coder-84h', status: 'running' }],
        send: async () => ({ messageId: 'm' }),
        stop: async () => { throw new Error('сессия не отвечает'); },
      },
    });
    assert.equal(await codeOf(() => failing.agentStop({ agent: 'coder-84h', reason: 'завис' })), ERROR_CODES.SESSION_STOP_FAILED);
    const failedEvent = store.events.list({ agent: 'coder-84h', kind: 'agent_stop' })
      .find((item) => item.payload.accepted === false);
    assert.ok(failedEvent);
    assert.match(failedEvent.payload.reason, /handover|завис/);
  });

  it('agent_handover переназначает в том же worktree и останавливает старую сессию', async () => {
    const T0 = '2026-12-19T10:00:00.000Z';
    const T1 = '2026-12-19T10:30:00.000Z';
    const base = tempDir('spawn-handover-');
    const repo = path.join(base, 'repo');
    try {
      copyBaseRepo(repo, 'spawn-handover-base', (tpl) => {
        fs.writeFileSync(path.join(tpl, 'app.js'), 'export const a = 1;\n', 'utf8');
      });
      commitRepo(repo, 'base');
      const wt = path.join(base, 'wt-coder-1');
      execFileSync('git', ['worktree', 'add', '-b', 'coder-1', wt], { cwd: repo, encoding: 'utf8' });
      const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: repo, encoding: 'utf8' }).trim();
      const leaseFile = leaseFileIn(path.resolve(repo, common));
      acquireLease({ file: leaseFile, worktree: wt, owner: 'coder-1', card: CARD, now: new Date(T0) });
      fs.writeFileSync(path.join(wt, 'work.js'), 'export const w = 1;\n', 'utf8');

      store.cards.move(CARD, 'in_progress');
      store.cards.update(CARD, {
        title: 'Перехват', currentAgent: 'coder-1', currentModel: MODEL, status: 'running', complexity: 2, estimateMin: 60,
      });
      store.agents.register({ name: 'coder-1', baseName: 'coder-1', model: MODEL, createdAt: T0 });
      store.measurements.add({
        cardId: CARD, agent: 'coder-1', model: MODEL, startTs: T0, estimateMin: 60, complexity: 2,
        stages: [{ name: 'implement', sec: 300 }], stagesSource: 'hooks',
      });
      const stopped = [];
      const tools = createSpawnTools({
        store,
        actor: 'lead',
        root: repo,
        now: () => new Date(T1),
        liveAgents: {
          list: async () => [{ name: 'coder-1', status: 'running', sessionId: 's-old' }],
          send: async () => ({ messageId: 'm' }),
          stop: async (name) => {
            stopped.push(name);
            return { accepted: true, sessionId: 's-old' };
          },
        },
      });

      const result = await tools.agentHandover({ card: CARD, reason: 'нет файлов 30 мин' });

      assert.equal(result.ok, true);
      assert.equal(result.fromAgent, 'coder-1');
      assert.equal(result.toAgent, 'coder-2');
      assert.equal(result.sessionStopped, true);
      assert.deepEqual(stopped, ['coder-1']);
      assert.equal(store.cards.get(CARD).currentAgent, 'coder-2');
      assert.ok(store.agents.get('coder-1').retiredAt);
      const open = store.measurements.list({ cardId: CARD, open: true });
      assert.equal(open.length, 1);
      assert.equal(open[0].agent, 'coder-2');
      assert.equal(open[0].estimateMin, 60);
      assert.equal(open[0].complexity, 2);
      assert.ok(fs.existsSync(path.join(wt, 'work.js')));
      assert.ok(fs.existsSync(result.handoverFile));
      assert.match(fs.readFileSync(result.handoverFile, 'utf8'), /work\.js/);
      assert.equal(store.events.list({ cardId: CARD, kind: 'agent_stop' }).length, 1);
      assert.equal(store.events.list({ cardId: CARD, kind: 'agent_handover' }).length, 1);
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });
});


describe('recover_agents (k5950)', () => {
  const T0 = '2026-12-19T10:00:00.000Z';
  const NOW_DATE = new Date('2026-12-19T10:30:00.000Z');
  const AGENT = 'coder-9x';

  const seedInProgress = () => {
    store.cards.update(CARD, {
      columnId: 'in_progress', currentAgent: AGENT, currentModel: MODEL, status: 'running',
      complexity: 2, estimateMin: 40,
    });
    store.agents.register({ name: AGENT, baseName: 'coder-9x', model: MODEL, createdAt: T0 });
    store.measurements.add({ cardId: CARD, agent: AGENT, model: MODEL, startTs: T0, estimateMin: 40, complexity: 2 });
  };

  it('inactive-сессия + открытый замер -> короткое сообщение в ту же сессию, без нового агента/брифа', async () => {
    seedInProgress();
    const sent = [];
    const tools = createSpawnTools({
      store,
      now: () => NOW_DATE,
      liveAgents: {
        ownerOf: () => ({ owner: 'root-1' }),
        list: async () => [{ name: AGENT, status: 'inactive', sessionId: 's-9x' }],
        send: async (name, text) => {
          sent.push({ name, text });
          return { messageId: 'msg-9x' };
        },
      },
    });

    const result = await tools.recoverAgents({});

    assert.equal(result.dryRun, false);
    assert.deepEqual(result.counts, { plans: 1, resumed: 1, handedOver: 0, failed: 0 });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].name, AGENT);
    assert.match(sent[0].text, /Продолжай с текущего места/);
    assert.ok(sent[0].text.length < 400);
    assert.equal(store.cards.get(CARD).currentAgent, AGENT);
    assert.equal(store.agents.list().filter((item) => item.name === AGENT).length, 1);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 1);
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' }).length, 0);
    const [event] = store.events.list({ cardId: CARD, kind: 'agent_resume' });
    assert.equal(event.payload.outcome, 'resumed');
    assert.equal(event.payload.messageId, 'msg-9x');
    assert.equal(event.payload.messageChars, sent[0].text.length);
    const heartbeat = store.agentLive.find(AGENT, { now: NOW_DATE.toISOString(), ttlMin: 5 });
    assert.equal(heartbeat[0].status, 'running');
    assert.equal(heartbeat[0].owner, 'root-1');
  });

  it('dryRun: план есть, сообщений и событий нет', async () => {
    seedInProgress();
    let sends = 0;
    const tools = createSpawnTools({
      store,
      now: () => NOW_DATE,
      liveAgents: {
        list: async () => [{ name: AGENT, status: 'inactive', sessionId: 's-9x' }],
        send: async () => { sends += 1; return { messageId: 'm' }; },
      },
    });

    const result = await tools.recoverAgents({ dryRun: true });

    assert.equal(sends, 0);
    assert.equal(result.results[0].action, 'resume');
    assert.deepEqual(store.events.list({ cardId: CARD, kind: 'agent_resume' }), []);
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' }).length, 0);
  });

  it('сессия недоступна (send упал) -> handover в тот же worktree и запуск нового агента', async () => {
    const base = tempDir('recover-');
    try {
      const repo = path.join(base, 'repo');
      copyBaseRepo(repo, 'recover-base', (tpl) => {
        fs.writeFileSync(path.join(tpl, 'app.js'), 'export const a = 1;\n', 'utf8');
      });
      commitRepo(repo, 'base');
      const wt = path.join(base, 'wt-coder-9x');
      execFileSync('git', ['worktree', 'add', '-b', 'coder-9x', wt], { cwd: repo, encoding: 'utf8' });
      const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: repo, encoding: 'utf8' }).trim();
      const leaseFile = leaseFileIn(path.resolve(repo, common));
      acquireLease({ file: leaseFile, worktree: wt, owner: AGENT, card: CARD, now: new Date(T0) });
      fs.writeFileSync(path.join(wt, 'work.js'), 'export const w = 1;\n', 'utf8');
      seedInProgress();
      const started = [];
      const tools = createSpawnTools({
        store,
        actor: 'lead',
        root: repo,
        now: () => NOW_DATE,
        liveAgents: {
          ownerOf: () => ({ owner: 'root-1' }),
          list: async () => [{ name: AGENT, status: 'inactive', sessionId: 's-9x' }],
          send: async () => { throw new Error('subagent is not resumable'); },
          start: (spec) => {
            started.push(spec);
            return { name: spec.name, childId: 'child-new' };
          },
        },
      });

      const result = await tools.recoverAgents({});

      assert.equal(result.counts.handedOver, 1);
      assert.equal(result.results[0].fallback, 'handover');
      assert.equal(normalizeWorktree(result.results[0].handover.worktree), normalizeWorktree(wt));
      assert.ok(fs.existsSync(result.results[0].handover.handoverFile));
      assert.equal(result.results[0].started.decision, 'assigned');
      assert.equal(result.results[0].started.reused, true);
      assert.equal(result.results[0].toAgent, store.cards.get(CARD).currentAgent);
      assert.ok(store.agents.get(AGENT).retiredAt);
      assert.equal(started.length, 1);
      assert.equal(started[0].name, store.cards.get(CARD).currentAgent);
      assert.equal(normalizeWorktree(started[0].cwd), normalizeWorktree(wt));
      assert.match(started[0].prompt, /перехват: правки уже на месте/);
      assert.match(started[0].prompt, /handover-k6001\.md/);
      assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 1);
      assert.equal(store.events.list({ cardId: CARD, kind: 'agent_handover' }).length, 1);
      assert.equal(store.events.list({ cardId: CARD, kind: 'agent_resume' })[0].payload.outcome, 'handover');
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });

  it('сбой списка сессий - CONFIG без destructive handover', async () => {
    seedInProgress();
    const tools = createSpawnTools({
      store,
      now: () => NOW_DATE,
      liveAgents: {
        list: async () => { throw new Error('sessionQuery недоступен'); },
        send: async () => ({ messageId: 'm' }),
      },
    });
    await assert.rejects(() => tools.recoverAgents({}), (error) => error.code === 'CONFIG' && /сессий DSH/.test(error.message));
    assert.equal(store.cards.get(CARD).currentAgent, AGENT);
    assert.equal(store.events.list({ cardId: CARD, kind: 'agent_handover' }).length, 0);
    assert.equal(store.events.list({ cardId: CARD, kind: 'agent_resume' }).length, 0);
  });

  it('неизвестная карточка - CARD_NOT_FOUND, кривой dryRun - INVALID_ARGUMENT', async () => {
    assert.equal(await codeOf(() => spawn.spawnRequest({ card: 'nope' })), 'CARD_NOT_FOUND');
    await assert.rejects(() => spawn.recoverAgents({ card: 'nope' }), (error) => error.code === 'CARD_NOT_FOUND');
    await assert.rejects(() => spawn.recoverAgents({ dryRun: 'yes' }), (error) => error.code === 'INVALID_ARGUMENT');
  });
});
