// k5932: единый источник liveness субагентов всех сессий DSH проекта.
// Два лида/две сессии в одном store видят агентов друг друга; протухший heartbeat
// не активен; busy/pool/spawn и панель считают по тому же источнику; retire по агенту
// другой сессии честно выводит его из heartbeat и store.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../../lib/store/index.mjs';
import { SCHEMA_VERSION } from '../../lib/store/db.mjs';
import { createSpawnTools } from '../../lib/tools/spawn.mjs';
import { busyAgents } from '../../lib/services/spawn.mjs';
import { collectAgentStatus } from '../../lib/services/live-status.mjs';
import { createPoolTools } from '../../lib/tools/pool.mjs';
import { createCardTools } from '../../lib/tools/cards.mjs';
import { registerPanelRoutes } from '../../lib/services/panel-routes.mjs';
import { AGENT_LIVE_DEFAULT_TTL_MIN } from '../../lib/store/agent-live.mjs';
import { createSessionAgents } from '../../lib/services/session-agents.mjs';
import { refreshAllSessionLiveness } from '../../lib/services/agent-live.mjs';
import { readLiveAgentsSnapshot } from '../../lib/live-agents-snapshot.mjs';

const MODEL = 'sub/subq';
const COLUMNS = ['todo', 'in_progress', 'done'].map((id, position) => ({ id, title: id, position }));

let dir = null;
let store = null;

function makeStore() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-agents-'));
  store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
  return store;
}

beforeEach(() => { makeStore(); });
afterEach(() => {
  try { store?.close(); } catch { /* уже закрыт */ }
  store = null;
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

/** Адаптер живой сессии DSH: свой owner, дерево субагентов и доставка пинга. */
function sessionAdapter({ owner, rows, sent = [] }) {
  return {
    sent,
    ownerOf: () => ({ owner, ownerLabel: owner }),
    list: async () => rows,
    send: async (name, text) => {
      sent.push({ name, text });
      return { messageId: 'm-' + name };
    },
    stop: async () => ({ accepted: true, sessionId: 's-stop' }),
  };
}

function seedRunningCard(id, agent, createdAt) {
  store.cards.create({
    id, columnId: 'in_progress', title: 'Поток ' + id, createdAt,
    currentAgent: agent, currentModel: MODEL, status: 'running',
  });
}

/** Фейковый connection панели: запоминает зарегистрированные fetch-роуты. */
function fakeConnection() {
  const routes = new Map();
  return {
    routes,
    connection: {
      fetch: {
        register(route) {
          routes.set(route.methods.join(',') + ' ' + route.path, route);
          return () => routes.delete(route.methods.join(',') + ' ' + route.path);
        },
      },
    },
  };
}

async function panelCall(routes, url, { method = 'GET', body } = {}) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const route = routes.get(method + ' ' + url.split('?')[0]);
  assert.ok(route, 'роут не найден: ' + method + ' ' + url);
  const response = await route.fetch(new Request('http://localhost' + url, init));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

describe('k5932 liveness агентов всех сессий проекта', () => {
  it('два лида/две сессии в одном store видят агентов друг друга активными с пометкой сессии', async () => {
    let clock = new Date();
    const now = () => new Date(clock);
    const createdAt = new Date(clock.getTime() - 4 * 60000).toISOString();
    seedRunningCard('k1', 'coder-A', createdAt);
    seedRunningCard('k2', 'coder-B', createdAt);
    // У B нет строки в реестре agents: он известен только heartbeat сессии B.
    store.agents.register({ name: 'coder-A', baseName: 'coder-A', model: MODEL, createdAt });

    const sentA = [];
    const sentB = [];
    const adapterA = sessionAdapter({
      owner: 'lead-session-A', sent: sentA,
      rows: [{ name: 'coder-A', status: 'running', sessionId: 's-A' }],
    });
    const adapterB = sessionAdapter({
      owner: 'lead-session-B', sent: sentB,
      rows: [{ name: 'coder-B', status: 'running', sessionId: 's-B' }],
    });
    const toolsA = createSpawnTools({ store, liveAgents: adapterA, now });
    const toolsB = createSpawnTools({ store, liveAgents: adapterB, now });

    const ownB = await toolsB.agentStatus({ agent: 'coder-B' });
    assert.equal(ownB.agents[0].status, 'running');
    assert.equal(ownB.agents[0].owner, 'lead-session-B');
    assert.equal(ownB.agents[0].sessionId, 's-B');
    assert.equal(ownB.agents[0].cardId, 'k2');
    assert.equal(ownB.agents[0].model, MODEL);
    assert.notEqual(ownB.agents[0].remote, true);

    clock = new Date(clock.getTime() + 1000);
    const viewA = await toolsA.agentStatus({});
    const remoteB = viewA.agents.find((agent) => agent.name === 'coder-B');
    const localA = viewA.agents.find((agent) => agent.name === 'coder-A');
    assert.ok(remoteB, 'агент второй сессии виден первому лиду');
    assert.equal(remoteB.status, 'running');
    assert.equal(remoteB.owner, 'lead-session-B');
    assert.equal(remoteB.sessionId, 's-B');
    assert.equal(remoteB.remote, true);
    assert.equal(remoteB.cardId, 'k2');
    assert.equal(remoteB.model, MODEL);
    assert.equal(localA.status, 'running');
    assert.equal(localA.owner, 'lead-session-A');
    assert.notEqual(localA.remote, true);

    // Пинг агенту другой сессии: честный running + remote, без ложной доставки.
    const pingRemote = await toolsA.agentPing({ agent: 'coder-B' });
    assert.equal(pingRemote.status, 'running');
    assert.equal(pingRemote.delivered, false);
    assert.equal(pingRemote.remote, true);
    assert.equal(pingRemote.owner, 'lead-session-B');
    assert.match(pingRemote.deliveryNote, /другой сессии DSH/);
    assert.equal(sentA.length, 0);

    // Своему агенту сессия B доставляет пинг как раньше.
    const pingOwn = await toolsB.agentPing({ agent: 'coder-B' });
    assert.equal(pingOwn.delivered, true);
    assert.equal(pingOwn.messageId, 'm-coder-B');
    assert.equal(sentB.length, 1);

    // busy/pool/spawn считают по тому же источнику: живой агент другой сессии занимает слот.
    assert.deepEqual(busyAgents(store, { now: now() }).map((agent) => agent.name).sort(), ['coder-A', 'coder-B']);
    const pool = createPoolTools({ store }).poolShow();
    assert.equal(pool[0].busy, 2);
    assert.equal(pool[0].free, 0);
    store.cards.create({ id: 'k3', columnId: 'todo', title: 'Ещё поток' });
    const request = toolsA.spawnRequest({ card: 'k3', role: 'coder' });
    assert.equal(request.decision, 'idle');
    assert.equal(request.reason, 'no_slots');
  });

  it('протухший heartbeat не активен: статус stale, busy/pool не занимает', async () => {
    const now = new Date();
    const old = new Date(now.getTime() - (AGENT_LIVE_DEFAULT_TTL_MIN + 5) * 60000).toISOString();
    seedRunningCard('k2', 'coder-B', old);
    store.agentLive.replaceOwner({
      owner: 'lead-old', now: old,
      rows: [{ name: 'coder-B', status: 'running', sessionId: 's-old', cardId: 'k2', model: MODEL }],
    });

    const adapterA = sessionAdapter({ owner: 'lead-A', rows: [] });
    const toolsA = createSpawnTools({ store, liveAgents: adapterA, now: () => now });
    const view = await toolsA.agentStatus({ agent: 'coder-B' });

    assert.ok(view.agents.length === 1);
    assert.equal(view.agents[0].status, 'stale');
    assert.notEqual(view.agents[0].status, 'running');
    assert.equal(view.agents[0].live, false);
    assert.equal(view.agents[0].heartbeatStale, true);
    assert.deepEqual(busyAgents(store, { now }).map((agent) => agent.name), []);
    const pool = createPoolTools({ store }).poolShow();
    assert.equal(pool[0].busy, 0);
    assert.equal(pool[0].free, 1);
  });

  it('collectAgentStatus не считает мёртвым агента со свежим heartbeat другой сессии', () => {
    const now = new Date();
    const old = new Date(now.getTime() - 120 * 60000).toISOString();
    store.agents.register({ name: 'coder-old', baseName: 'coder-old', model: MODEL, createdAt: old });
    const before = collectAgentStatus({ store, now });
    assert.equal(before.agents.find((agent) => agent.name === 'coder-old').status, 'dead');
    // k5946: без открытой работы мёртвый агент - не провал, только тихий уход.
    assert.equal(before.failures.some((failure) => failure.agent === 'coder-old'), false);

    store.agentLive.replaceOwner({
      owner: 'lead-other', now: new Date(now.getTime() - 1000).toISOString(),
      rows: [{ name: 'coder-old', status: 'running', sessionId: 's-other' }],
    });
    const after = collectAgentStatus({ store, now });
    const item = after.agents.find((agent) => agent.name === 'coder-old');
    assert.ok(item);
    assert.notEqual(item.status, 'dead');
    assert.equal(after.failures.some((failure) => failure.agent === 'coder-old'), false);
  });

  it('retire из панели по агенту другой сессии (только heartbeat) убирает его из активных', async () => {
    const now = new Date().toISOString();
    store.agentLive.replaceOwner({
      owner: 'lead-remote', now,
      rows: [{ name: 'coder-remote', status: 'running', sessionId: 's-remote', model: MODEL }],
    });
    const { connection, routes } = fakeConnection();
    registerPanelRoutes({
      connection,
      resolve: () => ({ store, tools: createCardTools({ store, actor: 'user' }) }),
    });

    const list = await panelCall(routes, '/api/orchestrator/agents');
    assert.equal(list.status, 200);
    const remote = list.body.agents.find((agent) => agent.name === 'coder-remote');
    assert.ok(remote, 'heartbeat другой сессии виден в панели');
    assert.equal(remote.status, 'running');
    assert.equal(remote.owner, 'lead-remote');
    assert.equal(remote.remote, true);

    const retired = await panelCall(routes, '/api/orchestrator/agents/retire', {
      method: 'POST', body: { agent: 'coder-remote', reason: 'сессия закрыта' },
    });
    assert.equal(retired.status, 200);
    assert.equal(retired.body.agent.status, 'retired');
    assert.ok(retired.body.agent.retiredAt);
    assert.deepEqual(store.agentLive.find('coder-remote'), []);
    const event = store.events.list({ kind: 'agent_ttl', limit: 1 })[0];
    assert.match(event.payload.reason, /сессия закрыта/);
    assert.equal(event.payload.owner, 'lead-remote');

    const after = await panelCall(routes, '/api/orchestrator/agents');
    assert.equal(after.body.agents.some((agent) => agent.name === 'coder-remote'), false);
    const again = await panelCall(routes, '/api/orchestrator/agents/retire', {
      method: 'POST', body: { agent: 'coder-remote', reason: 'ещё раз' },
    });
    assert.equal(again.status, 409);
    assert.equal(again.body.code, 'AGENT_ALREADY_RETIRED');
  });

  it('один плагин/процесс помнит все сессии: тик пишет heartbeat каждого лида и общий снимок', async () => {
    const callerA = { id: 'lead-A' };
    const callerB = { id: 'lead-B' };
    const entries = {
      'root-A': [{ kind: 'child', mode: 'continuable', id: 's-A', path: 'coder-A' }],
      'root-B': [{ kind: 'child', mode: 'continuable', id: 's-B', path: 'coder-B' }],
    };
    const adapter = createSessionAgents({
      subagents: () => ({
        rootOf: (caller) => ({ id: caller.id === 'lead-A' ? 'root-A' : 'root-B' }),
        listDescendants: async (rootId) => entries[rootId] ?? [],
      }),
      agents: () => ({ get: () => ({ status: 'running' }) }),
    });
    adapter.remember(callerA);
    adapter.remember(callerB);
    assert.deepEqual(adapter.callers(), [callerA, callerB]);

    const now = new Date();
    await refreshAllSessionLiveness({ store, adapter, root: dir, now });
    const rows = store.agentLive.list({ now: now.toISOString() });
    assert.deepEqual(rows.map((row) => row.owner + ':' + row.name).sort(), ['root-A:coder-A', 'root-B:coder-B']);
    assert.ok(rows.every((row) => row.fresh));
    assert.deepEqual([...readLiveAgentsSnapshot({ root: dir, now: now.getTime() })].sort(), ['coder-A', 'coder-B']);
  });

  it('миграция v15 -> v17 добавляет agent_live и сохраняет строки agents', () => {
    store.agents.register({ name: 'coder-keep', baseName: 'coder-keep', model: MODEL });
    const file = store.file;
    store.close();
    store = null;
    const raw = new DatabaseSync(file);
    raw.exec('DROP TABLE agent_live');
    raw.exec('PRAGMA user_version = 15');
    raw.close();

    store = openStore({ file });
    const version = new DatabaseSync(file, { readOnly: true });
    assert.equal(Number(version.prepare('PRAGMA user_version').get().user_version), SCHEMA_VERSION);
    version.close();
    assert.equal(SCHEMA_VERSION, 18);
    assert.equal(store.agents.get('coder-keep').model, MODEL);
    store.agentLive.replaceOwner({
      owner: 'lead', now: new Date().toISOString(),
      rows: [{ name: 'coder-new', status: 'running', model: MODEL }],
    });
    assert.equal(store.agentLive.find('coder-new').length, 1);
  });
});
