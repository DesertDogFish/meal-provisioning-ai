// k5884: адаптер живых субагентов сессии DSH поверх ctx.subagents/ctx.agents.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createSessionAgents } from './session-agents.mjs';

/** Фейковый хост: дерево субагентов с каталогом и журналом отправленных сообщений. */
function fakeHost({ entries = [], live = {}, rootId = 's-root' } = {}) {
  const caller = { id: 's-caller' };
  const sent = [];
  const calls = [];
  return {
    caller,
    sent,
    calls,
    runtime: {
      rootOf: (agent) => {
        calls.push(['rootOf', agent]);
        assert.equal(agent, caller);
        return { id: rootId };
      },
      listDescendants: async (id, signal) => {
        calls.push(['listDescendants', id, signal]);
        return entries;
      },
      resolveName: async (agent, name, signal) => {
        calls.push(['resolveName', agent, name, signal]);
        return 's-child-1';
      },
      sendMessage: async (sender, targetId, content, options) => {
        sent.push({ sender, targetId, content, options });
        return 'msg-1';
      },
    },
    agents: { get: (id) => live[id] ?? null },
  };
}

describe('createSessionAgents.list', () => {
  it('отдаёт континуируемых детей с путём-именем и живым статусом', async () => {
    const host = fakeHost({
      entries: [
        { kind: 'child', mode: 'continuable', id: 's-child-1', path: 'coder-84h', label: 'кодер потока' },
        { kind: 'child', mode: 'continuable', id: 's-child-2', label: 'без имени' },
        { kind: 'child', mode: 'one-shot', id: 's-one', path: 'one' },
        { kind: 'child', mode: 'external', id: 's-ext', path: 'ext' },
        { kind: 'diagnostic', id: 's-bad', path: 'bad', reason: 'corrupt' },
      ],
      live: { 's-child-1': { status: 'running' }, 's-child-2': { status: 'idle' } },
    });
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    const rows = await adapter.list(host.caller);

    assert.deepEqual(rows, [
      { name: 'coder-84h', status: 'running', sessionId: 's-child-1', description: 'кодер потока' },
      { name: 's-child-2', status: 'inactive', sessionId: 's-child-2', description: 'без имени' },
    ]);
    assert.equal(host.calls[0][0], 'rootOf');
    assert.equal(host.calls[1][1], 's-root');
  });

  it('нет вызывающего агента или сервиса - пустой список, а не исключение', async () => {
    const host = fakeHost({ entries: [{ kind: 'child', mode: 'continuable', id: 's-1', path: 'coder-1' }] });
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    assert.deepEqual(await adapter.list(null), []);
    assert.deepEqual(await createSessionAgents({}).list(host.caller), []);
  });

  it('k5890: запомненный вызывающий позволяет фоновый list без явного caller', async () => {
    const host = fakeHost({ entries: [{ kind: 'child', mode: 'continuable', id: 's-1', path: 'coder-1s' }] });
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    adapter.remember(host.caller);
    const rows = await adapter.list();

    assert.deepEqual(rows.map((row) => row.name), ['coder-1s']);
    assert.equal(host.calls[0][0], 'rootOf');
    assert.equal(host.calls[0][1], host.caller);
  });
});

describe('createSessionAgents.list lazy services', () => {
  it('сервисы читаются лениво: геттер вызывается в момент list', async () => {
    const host = fakeHost({ entries: [{ kind: 'child', mode: 'continuable', id: 's-1', path: 'coder-1' }] });
    let ready = false;
    const adapter = createSessionAgents({
      subagents: () => (ready ? host.runtime : null),
      agents: () => host.agents,
    });

    assert.deepEqual(await adapter.list(host.caller), []);
    ready = true;
    assert.deepEqual((await adapter.list(host.caller)).map((row) => row.name), ['coder-1']);
  });
});

describe('createSessionAgents.send', () => {
  it('резолвит имя в дереве и доставляет текстовый блок, возвращает messageId', async () => {
    const host = fakeHost();
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });
    const signal = new AbortController().signal;

    const result = await adapter.send(host.caller, 'coder-84h', '[live-status] ping', signal);

    assert.deepEqual(result, { messageId: 'msg-1' });
    assert.deepEqual(host.sent, [{
      sender: host.caller,
      targetId: 's-child-1',
      content: [{ type: 'text', text: '[live-status] ping' }],
      options: { signal },
    }]);
  });

  it('без вызывающего агента или сервиса - понятная ошибка', async () => {
    const host = fakeHost();
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    await assert.rejects(() => adapter.send(null, 'coder-84h', 'ping'), /живые субагенты сессии недоступны/);
    await assert.rejects(() => createSessionAgents({}).send(host.caller, 'coder-84h', 'ping'), /недоступны/);
  });
});
