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
      interrupt: (targetId, authority) => {
        calls.push(['interrupt', targetId, authority]);
      },
      startActivation: async (spec) => {
        calls.push(['startActivation', spec]);
        return { name: spec.name ?? 'agent-1', childId: 's-child-new', result: Promise.resolve({}), dispose: async () => {} };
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

describe('createSessionAgents.start', () => {
  it('k5904: startActivation с parent=caller, prompt-блоком, cwd/name/agentOptions и delivery parent', async () => {
    const host = fakeHost();
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });
    const signal = new AbortController().signal;

    const result = await adapter.start(host.caller, {
      name: 'coder-1s', label: 'Поток k5904', cwd: '/wt/coder-1s', prompt: 'бриф потока',
      agentOptions: { provider: 'test', model: 'subq' },
    }, signal);

    assert.deepEqual(result, { started: true, name: 'coder-1s', childId: 's-child-new' });
    const call = host.calls.find((entry) => entry[0] === 'startActivation');
    const spec = call[1];
    assert.equal(spec.provider, 'spawn');
    assert.equal(spec.parent, host.caller);
    assert.equal(spec.name, 'coder-1s');
    assert.equal(spec.label, 'Поток k5904');
    assert.equal(spec.cwd, '/wt/coder-1s');
    assert.deepEqual(spec.prompt, [{ type: 'text', text: 'бриф потока' }]);
    assert.deepEqual(spec.agentOptions, { provider: 'test', model: 'subq' });
    assert.equal(spec.delivery, 'parent');
    assert.equal(spec.signal, signal);
  });

  it('без вызывающего агента, сервиса или prompt - понятная ошибка', async () => {
    const host = fakeHost();
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });
    await assert.rejects(() => adapter.start(null, { prompt: 'x' }), /вызывающий агент/);
    await assert.rejects(() => adapter.start(host.caller, { prompt: '  ' }), /prompt/);
    await assert.rejects(() => createSessionAgents({}).start(host.caller, { prompt: 'x' }), /startActivation/);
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
describe('createSessionAgents.stop', () => {
  it('резолвит имя в дереве и шлёт ctx.subagents.interrupt с authority user', async () => {
    const host = fakeHost();
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    const result = await adapter.stop(host.caller, 'coder-84h');

    assert.deepEqual(result, { accepted: true, sessionId: 's-child-1' });
    const call = host.calls.find((entry) => entry[0] === 'interrupt');
    assert.deepEqual(call, ['interrupt', 's-child-1', { kind: 'user' }]);
  });

  it('без интерфейса interrupt - понятная ошибка, а не тихий no-op', async () => {
    const host = fakeHost();
    delete host.runtime.interrupt;
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    await assert.rejects(() => adapter.stop(host.caller, 'coder-84h'), /interrupt/);
  });

  it('резолв имени не удался - находит sessionId по list и всё равно прерывает', async () => {
    const host = fakeHost({ entries: [{ kind: 'child', mode: 'continuable', id: 's-child-9', path: 'coder-9' }] });
    host.runtime.resolveName = async () => { throw new Error('path not found'); };
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    const result = await adapter.stop(host.caller, 'coder-9');

    assert.deepEqual(result, { accepted: true, sessionId: 's-child-9' });
    assert.deepEqual(host.calls.find((entry) => entry[0] === 'interrupt'), ['interrupt', 's-child-9', { kind: 'user' }]);
  });

  it('stopById прерывает известный sessionId', () => {
    const host = fakeHost();
    const adapter = createSessionAgents({ subagents: host.runtime, agents: host.agents });

    assert.deepEqual(adapter.stopById('s-child-1'), { accepted: true, sessionId: 's-child-1' });
    assert.deepEqual(host.calls.find((entry) => entry[0] === 'interrupt'), ['interrupt', 's-child-1', { kind: 'user' }]);
  });
});


describe('createSessionAgents.nameOf (k5971)', () => {
  it('берёт имя агента из namesOf и оставляет листовой сегмент пути', () => {
    const runtime = {
      namesOf: (agent) => {
        assert.deepEqual(agent, { id: 's-coder' });
        return { self: 'parent/coder-2s-35', parent: 'parent' };
      },
    };
    const adapter = createSessionAgents({ subagents: runtime });
    assert.equal(adapter.nameOf({ id: 's-coder' }), 'coder-2s-35');
  });

  it('прямой ребёнок корня - имя без слэша', () => {
    const adapter = createSessionAgents({ subagents: { namesOf: () => ({ self: 'coder-2s-35' }) } });
    assert.equal(adapter.nameOf({ id: 's-coder' }), 'coder-2s-35');
  });

  it('без сервиса, без namesOf или с битым ответом - null (вызывающий берёт фолбэк)', () => {
    assert.equal(createSessionAgents({}).nameOf({ id: 's' }), null);
    assert.equal(createSessionAgents({ subagents: {} }).nameOf({ id: 's' }), null);
    assert.equal(createSessionAgents({ subagents: { namesOf: () => ({}) } }).nameOf({ id: 's' }), null);
    assert.equal(createSessionAgents({ subagents: { namesOf: () => { throw new Error('нет resident-записи'); } } }).nameOf({ id: 's' }), null);
    assert.equal(createSessionAgents({ subagents: { namesOf: () => ({ self: 'coder' }) } }).nameOf(null), null);
  });
});

describe('createSessionAgents.listByRoot (k5950)', () => {
  it('читает дерево по корневой сессии без живого вызывающего: inactive-дети видны', async () => {
    const calls = [];
    const runtime = {
      listDescendants: async (id) => {
        calls.push(id);
        return [
          { kind: 'child', mode: 'continuable', id: 's-child', path: 'coder-9x', label: 'кодер' },
          { kind: 'child', mode: 'one-shot', id: 's-one', path: 'one' },
        ];
      },
    };
    const adapter = createSessionAgents({ subagents: runtime, agents: { get: () => undefined } });

    const rows = await adapter.listByRoot('root-1');

    assert.deepEqual(rows, [{ name: 'coder-9x', status: 'inactive', sessionId: 's-child', description: 'кодер' }]);
    assert.deepEqual(calls, ['root-1']);
    assert.deepEqual(await adapter.listByRoot(null), []);
    assert.deepEqual(await createSessionAgents({}).listByRoot('root-1'), []);
  });
});
