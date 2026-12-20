import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, inject, name, startTickLoop } from './index.js'
import { openStore } from './lib/store/index.mjs'

/** Canonical tool names of the A slice (epic Appendix K, underscore style). */
const CANONICAL = [
  'card_find', 'card_show', 'card_create', 'card_change', 'card_comment', 'card_ack', 'card_move',
  'card_status', 'brief_set', 'brief_show', 'brief_list',
  'setting_show', 'setting_change', 'setting_propose', 'pool_show', 'pool_change', 'pool_probe',
  'model_catalog', 'card_attach',
  'card_detach', 'epic_children', 'epic_stack', 'epic_reorder', 'board_export', 'board_import',
  'flow_event', 'stage_report', 'review_verdict', 'review_fix', 'test_verdict',
  'soul_show', 'soul_insert', 'soul_remove', 'soul_set', 'soul_restore',
  'metric_show', 'journal_rotate', 'iteration_close', 'journal_fix', 'tick_report', 'log_tail', 'spawn_request', 'agent_status', 'agent_ping',
  'agent_stop', 'agent_handover', 'recover_agents',
  'release_create', 'release_scope', 'release_show', 'release_checks', 'release_push',
  'release_block', 'release_unblock', 'release_cancel',
  'ci_status', 'check_run', 'backup_create', 'backup_restore', 'prune_run',
  'hook_install', 'hook_uninstall',
  'worktree_list', 'worktree_add', 'worktree_sync', 'worktree_remove',
  'experiment_list', 'experiment_start', 'experiment_stop',
  'notification_list', 'notification_ack', 'notification_ack_all',
  'git_status', 'git_diff', 'slice_commit', 'slice_merge', 'finalize_slice', 'git_push', 'guard_check',
  'improvement_list', 'improvement_choose', 'improvement_close',
  'config_show', 'config_import', 'config_export',
]

/**
 * Minimal stub of the DSH plugin context: captures registrations and effects.
 * inject runs the callback with a stub llm, as the real Cordis would when it is mounted.
 */
function stubContext() {
  const registered = []
  const effects = []
  const ctx = {
    tools: {
      register(definition) {
        registered.push(definition)
        return () => {}
      },
    },
    effect(body) {
      const dispose = body()
      effects.push(dispose)
      return dispose
    },
    inject(deps, callback) {
      if (deps.includes('llm')) callback({ llm: { listProviders: () => [], listModels: async () => [] } })
      // connection в юнит-тестах не смонтирован: роуты панели покрыты panel-routes.test.mjs
    },
  }
  return { ctx, registered, effects }
}

/** Stub of the fiber timer surface: an interval fires only while it is not disposed. */
function stubFiber() {
  const intervals = []
  return {
    intervals,
    interval(callback, ms) {
      const entry = { callback, ms, active: true }
      intervals.push(entry)
      return () => { entry.active = false }
    },
    fire() {
      for (const entry of intervals) if (entry.active) entry.callback()
    },
  }
}

/** Minimal store for the loop: the settings read and the events journal. */
function stubStore(settings = {}) {
  const events = []
  return {
    settings: { get: (key, fallback) => (key in settings ? settings[key] : fallback) },
    events: { append: (event) => { events.push(event); return event } },
    eventLog: events,
  }
}

/** Register the plugin on a stub context. */
function applyPlugin() {
  const stub = stubContext()
  apply(stub.ctx)
  return stub
}

/** Registered tool by canonical name (the plugin registers a set, not one tool). */
function registeredTool(toolName = 'orchestrator_status') {
  const { registered } = applyPlugin()
  const tool = registered.find((definition) => definition.name === toolName)
  assert.ok(tool, 'tool ' + toolName + ' is registered')
  return tool
}

/** Three columns and four cards written through the store repositories. */
function seedBoard(store) {
  store.columns.save({ id: 'c1', title: 'Todo', position: 0 })
  store.columns.save({ id: 'c2', title: 'In Progress', position: 1 })
  store.columns.save({ id: 'c4', title: 'Done', position: 2 })
  store.cards.create({ id: 'k1', columnId: 'c1', title: 'one' })
  store.cards.create({ id: 'k2', columnId: 'c1', title: 'two' })
  store.cards.create({ id: 'k3', columnId: 'c2', title: 'three' })
  store.cards.create({ id: 'k4', columnId: 'c4', title: 'four' })
}

/**
 * Run one case against a temporary project root: the plugin's own store lives there,
 * the board is seeded through a second connection, and the workspace is disposed
 * (store closed) before the directory is removed.
 */
async function withStore(run, seed = seedBoard) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-orchestrator-'))
  const { registered, effects } = applyPlugin()
  try {
    const store = openStore({ root: dir })
    try { seed(store) } finally { store.close() }
    const tool = registered.find((definition) => definition.name === 'orchestrator_status')
    assert.ok(tool, 'tool orchestrator_status is registered')
    return await run(tool, dir)
  } finally {
    for (const effect of effects) effect()
    await rm(dir, { recursive: true, force: true })
  }
}

/** Execution context as the agent loop provides it. */
function execFor(cwd, signal = new AbortController().signal) {
  return { agent: { session: { header: cwd === undefined ? {} : { cwd } } }, signal }
}

test('apply registers the canonical tool set with JSON Schemas and executors', () => {
  const { ctx, registered, effects } = stubContext()
  apply(ctx)
  assert.equal(name, 'dsh-orchestrator')
  assert.deepEqual(inject, ['tools', 'timer'])
  // +1: orchestrator_status регистрирует apply(), остальные - слои tools/registry.
  assert.equal(registered.length, CANONICAL.length + 1)
  assert.equal(new Set(registered.map((tool) => tool.name)).size, registered.length)
  const names = registered.map((tool) => tool.name)
  for (const expected of CANONICAL) assert.ok(names.includes(expected), expected)
  assert.ok(names.includes('guard_check'), 'guard_check')
  for (const tool of registered) {
    assert.equal(typeof tool.description, 'string')
    assert.equal(tool.parameters.type, 'object')
    assert.equal(typeof tool.execute, 'function')
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(tool.output.schema.type, 'object')
  }
  assert.equal(effects.length, 1)
  effects[0]()
})

test('the tick loop uses the store interval, ticks on fire and stops on dispose', () => {
  const fiber = stubFiber()
  const store = stubStore({ 'tick.intervalSec': 5 })
  const calls = []
  const dispose = startTickLoop({ fiber, store, runTick: (params) => calls.push(params.store) })
  assert.equal(fiber.intervals.length, 1)
  assert.equal(fiber.intervals[0].ms, 5000)
  fiber.fire()
  assert.deepEqual(calls, [store])
  dispose()
  fiber.fire()
  assert.equal(calls.length, 1)
})

test('the tick loop defaults to 60 s and records a failing tick as tick_error', () => {
  const fiber = stubFiber()
  const store = stubStore()
  startTickLoop({ fiber, store, runTick: () => { throw new Error('boom') } })
  assert.equal(fiber.intervals[0].ms, 60000)
  fiber.fire()
  assert.equal(store.eventLog.length, 1)
  assert.equal(store.eventLog[0].kind, 'tick_error')
  assert.deepEqual(store.eventLog[0].payload, { step: 'tick_loop', message: 'boom' })
})

test('k5943: тик стартует при объявленном timer и пишет снимок с живыми кодерами', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-tick-snapshot-'))
  const registered = []
  const effects = []
  const intervals = []
  const leadAgent = { id: 'lead-1', session: { id: 'lead-1', header: { cwd: dir } } };
  // Cordis отдаёт ctx.interval только при объявленном inject timer: без него чтение
  // бросает "cannot get property timer without inject" и эффект тика падает молча.
  const ctx = {
    tools: { register(definition) { registered.push(definition); return () => {}; } },
    workingDirectory: { defaultDirectory: dir },
    get(name) {
      if (name === 'subagents') {
        return {
          rootOf: () => ({ id: 'root-lead' }),
          listDescendants: async () => [{ kind: 'child', mode: 'continuable', id: 's-coder', path: 'coder-1d-17' }],
        };
      }
      if (name === 'agents') return { get: (id) => ({ status: id === 's-coder' ? 'running' : 'idle' }) };
      return undefined;
    },
    effect(body) { const dispose = body(); effects.push(dispose); return dispose; },
    inject(deps, callback) {
      if (!deps.includes('workspaceRegistry') || deps.includes('connection')) return;
      const declared = new Set([...inject, ...deps]);
      const childCtx = {
        workspaceRegistry: { list: () => [] },
        effect(body) { const dispose = body(); effects.push(dispose); return dispose; },
        get interval() {
          if (!declared.has('timer')) throw new Error('cannot get property "timer" without inject');
          return (callbackFn, ms) => {
            const entry = { callback: callbackFn, ms, active: true };
            intervals.push(entry);
            return () => { entry.active = false; };
          };
        },
      };
      callback(childCtx);
    },
  };
  try {
    apply(ctx);
    assert.equal(intervals.length, 1, 'цикл тика зарегистрирован');
    assert.equal(intervals[0].ms, 60000);
    // Вызов инструмента ведущим агентом запоминает caller для фонового снимка.
    const tickReport = registered.find((definition) => definition.name === 'tick_report');
    assert.ok(tickReport);
    await tickReport.execute({}, { agent: leadAgent, signal: new AbortController().signal });
    intervals[0].callback();
    let snapshot = null;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      try {
        const data = JSON.parse(await readFile(join(dir, '.dsh', 'agents-live.json'), 'utf8'));
        if (Array.isArray(data?.agents) && data.agents.some((row) => row?.name === 'coder-1d-17')) {
          snapshot = data;
          break;
        }
      } catch { /* снимок ещё не записан */ }
    }
    assert.ok(snapshot, 'тик перезаписал снимок живыми агентами');
    assert.deepEqual(snapshot.agents, [{ name: 'coder-1d-17', status: 'running' }]);
    assert.ok(Date.now() - Date.parse(snapshot.at) <= 5 * 60000, 'снимок свежий');
  } finally {
    for (const dispose of effects.reverse()) {
      if (typeof dispose === 'function') await dispose();
    }
    await rm(dir, { recursive: true, force: true });
  }
});

test('registry tools declare their documented arguments', () => {
  const { registered } = applyPlugin()
  const byName = new Map(registered.map((tool) => [tool.name, tool]))
  assert.deepEqual(Object.keys(byName.get('card_find').parameters.properties).sort(), [
    'agent', 'column', 'limit', 'model', 'parent', 'query', 'release', 'status', 'tag', 'type',
  ])
  assert.deepEqual(byName.get('card_create').parameters.required, ['title'])
  assert.deepEqual(byName.get('card_move').parameters.required, ['id', 'column', 'reason'])
  assert.deepEqual(byName.get('setting_change').parameters.required, ['key', 'value'])
  assert.deepEqual(byName.get('board_import').parameters.required, ['path'])
})

test('plugin sources do not import from scripts/', async () => {
  for (const file of ['./index.js', './lib/tools/registry.mjs']) {
    const text = await readFile(new URL(file, import.meta.url), 'utf8')
    assert.doesNotMatch(text, /from\s+['"][^'"]*scripts\//)
  }
})

test('execute reads the store and returns real card counts', async () => {
  await withStore(async (tool, dir) => {
    const value = await tool.execute({}, execFor(dir))
    assert.equal(value.ok, true)
    assert.equal(value.boardPath, join(dir, '.dsh', 'orchestrator.db'))
    assert.equal(value.totalCards, 4)
    assert.deepEqual(value.columns.map(column => [column.title, column.cards]), [
      ['Todo', 2],
      ['In Progress', 1],
      ['Done', 1],
    ])
    assert.match(value.message, /4 cards in 3 columns/)
  })
})

test('execute narrows to one column by title or id', async () => {
  await withStore(async (tool, dir) => {
    const byTitle = await tool.execute({ column: 'in progress' }, execFor(dir))
    assert.equal(byTitle.ok, true)
    assert.deepEqual(byTitle.columns, [{ id: 'c2', title: 'In Progress', cards: 1 }])
    const byId = await tool.execute({ column: 'c4' }, execFor(dir))
    assert.equal(byId.ok, true)
    assert.deepEqual(byId.columns, [{ id: 'c4', title: 'Done', cards: 1 }])
  })
})

test('an unknown column is a readable failure, not a throw', async () => {
  await withStore(async (tool, dir) => {
    const value = await tool.execute({ column: 'Archive' }, execFor(dir))
    assert.equal(value.ok, false)
    assert.match(value.message, /Column "Archive" not found/)
    assert.match(value.message, /Todo, In Progress, Done/)
    assert.deepEqual(value.columns, [])
  })
})

test('a call without an agent session is a readable failure, not a throw', async () => {
  const value = await registeredTool().execute({}, execFor(undefined))
  assert.equal(value.ok, false)
  assert.match(value.message, /рабочим каталогом/)
})

test('a non-string column is rejected with a readable failure', async () => {
  await withStore(async (tool, dir) => {
    const value = await tool.execute({ column: 42 }, execFor(dir))
    assert.equal(value.ok, false)
    assert.match(value.message, /column.*non-empty string/)
  })
})

test('cancellation stays cancellation', async () => {
  await withStore(async (tool, dir) => {
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(tool.execute({}, execFor(dir, controller.signal)), { name: 'AbortError' })
  })
})

test('render turns the canonical value into one text block', async () => {
  await withStore(async (tool, dir) => {
    const value = await tool.execute({}, execFor(dir))
    const blocks = tool.output.render({}, value)
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, 'text')
    assert.match(blocks[0].text, /Board .*4 cards in 3 columns/)
    assert.match(blocks[0].text, /· Todo \(c1\): 2/)
  })
})


test('k5950: старт плагина возобновляет inactive-сессию карточки In Progress без нового агента', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-recover-'))
  const registered = []
  const effects = []
  const intervals = []
  const sent = []
  const rootAgent = { id: 'root-lead', session: { id: 'root-lead', header: { id: 'root-lead', cwd: dir } } }
  const subagents = {
    rootOf: () => ({ id: 'root-lead' }),
    listDescendants: async (id) => (id === 'root-lead'
      ? [{ kind: 'child', mode: 'continuable', id: 's-coder', path: 'coder-9x' }]
      : []),
    resolveName: async (_caller, name) => {
      assert.equal(name, 'coder-9x')
      return 's-coder'
    },
    sendMessage: async (sender, targetId, content) => {
      sent.push({ sender, targetId, content })
      return 'msg-1'
    },
  }
  const agents = {
    list: () => [rootAgent],
    get: (id) => (id === 'root-lead' ? { ...rootAgent, status: 'running' } : undefined),
  }
  const ctx = {
    tools: { register(definition) { registered.push(definition); return () => {} } },
    workingDirectory: { defaultDirectory: dir },
    get(name) {
      if (name === 'subagents') return subagents
      if (name === 'agents') return agents
      return undefined
    },
    on() { return () => {} },
    effect(body) { const dispose = body(); effects.push(dispose); return dispose },
    inject(deps, callback) {
      if (!deps.includes('workspaceRegistry') || deps.includes('connection')) return
      const declared = new Set([...inject, ...deps])
      const childCtx = {
        workspaceRegistry: { list: () => [] },
        effect(body) { const dispose = body(); effects.push(dispose); return dispose },
        get interval() {
          if (!declared.has('timer')) throw new Error('cannot get property "timer" without inject')
          return (callbackFn, ms) => {
            const entry = { callback: callbackFn, ms, active: true }
            intervals.push(entry)
            return () => { entry.active = false }
          }
        },
      }
      callback(childCtx)
    },
  }
  try {
    const seed = openStore({ root: dir })
    try {
      seed.columns.save({ id: 'todo', title: 'Todo', position: 0 })
      seed.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 })
      seed.columns.save({ id: 'done', title: 'Done', position: 2 })
      seed.cards.create({
        id: 'k1', columnId: 'in_progress', title: 'после рестарта',
        currentAgent: 'coder-9x', currentModel: 'sub/model', status: 'running',
      })
      seed.agents.register({ name: 'coder-9x', baseName: 'coder-9x', model: 'sub/model' })
      seed.measurements.add({ cardId: 'k1', agent: 'coder-9x', model: 'sub/model', startTs: new Date().toISOString() })
    } finally {
      seed.close()
    }
    assert.ok(registered.length > 0 || intervals.length >= 0)
    apply(ctx)
    for (let attempt = 0; attempt < 200 && sent.length === 0; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.equal(sent.length, 1, 'короткое сообщение ушло в ту же сессию')
    assert.equal(sent[0].targetId, 's-coder')
    const text = sent[0].content.map((block) => block.text).join('')
    assert.match(text, /Продолжай с текущего места/)
    assert.ok(text.length < 400)

    for (const dispose of effects.reverse()) {
      if (typeof dispose === 'function') await dispose()
    }
    const store = openStore({ root: dir })
    try {
      assert.equal(store.cards.get('k1').currentAgent, 'coder-9x')
      assert.equal(store.agents.get('coder-9x').retiredAt, null)
      assert.equal(store.measurements.list({ cardId: 'k1', open: true }).length, 1)
      const events = store.events.list({ cardId: 'k1', kind: 'agent_resume' })
      assert.equal(events.length, 1)
      assert.equal(events[0].payload.outcome, 'resumed')
      assert.equal(events[0].payload.sessionId, 's-coder')
      assert.equal(store.events.list({ cardId: 'k1', kind: 'spawn_assigned' }).length, 0)
    } finally {
      store.close()
    }
  } finally {
    for (const dispose of effects.reverse()) {
      if (typeof dispose === 'function') await dispose()
    }
    await rm(dir, { recursive: true, force: true })
  }
})

test('k6003: agent/created даёт корневого агента для пинга доски, recovery не перезапускается', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-board-ping-'))
  const registered = []
  const effects = []
  const intervals = []
  const listeners = new Map()
  const sent = []
  let descendantCalls = 0
  const rootAgent = {
    id: 'root-lead',
    session: { id: 'root-lead', header: { id: 'root-lead', cwd: dir } },
    inbox: { followup: (message) => sent.push(message) },
  }
  const ctx = {
    tools: { register(definition) { registered.push(definition); return () => {} } },
    workingDirectory: { defaultDirectory: dir },
    get(name) {
      if (name === 'subagents') {
        return {
          capacityOf: () => ({ running: 1, limit: 8 }),
          listDescendants: async () => { descendantCalls += 1; return [] },
        }
      }
      if (name === 'agents') return { list: () => [], get: () => undefined }
      return undefined
    },
    on(event, listener) {
      listeners.set(event, listener)
      return () => listeners.delete(event)
    },
    effect(body) { const dispose = body(); effects.push(dispose); return dispose },
    inject(deps, callback) {
      if (!deps.includes('workspaceRegistry') || deps.includes('connection')) return
      const declared = new Set([...inject, ...deps])
      const childCtx = {
        workspaceRegistry: { list: () => [] },
        effect(body) { const dispose = body(); effects.push(dispose); return dispose },
        get interval() {
          if (!declared.has('timer')) throw new Error('cannot get property "timer" without inject')
          return (callbackFn, ms) => {
            const entry = { callback: callbackFn, ms, active: true }
            intervals.push(entry)
            return () => { entry.active = false }
          }
        },
      }
      callback(childCtx)
    },
  }
  try {
    apply(ctx)
    assert.equal(intervals.length, 1)
    // Корневого агента ещё нет: пинг на 5-м тике пропускается молча, без ошибки.
    for (let i = 0; i < 5; i += 1) intervals[0].callback()
    assert.equal(sent.length, 0)
    const onCreated = listeners.get('agent/created')
    assert.equal(typeof onCreated, 'function', 'плагин слушает agent/created')
    onCreated({ agent: rootAgent })
    assert.equal(descendantCalls, 0, 'agent/created не перезапускает recovery (k6002)')
    for (let i = 0; i < 5; i += 1) intervals[0].callback()
    assert.equal(sent.length, 1, 'корень появился - пинг доставлен на следующем 5-м тике')
    const [message] = sent
    assert.equal(typeof message.id, 'string')
    assert.equal(message.role, 'user')
    assert.deepEqual(message.source, { kind: 'board-ping' })
    assert.match(message.content[0].text, /^\[доска\] ждут обработки:/)
    assert.match(message.content[0].text, /sub 7/, 'ёмкость субагентов учтена')
  } finally {
    for (const dispose of effects.reverse()) if (typeof dispose === 'function') dispose()
    await rm(dir, { recursive: true, force: true })
  }
})
