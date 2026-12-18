import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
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

/** Minimal stub of the DSH plugin context: captures what apply registers. */
function stubContext() {
  const registered = []
  const ctx = {
    tools: {
      register(definition) {
        registered.push(definition)
        return () => {}
      },
    },
  }
  return { ctx, registered }
}

/** Register the plugin on a stub context and return its single tool. */
function registeredTool() {
  const { ctx, registered } = stubContext()
  apply(ctx)
  assert.equal(registered.length, 1)
  return registered[0]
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

test('apply registers exactly one named tool with a JSON Schema and an executor', () => {
  const { ctx, registered } = stubContext()
  apply(ctx)
  assert.equal(name, 'dsh-orchestrator')
  assert.deepEqual(inject, ['tools'])
  assert.equal(registered.length, 1)
  const [tool] = registered
  assert.equal(tool.name, 'orchestrator_status')
  assert.equal(typeof tool.description, 'string')
  assert.equal(tool.parameters.type, 'object')
  assert.equal(typeof tool.parameters.properties, 'object')
  assert.equal(typeof tool.execute, 'function')
  assert.equal(typeof tool.output.render, 'function')
  assert.equal(tool.output.schema.type, 'object')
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
