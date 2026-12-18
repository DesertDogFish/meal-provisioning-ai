import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, inject, name } from './index.js'

const BOARD = {
  schemaVersion: 6,
  completedColumnId: 'c4',
  columns: [
    { id: 'c1', title: 'Todo' },
    { id: 'c2', title: 'In Progress' },
    { id: 'c4', title: 'Done' },
  ],
  labels: [],
  cards: [
    { id: 'k1', columnId: 'c1', title: 'one' },
    { id: 'k2', columnId: 'c1', title: 'two' },
    { id: 'k3', columnId: 'c2', title: 'three' },
    { id: 'k4', columnId: 'c4', title: 'four' },
  ],
  activities: [],
}

/** Canonical tool names of the A slice (epic Appendix K, underscore style). */
const CANONICAL = [
  'card_find', 'card_show', 'card_create', 'card_change', 'card_comment', 'card_ack', 'card_move',
  'card_status', 'setting_show', 'setting_change', 'pool_show', 'pool_change', 'card_attach',
  'card_detach', 'epic_children', 'epic_stack', 'board_export', 'board_import',
  'flow_event', 'stage_report', 'review_verdict', 'test_verdict',
  'soul_show', 'soul_insert', 'soul_set', 'soul_restore',
  'metric_show', 'log_tail', 'spawn_request', 'agent_status', 'agent_ping',
  'release_create', 'release_scope', 'release_show', 'release_checks', 'release_push',
  'release_block', 'release_cancel',
  'ci_status', 'check_run', 'backup_create', 'backup_restore', 'prune_run',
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

/** Run one case against a temporary workspace with an optional board file. */
async function withBoard(content, run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-orchestrator-'))
  try {
    if (content !== undefined) await writeFile(join(dir, '.dsh-kanban.json'), content, 'utf8')
    return await run(dir)
  } finally {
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
  assert.deepEqual(inject, ['tools'])
  assert.equal(registered.length, CANONICAL.length + 1)
  assert.equal(new Set(registered.map((tool) => tool.name)).size, registered.length)
  const names = registered.map((tool) => tool.name)
  for (const expected of CANONICAL) assert.ok(names.includes(expected), expected)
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

test('execute reads the board and returns real card counts', async () => {
  await withBoard(JSON.stringify(BOARD), async dir => {
    const value = await registeredTool().execute({}, execFor(dir))
    assert.equal(value.ok, true)
    assert.equal(value.boardPath, join(dir, '.dsh-kanban.json'))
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
  await withBoard(JSON.stringify(BOARD), async dir => {
    const tool = registeredTool()
    const byTitle = await tool.execute({ column: 'in progress' }, execFor(dir))
    assert.equal(byTitle.ok, true)
    assert.deepEqual(byTitle.columns, [{ id: 'c2', title: 'In Progress', cards: 1 }])
    const byId = await tool.execute({ column: 'c4' }, execFor(dir))
    assert.equal(byId.ok, true)
    assert.deepEqual(byId.columns, [{ id: 'c4', title: 'Done', cards: 1 }])
  })
})

test('an unknown column is a readable failure, not a throw', async () => {
  await withBoard(JSON.stringify(BOARD), async dir => {
    const value = await registeredTool().execute({ column: 'Archive' }, execFor(dir))
    assert.equal(value.ok, false)
    assert.match(value.message, /Column "Archive" not found/)
    assert.match(value.message, /Todo, In Progress, Done/)
    assert.deepEqual(value.columns, [])
  })
})

test('a missing board file returns a clear message instead of throwing', async () => {
  await withBoard(undefined, async dir => {
    const value = await registeredTool().execute({}, execFor(dir))
    assert.equal(value.ok, false)
    assert.match(value.message, /board file not found:/)
    assert.equal(value.boardPath, join(dir, '.dsh-kanban.json'))
  })
})

test('invalid JSON and a board without columns fail with a readable message', async () => {
  const tool = registeredTool()
  await withBoard('{ not json', async dir => {
    const value = await tool.execute({}, execFor(dir))
    assert.equal(value.ok, false)
    assert.match(value.message, /not valid JSON/)
  })
  await withBoard(JSON.stringify({ cards: [] }), async dir => {
    const value = await tool.execute({}, execFor(dir))
    assert.equal(value.ok, false)
    assert.match(value.message, /no columns\/cards arrays/)
  })
})

test('a call without an agent session fails with a readable message', async () => {
  const value = await registeredTool().execute({}, execFor(undefined))
  assert.equal(value.ok, false)
  assert.match(value.message, /agent session with a working directory/)
})

test('a non-string column is rejected before reading the board', async () => {
  await withBoard(JSON.stringify(BOARD), async dir => {
    const value = await registeredTool().execute({ column: 42 }, execFor(dir))
    assert.equal(value.ok, false)
    assert.match(value.message, /column.*non-empty string/)
  })
})

test('cancellation stays cancellation', async () => {
  await withBoard(JSON.stringify(BOARD), async dir => {
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(registeredTool().execute({}, execFor(dir, controller.signal)), { name: 'AbortError' })
  })
})

test('render turns the canonical value into one text block', async () => {
  await withBoard(JSON.stringify(BOARD), async dir => {
    const tool = registeredTool()
    const value = await tool.execute({}, execFor(dir))
    const blocks = tool.output.render({}, value)
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, 'text')
    assert.match(blocks[0].text, /Board .*4 cards in 3 columns/)
    assert.match(blocks[0].text, /· Todo \(c1\): 2/)
  })
})
