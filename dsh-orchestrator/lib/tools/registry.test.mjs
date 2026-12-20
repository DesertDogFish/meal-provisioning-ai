import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { openStore } from '../store/index.mjs'
import { DEFAULT_FLOW_TYPES } from '../flow-engine/flow-defaults.mjs'
import { CardToolError } from './cards.mjs'
import {
  actorKind, createModelCatalog, createToolDefinitions, createWorkspaceScope, defineTool, RegistryToolError,
} from './registry.mjs'

/** Temporary project root removed in finally: no test touches the owner's .dsh data. */
async function withTempDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-registry-'))
  try {
    return await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Execution context as the DSH agent loop provides it. */
function execFor(dir, header = {}) {
  return {
    agent: { session: { header: { cwd: dir, id: 'sess-lead', ...header } } },
    signal: new AbortController().signal,
  }
}

/** Workspace, board columns and the registry definitions over a temporary store. */
async function setup(dir) {
  const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
  const store = workspace.storeFor(dir)
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 })
  store.columns.save({ id: 'review', title: 'Review', position: 1 })
  store.settings.set('pool.models', [{ model: 'sub/subq-savant-1.4', count: 2 }])
  const definitions = createToolDefinitions({ workspace, catalog: async () => ['sub/subq-savant-1.4'] })
  return { workspace, byName: new Map(definitions.map((tool) => [tool.name, tool])) }
}

test('definitions: 85 canonical names, unique, full DSH contract', () => {
  const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
  try {
    const definitions = createToolDefinitions({ workspace, catalog: async () => ['sub/subq-savant-1.4'] })
    assert.equal(definitions.length, 85)
    assert.equal(new Set(definitions.map((tool) => tool.name)).size, 85)

    for (const tool of definitions) {
      assert.equal(typeof tool.description, 'string')
      assert.equal(tool.parameters.type, 'object')
      assert.equal(tool.output.schema.type, 'object')
      assert.equal(typeof tool.output.render, 'function')
      assert.equal(typeof tool.execute, 'function')
    }
  } finally {
    workspace.dispose()
  }
})

test('brief tools: set/show/list через адаптер, полный текст в render, доменные отказы - значением', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      store.cards.create({ id: 'k1', columnId: 'todo', title: 'Бриф' })
      store.cards.create({ id: 'k2', columnId: 'todo', title: 'Без брифа' })
      const exec = execFor(dir)
      const saved = await byName.get('brief_set').execute({ card: 'k1', text: 'Сделай срез' }, exec)
      assert.deepEqual([saved.ok, saved.result.card, saved.result.version, saved.result.agent], [true, 'k1', 1, null])
      const shown = await byName.get('brief_show').execute({ card: 'k1' }, exec)
      assert.equal(shown.result.text, 'Сделай срез')
      assert.match(byName.get('brief_show').output.render({}, shown)[0].text, /^brief k1 v1[\s\S]*Сделай срез$/)
      assert.match(byName.get('brief_list').output.render({}, await byName.get('brief_list').execute({ card: 'k1' }, exec))[0].text, /v1/)

      const agentExec = execFor(dir, { id: 'coder-1', parentSession: 'sess-lead' })
      const byAgent = await byName.get('brief_set').execute({ card: 'k1', text: 'Вторая версия' }, agentExec)
      assert.deepEqual([byAgent.ok, byAgent.result.agent, byAgent.result.version], [true, 'coder-1', 2])
      const listed = await byName.get('brief_list').execute({ card: 'k1' }, exec)
      assert.deepEqual(listed.result.briefs.map((row) => row.version), [2, 1])

      const noBrief = await byName.get('brief_show').execute({ card: 'k2' }, exec)
      assert.deepEqual([noBrief.ok, noBrief.code], [false, 'BRIEF_NOT_FOUND'])
      const noCard = await byName.get('brief_set').execute({ card: 'k404', text: 'x' }, exec)
      assert.deepEqual([noCard.ok, noCard.code], [false, 'CARD_NOT_FOUND'])
      const missingText = await byName.get('brief_set').execute({ card: 'k1' }, exec)
      assert.deepEqual([missingText.ok, missingText.code], [false, 'INVALID_ARGUMENT'])
    } finally {
      workspace.dispose()
    }
  })
})

test('config tools: config_import через адаптер - dry-run по умолчанию, confirm пишет, агент - отказ', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      await mkdir(join(dir, 'in'), { recursive: true })
      await writeFile(join(dir, 'in', 'process.json'), JSON.stringify({ pool: { branch: 'dev' }, workers: { reviewWipLimit: 3 } }), 'utf8')
      const store = workspace.storeFor(dir)
      const exec = execFor(dir)

      const dry = await byName.get('config_import').execute({ from: 'in/process.json' }, exec)
      assert.equal(dry.ok, true)
      assert.equal(dry.result.dryRun, true)
      assert.equal(dry.result.confirmRequired, true)
      assert.equal(dry.result.applied.length, 2)
      assert.equal(store.settings.has('pool.branch'), false)
      assert.equal(store.events.list({ kind: 'settings_change', limit: 100 }).length, 0)
      assert.match(byName.get('config_import').output.render({}, dry)[0].text, /dry-run/)

      const applied = await byName.get('config_import').execute({ from: 'in/process.json', confirm: true }, exec)
      assert.equal(applied.ok, true)
      assert.equal(applied.result.changed, true)
      assert.equal(store.settings.get('pool.branch'), 'dev')
      const events = store.events.list({ kind: 'settings_change', limit: 100 })
      assert.equal(events.length, 2)
      assert.equal(events[0].payload.source, 'config_import')

      const repeated = await byName.get('config_import').execute({ from: 'in/process.json', confirm: true }, exec)
      assert.deepEqual([repeated.result.changed, repeated.result.applied.length, repeated.result.unchanged.length], [false, 0, 2])
      assert.equal(store.events.list({ kind: 'settings_change', limit: 100 }).length, 2)

      const shown = await byName.get('config_show').execute({}, exec)
      assert.equal(shown.ok, true)
      assert.equal(shown.result.config.pool.branch, 'dev')
      assert.equal(shown.result.keys.find((entry) => entry.key === 'pool.branch').source, 'store')
      assert.match(byName.get('config_show').output.render({}, shown)[0].text, /pool\.branch = dev \[store\]/)

      const exported = await byName.get('config_export').execute({ to: 'out/process.json' }, exec)
      assert.equal(exported.ok, true)
      assert.equal(JSON.parse(await readFile(join(dir, 'out', 'process.json'), 'utf8')).pool.branch, 'dev')

      const agentExec = execFor(dir, { id: 'coder-1', parentSession: 'sess-lead' })
      const denied = await byName.get('config_import').execute({ from: 'in/process.json', confirm: true }, agentExec)
      assert.deepEqual([denied.ok, denied.code], [false, 'CONFIG_FORBIDDEN'])
    } finally {
      workspace.dispose()
    }
  })
})

test('notification tools: ack и ack_all через адаптер идемпотентны, доменный отказ - значением', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      workspace.storeFor(dir).notifications.create({ id: 'n1', kind: 'ci_red' })
      const listed = await byName.get('notification_list').execute({}, execFor(dir))
      assert.equal(listed.ok, true)
      assert.equal(listed.result.unackedCount, 1)

      const ack = byName.get('notification_ack')
      const first = await ack.execute({ id: 'n1' }, execFor(dir))
      assert.equal(first.ok, true)
      assert.equal(first.result.unackedCount, 0)
      const second = await ack.execute({ id: 'n1' }, execFor(dir))
      assert.equal(second.result.ackedAt, first.result.ackedAt)

      assert.deepEqual(await ack.execute({ id: 'нет-такого' }, execFor(dir)),
        { ok: false, code: 'NOTIFICATION_NOT_FOUND', message: 'уведомление «нет-такого» не найдено' })

      workspace.storeFor(dir).notifications.create({ id: 'n2', kind: 'ci_green' })
      const ackAll = await byName.get('notification_ack_all').execute({}, execFor(dir))
      assert.deepEqual([ackAll.ok, ackAll.result.acked, ackAll.result.unackedCount], [true, ['n2'], 0])
    } finally {
      workspace.dispose()
    }
  })
})

test('review_verdict k5948: lead пишет вердикт в store без JSONL, guard видит approve, субагент - свой agent', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      store.cards.create({ id: 'k1', columnId: 'todo', title: 'Ревью' })
      const review = byName.get('review_verdict')
      const leadExec = execFor(dir)

      const first = await review.execute({ card: 'k1', verdict: 'approve', notes: 'ок', numbers: { passed: 3, failed: 0 } }, leadExec)
      assert.equal(first.ok, true)
      assert.equal(first.result.kind, 'review_verdict')
      const [event] = store.events.list({ cardId: 'k1', kind: 'review_verdict' })
      assert.equal(event.id, first.result.eventId)
      assert.equal(event.actor, 'lead')
      assert.equal(event.agent, 'lead')
      assert.equal(store.reviews.approved('k1'), true)
      assert.deepEqual(store.reviews.list({ card: 'k1' }).map((row) => [row.reviewer, row.verdict]), [['lead', 'approve']])

      const repeated = await review.execute({ card: 'k1', verdict: 'approve', notes: 'ок' }, leadExec)
      assert.deepEqual(repeated.result, first.result)
      assert.equal(store.events.list({ cardId: 'k1', kind: 'review_verdict' }).length, 1)

      const named = await review.execute({ card: 'k1', verdict: 'block', notes: 'P1', reviewer: 'lead-qa' }, leadExec)
      assert.equal(named.result.ok, true)
      assert.equal(store.events.list({ cardId: 'k1', kind: 'review_verdict' })[0].agent, 'lead-qa')

      const agentExec = execFor(dir, { id: 'review-1', parentSession: 'sess-lead' })
      const byAgent = await review.execute({ card: 'k1', verdict: 'approve', notes: 'повторно', reviewer: 'review-1' }, agentExec)
      assert.equal(byAgent.result.ok, true)
      const events = store.events.list({ cardId: 'k1', kind: 'review_verdict' })
      assert.equal(events[0].agent, 'review-1')
      assert.equal(events[0].actor, 'agent')
      const forged = await review.execute({ card: 'k1', verdict: 'block', agent: 'lead' }, agentExec)
      assert.equal(forged.result.ok, false)
      assert.match(forged.result.reason, /^INVALID_ARGUMENT/)
      assert.equal(store.reviews.list({ card: 'k1' }).length, 3)
    } finally {
      workspace.dispose()
    }
  })
})

test('review_fix k6009: агенту правка вердикта запрещена, оркестратору - отказ по чужой карточке значением', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      store.cards.create({ id: 'k1', columnId: 'todo', title: 'Ревью' })
      const event = store.events.append({ kind: 'review_verdict', cardId: 'k1', agent: 'lead', payload: { verdict: 'approve' } })
      const fix = byName.get('review_fix')
      assert.ok(fix, 'review_fix зарегистрирован')

      const agentExec = execFor(dir, { id: 'coder-1', parentSession: 'sess-lead' })
      const denied = await fix.execute({ card: 'k1', eventId: event.id, commitRef: 'abc1234' }, agentExec)
      assert.deepEqual([denied.ok, denied.code], [false, 'FORBIDDEN'])

      const foreign = await fix.execute({ card: 'k2', eventId: event.id, commitRef: 'abc1234' }, execFor(dir))
      assert.equal(foreign.ok, false)
      assert.equal(foreign.code, 'INVALID_ARGUMENT')
      assert.match(foreign.message, /принадлежит карточке k1/)
      assert.equal(store.events.list({ kind: 'review_row_changed' }).length, 0)
    } finally {
      workspace.dispose()
    }
  })
})

test('actorKind: no session is the owner, root session is the lead, child is an agent', () => {
  assert.deepEqual(actorKind(), { actor: 'user', agent: null })
  assert.deepEqual(actorKind({ agent: {} }), { actor: 'user', agent: null })
  assert.deepEqual(actorKind(execFor('C:/w')), { actor: 'lead', agent: null })
  for (const header of [{ parentSession: 's0' }, { origin: 'subagent' }, { delegationDepth: 1 }]) {
    assert.deepEqual(actorKind(execFor('C:/w', { id: 's1', ...header })), { actor: 'agent', agent: 's1' })
  }
})

test('actorKind: an ambiguous session is an agent, deny by default', () => {
  const exec = { agent: { session: { id: 'sess-7', header: { parentSession: 's0' } } } }
  assert.deepEqual(actorKind(exec), { actor: 'agent', agent: 'sess-7' })
})

test('k5971 actorKind: резолвер имени заменяет id сессии; отказ резолвера - прежний фолбэк', () => {
  const exec = execFor('C:/w', { id: 'ac22e466-4cd0-4abf-8364-21f4a797cffe', parentSession: 's0' })
  assert.deepEqual(actorKind(exec, () => 'coder-2s-35'), { actor: 'agent', agent: 'coder-2s-35' })
  assert.deepEqual(actorKind(exec, () => '  coder-2s-35  '), { actor: 'agent', agent: 'coder-2s-35' })
  assert.deepEqual(actorKind(exec, () => null), { actor: 'agent', agent: 'ac22e466-4cd0-4abf-8364-21f4a797cffe' })
  assert.deepEqual(actorKind(exec, () => { throw new Error('нет resident-записи') }), {
    actor: 'agent', agent: 'ac22e466-4cd0-4abf-8364-21f4a797cffe',
  })
  assert.deepEqual(actorKind(execFor('C:/w'), () => 'coder-2s-35'), { actor: 'lead', agent: null })
})

test('k5971 createToolDefinitions: резолверы агента и каталога валидируются как функции', () => {
  const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
  try {
    assert.throws(() => createToolDefinitions({ workspace, catalog: async () => [], agentNameOf: 'coder' }),
      /agentNameOf: функция или null/)
    assert.throws(() => createToolDefinitions({ workspace, catalog: async () => [], cwdOf: 42 }),
      /cwdOf: функция или null/)
  } finally {
    workspace.dispose()
  }
})

test('workspace resolves the main checkout root and keeps one store per root', () => {
  const opened = []
  const closed = []
  const workspace = createWorkspaceScope({
    checkoutRoot: (cwd) => join(resolve(cwd), '..', 'main'),
    open: ({ root }) => {
      opened.push(root)
      return { close() { closed.push(root) } }
    },
    // Заглушка store без настроек: миграция дефолтов флоу здесь не проверяется.
    seed: () => {},
  })
  const exec = execFor('C:/work/wt')
  const first = workspace.storeFor(workspace.rootOf(exec))
  const second = workspace.storeFor(workspace.rootOf(exec))
  assert.equal(first, second)
  assert.equal(opened.length, 1)
  assert.equal(workspace.size, 1)
  workspace.dispose()
  assert.deepEqual(closed, opened)
  assert.equal(workspace.size, 0)
})

test('workspace seeds flow defaults once and keeps owner values across reopen', async () => {
  await withTempDir(async (dir) => {
    const first = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
    try {
      const store = first.storeFor(dir)
      assert.deepEqual(store.settings.get('flow.types'), DEFAULT_FLOW_TYPES)
      // Значение владельца сильнее дефолта: второй запуск его не перетирает.
      store.settings.set('flow.types', [{ name: 'epic', color: '#000000', preset: 'standard', testing: false, needsImages: false }])
    } finally {
      first.dispose()
    }
    const second = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
    try {
      assert.deepEqual(second.storeFor(dir).settings.get('flow.types').map((type) => type.name), ['epic'])
    } finally {
      second.dispose()
    }
  })
})

test('workspace without a session cwd is a readable NO_WORKSPACE failure', () => {
  const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
  try {
    assert.throws(() => workspace.rootOf({ agent: { session: { header: {} } } }), /рабочим каталогом/)
  } finally {
    workspace.dispose()
  }
})

test('dispose closes the SQLite store and the file reopens', async () => {
  await withTempDir(async (dir) => {
    const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
    const store = workspace.storeFor(dir)
    assert.equal(workspace.storeFor(dir), store)
    store.settings.set('board.mode', 'release')
    workspace.dispose()
    assert.throws(() => workspace.storeFor(dir), /выгружен/)
    const reopened = openStore({ root: dir })
    try {
      assert.equal(reopened.settings.get('board.mode'), 'release')
    } finally {
      reopened.close()
    }
  })
})

test('defineTool: domain error becomes a value, TypeError becomes INVALID_ARGUMENT, the rest is rethrown', async () => {
  const signal = new AbortController().signal
  const domain = defineTool({
    name: 't_domain', description: 'd', parameters: { type: 'object' },
    invoke: () => { throw new CardToolError('CARD_NOT_FOUND', 'карточка не найдена') },
  })
  assert.deepEqual(await domain.execute({}, { signal }),
    { ok: false, code: 'CARD_NOT_FOUND', message: 'карточка не найдена' })

  const invalid = defineTool({
    name: 't_invalid', description: 'd', parameters: { type: 'object' },
    invoke: () => { throw new TypeError('id обязателен') },
  })
  assert.deepEqual(await invalid.execute({}, { signal }),
    { ok: false, code: 'INVALID_ARGUMENT', message: 'id обязателен' })

  const unexpected = defineTool({
    name: 't_boom', description: 'd', parameters: { type: 'object' },
    invoke: () => { throw new RangeError('boom') },
  })
  await assert.rejects(unexpected.execute({}, { signal }), /boom/)
})

test('defineTool rethrows AbortError and checks the signal before invoking', async () => {
  const controller = new AbortController()
  controller.abort()
  let called = false
  const tool = defineTool({
    name: 't_abort', description: 'd', parameters: { type: 'object' },
    invoke: () => { called = true },
  })
  await assert.rejects(tool.execute({}, { signal: controller.signal }), { name: 'AbortError' })
  assert.equal(called, false)

  const midFlight = defineTool({
    name: 't_abort_mid', description: 'd', parameters: { type: 'object' },
    invoke: () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      throw error
    },
  })
  await assert.rejects(midFlight.execute({}, { signal: new AbortController().signal }), { name: 'AbortError' })
})

test('defineTool returns an object envelope and renders compact text', async () => {
  const tool = defineTool({
    name: 't_render', description: 'd', parameters: { type: 'object' },
    invoke: () => ({ id: 'k1', title: 'x' }),
    render: (_args, value) => 'card ' + value.id,
  })
  const value = await tool.execute({}, { signal: new AbortController().signal })
  assert.deepEqual(value, { ok: true, result: { id: 'k1', title: 'x' } })
  assert.deepEqual(tool.output.render({}, value), [{ type: 'text', text: 'card k1' }])
  assert.match(tool.output.render({}, { ok: false, code: 'E1', message: 'bad' })[0].text, /ОШИБКА E1: bad/)
})

test('smoke: card_create -> card_find -> card_move -> setting_show', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const exec = execFor(dir)
      const created = await byName.get('card_create').execute({ title: 'Smoke' }, exec)
      assert.equal(created.ok, true)
      assert.match(created.result.id, /^k\d+$/)
      const found = await byName.get('card_find').execute({}, exec)
      assert.equal(found.result.length, 1)
      const moved = await byName.get('card_move').execute({ id: created.result.id, column: 'Review', reason: 'smoke' }, exec)
      assert.equal(moved.result.column, 'Review')
      const shown = await byName.get('setting_show').execute({ key: 'board.mode' }, exec)
      assert.equal(shown.result.key, 'board.mode')
      const noWorkspace = await byName.get('card_find').execute({}, { signal: new AbortController().signal })
      assert.equal(noWorkspace.code, 'NO_WORKSPACE')
    } finally {
      workspace.dispose()
    }
  })
})

test('setting_change: an agent is refused, the lead needs ownerInstruction', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const agentExec = execFor(dir, { id: 'sess-agent', parentSession: 'sess-lead' })
      const refused = await byName.get('setting_change').execute({ key: 'board.mode', value: 'release' }, agentExec)
      assert.equal(refused.ok, false)
      assert.equal(refused.code, 'SETTINGS_FORBIDDEN')

      const noInstruction = await byName.get('setting_change').execute({ key: 'board.mode', value: 'release' }, execFor(dir))
      assert.equal(noInstruction.ok, false)
      assert.equal(noInstruction.code, 'NEEDS_OWNER_INSTRUCTION')

      const allowed = await byName.get('setting_change')
        .execute({ key: 'board.mode', value: 'release', ownerInstruction: 'владелец сказал' }, execFor(dir))
      assert.equal(allowed.ok, true)
      assert.equal(allowed.result.changed, true)
    } finally {
      workspace.dispose()
    }
  })
})

test('pool_show uses the profile catalog; without it the status is unknown and pool_change refuses CONFIG', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const pool = await byName.get('pool_show').execute({}, execFor(dir))
      assert.equal(pool.ok, true)
      assert.equal(pool.result[0].status, 'active')
      assert.equal(pool.result[0].free, 2)

      const noCatalog = createToolDefinitions({
        workspace,
        catalog: async () => { throw new RegistryToolError('CONFIG', 'нет каталога') },
      })
      const degraded = await noCatalog.find((tool) => tool.name === 'pool_show').execute({}, execFor(dir))
      assert.equal(degraded.ok, true)
      assert.deepEqual(degraded.result.map((row) => [row.model, row.status, row.maxWorkers, row.free]),
        [['sub/subq-savant-1.4', 'unknown', 2, 2]])

      const refused = await noCatalog.find((tool) => tool.name === 'pool_change')
        .execute({ model: 'sub/subq-savant-1.4', count: 3, ownerInstruction: 'владелец: три слота' }, execFor(dir))
      assert.deepEqual([refused.ok, refused.code], [false, 'CONFIG'])
      assert.equal(workspace.storeFor(dir).settings.get('pool.models')[0].count, 2, 'отказ не меняет пул')
    } finally {
      workspace.dispose()
    }
  })
})

test('the model catalog is resolved lazily per pool call and degrades to unknown without llm', async () => {
  await withTempDir(async (dir) => {
    const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
    workspace.storeFor(dir).settings.set('pool.models', [{ model: 'sub/subq-savant-1.4', count: 2 }])
    let resolved = 0
    let llm
    const byName = new Map(createToolDefinitions({
      workspace,
      catalog: createModelCatalog(() => { resolved += 1; return llm }),
    }).map((tool) => [tool.name, tool]))
    try {
      assert.equal(resolved, 0)
      const other = await byName.get('setting_show').execute({ key: 'board.mode' }, execFor(dir))
      assert.equal(other.ok, true)
      assert.equal(resolved, 0, 'не-пуловый инструмент не читает каталог')

      const noLlm = await byName.get('pool_show').execute({}, execFor(dir))
      assert.equal(noLlm.ok, true)
      assert.deepEqual(noLlm.result.map((row) => [row.model, row.status, row.free]),
        [['sub/subq-savant-1.4', 'unknown', 2]])

      const asked = []
      llm = {
        listProviders: () => [{ id: 'sub' }],
        listModels: async (provider) => { asked.push(provider); return [{ id: 'subq-savant-1.4' }] },
      }
      const shown = await byName.get('pool_show').execute({}, execFor(dir))
      assert.equal(shown.ok, true)
      assert.deepEqual(shown.result.map((row) => [row.model, row.status, row.free]),
        [['sub/subq-savant-1.4', 'active', 2]])
      assert.deepEqual(asked, ['sub'])
      assert.equal(resolved, 2, 'каталог разрешается на каждом вызове, а не один раз')
    } finally {
      workspace.dispose()
    }
  })
})

/** Journal line writer: one JSON record per line, as agent-timer writes tasks/metrics-raw.jsonl. */
async function writeJournal(dir, records) {
  await mkdir(join(dir, 'tasks'), { recursive: true })
  await writeFile(join(dir, 'tasks', 'metrics-raw.jsonl'), records.map((record) => JSON.stringify(record)).join('\n') + '\n')
}

test('pool_show counts an open journal start and frees the slot after finish', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const start = { kind: 'start', ts: '2026-12-19T01:00:00.000Z', agent: 'coder-1', card: 'k1', model: 'sub/subq-savant-1.4', role: 'coder' }
      await writeJournal(dir, [start])
      const started = await byName.get('pool_show').execute({}, execFor(dir))
      assert.deepEqual([started.result[0].busy, started.result[0].free], [1, 1])

      await appendFile(join(dir, 'tasks', 'metrics-raw.jsonl'),
        JSON.stringify({ kind: 'finish', ts: '2026-12-19T01:10:00.000Z', agent: 'coder-1', card: 'k1', start_ts: start.ts }) + '\n')
      const finished = await byName.get('pool_show').execute({}, execFor(dir))
      assert.deepEqual([finished.result[0].busy, finished.result[0].free], [0, 2])
    } finally {
      workspace.dispose()
    }
  })
})

test('pool_show counts one measurement seen in store and journal once and keeps store-only agents', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      const startTs = '2026-12-19T02:00:00.000Z'
      store.measurements.add({ agent: 'coder-1', model: 'sub/subq-savant-1.4', startTs })
      await writeJournal(dir, [{ kind: 'start', ts: startTs, agent: 'coder-1', card: 'k1', model: 'sub/subq-savant-1.4', role: 'coder' }])
      const doubled = await byName.get('pool_show').execute({}, execFor(dir))
      assert.deepEqual([doubled.result[0].busy, doubled.result[0].free], [1, 1], 'один замер в двух источниках - один слот')

      store.measurements.add({ agent: 'coder-2', model: 'sub/subq-savant-1.4', startTs: '2026-12-19T02:05:00.000Z' })
      const union = await byName.get('pool_show').execute({}, execFor(dir))
      assert.deepEqual([union.result[0].busy, union.result[0].free], [2, 0])
    } finally {
      workspace.dispose()
    }
  })
})

const REPO_SCRIPTS = new URL('../../../scripts/', import.meta.url)
const hasSpawnGuardSources = existsSync(new URL('rules/timer-journal.mjs', REPO_SCRIPTS))
  && existsSync(new URL('coder-pool.mjs', REPO_SCRIPTS))

test('pool_show busy matches the spawn-guard view of the same journal', { skip: !hasSpawnGuardSources && 'scripts/ вне репозитория' }, async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const records = [
        { kind: 'start', ts: '2026-12-19T03:00:00.000Z', agent: 'coder-1', card: 'k1', model: 'sub/subq-savant-1.4', role: 'coder' },
        { kind: 'start', ts: '2026-12-19T03:01:00.000Z', agent: 'coder-2', card: 'k2', model: 'sub/subq-savant-1.4', role: 'coder' },
        { kind: 'finish', ts: '2026-12-19T03:05:00.000Z', agent: 'coder-2', card: 'k2', start_ts: '2026-12-19T03:01:00.000Z' },
        // Осиротевший старт: у агента был более поздний старт, и тот закрыт - слот не держит.
        { kind: 'start', ts: '2026-12-19T03:02:00.000Z', agent: 'coder-3', card: 'k3', model: 'sub/subq-savant-1.4', role: 'coder' },
        { kind: 'start', ts: '2026-12-19T03:03:00.000Z', agent: 'coder-3', card: 'k3', model: 'sub/subq-savant-1.4', role: 'coder' },
        { kind: 'finish', ts: '2026-12-19T03:04:00.000Z', agent: 'coder-3', card: 'k3', start_ts: '2026-12-19T03:03:00.000Z' },
      ]
      await writeJournal(dir, records)
      const shown = await byName.get('pool_show').execute({}, execFor(dir))

      // Сверка с тем же счётом, что у spawn-guard: открытые старты журнала + штуки модели.
      const { liveTimers } = await import(new URL('rules/timer-journal.mjs', REPO_SCRIPTS).href)
      const { parsePool, poolModelLoad } = await import(new URL('coder-pool.mjs', REPO_SCRIPTS).href)
      const { started } = liveTimers(records)
      const active = [...started.entries()].map(([agent, record]) => ({ ...record, agent }))
      const pool = parsePool(JSON.stringify({
        models: [{ model: 'sub/subq-savant-1.4', count: 2 }], approvedBy: 'test', date: '2026-12-19', worktreePolicy: 'all-coders',
      }), { maxWorkersWarn: 12 }).pool
      const expected = poolModelLoad({ pool, active }).rows.find((row) => row.model === 'sub/subq-savant-1.4').busy
      assert.equal(expected, 1)
      assert.equal(shown.result[0].busy, expected)
    } finally {
      workspace.dispose()
    }
  })
})

test('pool_change with the catalog changes one model and writes the settings_change event', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const changed = await byName.get('pool_change')
        .execute({ model: 'sub/subq-savant-1.4', count: 3, ownerInstruction: 'владелец: три слота' }, execFor(dir))
      assert.equal(changed.ok, true)
      assert.deepEqual(
        [changed.result.registered, changed.result.changed, changed.result.count, changed.result.maxWorkers],
        [true, true, 3, 3])
      assert.ok(changed.result.eventId)
      const shown = await byName.get('pool_show').execute({}, execFor(dir))
      assert.deepEqual([shown.result[0].count, shown.result[0].free], [3, 3])
    } finally {
      workspace.dispose()
    }
  })
})

test('smoke: metric and spawn tools are wired through the registry', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const exec = execFor(dir)
      const metrics = await byName.get('metric_show').execute({}, exec)
      assert.equal(metrics.ok, true)
      assert.ok(metrics.result.window.from)
      const tail = await byName.get('log_tail').execute({ limit: 1 }, exec)
      assert.deepEqual([tail.ok, tail.result.events.length], [true, 0])
      const spawn = await byName.get('spawn_request').execute({}, exec)
      assert.equal(spawn.result.decision, 'idle')
      const status = await byName.get('agent_status').execute({}, exec)
      assert.equal(status.ok, true)
      assert.ok(Array.isArray(status.result.agents))
      const ping = await byName.get('agent_ping').execute({ agent: 'nobody' }, exec)
      assert.deepEqual([ping.ok, ping.code], [false, 'AGENT_NOT_FOUND'])
    } finally {
      workspace.dispose()
    }
  })
})

test('agent_status/agent_ping: живые субагенты сессии через DSH-адаптер registry', async () => {
  await withTempDir(async (dir) => {
    const workspace = createWorkspaceScope({ checkoutRoot: (cwd) => cwd })
    try {
      const store = workspace.storeFor(dir)
      store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 })
      store.settings.set('pool.models', [{ model: 'sub/subq', count: 1 }])
      store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'Поток' })
      store.cards.update('k1', { currentAgent: 'coder-84h', status: 'running' })
      const liveCalls = []
      const liveAgents = {
        list: async (caller, signal) => {
          liveCalls.push({ kind: 'list', caller, signal })
          return [{ name: 'coder-84h', status: 'running', sessionId: 's-84h' }]
        },
        send: async (caller, name, text, signal) => {
          liveCalls.push({ kind: 'send', caller, name, text, signal })
          return { messageId: 'msg-1' }
        },
      }
      const definitions = createToolDefinitions({ workspace, catalog: async () => ['sub/subq'], liveAgents })
      const byName = new Map(definitions.map((tool) => [tool.name, tool]))
      const exec = execFor(dir)
      const status = await byName.get('agent_status').execute({ agent: 'coder-84h' }, exec)
      assert.equal(status.ok, true)
      assert.equal(status.result.agents[0].name, 'coder-84h')
      assert.equal(status.result.agents[0].status, 'running')
      assert.equal(liveCalls[0].caller, exec.agent)
      assert.equal(liveCalls[0].signal, exec.signal)
      const ping = await byName.get('agent_ping').execute({ agent: 'coder-84h' }, exec)
      assert.equal(ping.ok, true)
      assert.equal(ping.result.delivered, true)
      assert.equal(ping.result.messageId, 'msg-1')
      const sendCall = liveCalls.find((call) => call.kind === 'send')
      assert.equal(sendCall.caller, exec.agent)
      assert.equal(sendCall.name, 'coder-84h')
      assert.match(sendCall.text, /^\[live-status\] coder-84h: /)
    } finally {
      workspace.dispose()
    }
  })
})

test('smoke: flow_event and soul tools keep the exec actor and the domain errors', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const exec = execFor(dir)
      const inserted = await byName.get('soul_insert').execute({ role: 'coder', text: 'Сначала тесты.' }, exec)
      assert.equal(inserted.ok, true)
      assert.equal(inserted.result.insertion.author, 'lead')
      const shown = await byName.get('soul_show').execute({ role: 'coder' }, exec)
      assert.deepEqual(shown.result.insertions.map((item) => item.text), ['Сначала тесты.'])
      const set = await byName.get('soul_set').execute({ role: 'coder', text: 'Ты кодер.' }, exec)
      assert.deepEqual([set.ok, set.code], [false, 'SOUL_FORBIDDEN'])
      const restored = await byName.get('soul_restore').execute({ role: 'coder', version: 1 }, exec)
      assert.deepEqual([restored.ok, restored.code], [false, 'SOUL_FORBIDDEN'])

      workspace.storeFor(dir).columns.save({ id: 'in_progress', title: 'In Progress', position: 2 })
      const card = await byName.get('card_create').execute({ title: 'Flow' }, exec)
      const moved = await byName.get('flow_event').execute({ card: card.result.id, event: 'start' }, exec)
      assert.deepEqual([moved.result.ok, moved.result.from, moved.result.to], [true, 'todo', 'coding'])
      assert.match(byName.get('flow_event').output.render({}, moved)[0].text, /^flow todo → coding/)
      const blocked = await byName.get('flow_event').execute({ card: card.result.id, event: 'block', reason: 'ждём' }, exec)
      assert.deepEqual([blocked.result.ok, blocked.result.blocked, blocked.result.state], [true, true, 'coding'])
      assert.match(byName.get('flow_event').output.render({}, blocked)[0].text, /этап coding · blocked: ждём/)
    } finally {
      workspace.dispose()
    }
  })
})

test('k6004: card_move and flow_event overridePrev через реестр пишут manual_override актором lead', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const exec = execFor(dir)
      const store = workspace.storeFor(dir)
      store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 })
      store.cards.create({ id: 'k6004a', columnId: 'todo', title: 'Предыдущая' })
      store.cards.create({ id: 'k6004b', columnId: 'todo', title: 'Ждёт prev', prevId: 'k6004a' })
      store.cards.create({ id: 'k6004c', columnId: 'todo', title: 'Ждёт prev (флоу)', prevId: 'k6004a' })

      const moved = await byName.get('card_move').execute({
        id: 'k6004b', column: 'in_progress', reason: 'старт', overridePrev: true,
      }, exec)
      assert.equal(moved.ok, true)
      assert.equal(moved.result.columnId, 'in_progress')
      assert.deepEqual(
        store.events.list({ cardId: 'k6004b', kind: 'manual_override' }).map((event) => [event.actor, event.payload]),
        [['lead', { from: 'todo', to: 'in_progress', what: 'prev_wait' }]],
      )

      const started = await byName.get('flow_event').execute({ card: 'k6004c', event: 'start', overridePrev: true }, exec)
      assert.equal(started.ok, true)
      assert.equal(started.result.ok, true)
      assert.equal(store.cards.get('k6004c').columnId, 'in_progress')
      assert.deepEqual(
        store.events.list({ cardId: 'k6004c', kind: 'manual_override' }).map((event) => [event.actor, event.payload]),
        [['lead', { from: 'todo', to: 'in_progress', what: 'prev_wait' }]],
      )

      const agentExec = execFor(dir, { id: 'coder-1', parentSession: 'sess-lead' })
      store.cards.create({ id: 'k6004d', columnId: 'todo', title: 'Агент не переопределяет', prevId: 'k6004a' })
      const deniedMove = await byName.get('card_move').execute({
        id: 'k6004d', column: 'in_progress', reason: 'старт', overridePrev: true,
      }, agentExec)
      assert.deepEqual([deniedMove.ok, deniedMove.code], [false, 'MANUAL_OVERRIDE_FORBIDDEN'])
      const deniedFlow = await byName.get('flow_event').execute({ card: 'k6004d', event: 'start', overridePrev: true }, agentExec)
      assert.equal(deniedFlow.result.ok, false)
      assert.match(deniedFlow.result.reason, /^MANUAL_OVERRIDE_FORBIDDEN:/)
      assert.equal(store.events.list({ cardId: 'k6004d', kind: 'manual_override' }).length, 0)
    } finally {
      workspace.dispose()
    }
  })
})


/** Релиз с одной карточкой в Pre-release: скоуп закреплён, адаптеры проверок и пуша достижимы. */
async function seedPreparedRelease(store, byName, exec, checks) {
  store.columns.save({ id: 'pre_release', title: 'Pre-release', position: 2 })
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Релизная карточка' })
  store.settings.set('release.checks', checks)
  const created = await byName.get('release_create').execute({ id: 'rel-1', releaseBranch: 'release-1' }, exec)
  assert.equal(created.ok, true, created.message)
  const scoped = await byName.get('release_scope').execute({ release: 'rel-1', cards: ['k1'] }, exec)
  assert.equal(scoped.ok, true, scoped.message)
  store.cards.update('k1', { columnId: 'pre_release' })
}

test('k5995: release_checks через registry исполняет команды хоста, пишет прогоны и gate-события', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      const exec = execFor(dir)
      await seedPreparedRelease(store, byName, exec, [
        { name: 'ok', command: 'node --version', required: true, timeoutMin: 1, when: 'pre-push' },
        { name: 'bad', command: 'node --definitely-not-a-flag', required: false, timeoutMin: 1, when: 'pre-push' },
      ])

      const ran = await byName.get('release_checks').execute({ release: 'rel-1' }, exec)

      assert.equal(ran.ok, true, ran.message)
      assert.deepEqual(ran.result.checks.map((run) => [run.name, run.ok]), [['ok', true], ['bad', false]])
      assert.deepEqual([ran.result.ok, ran.result.passed, ran.result.failed], [true, 1, 1])
      const stored = store.releases.get('rel-1')
      assert.equal(stored.status, 'running')
      assert.equal(typeof stored.scopeLockedAt, 'string')
      assert.deepEqual(store.releases.checks('rel-1').map((run) => [run.name, run.ok]), [['ok', true], ['bad', false]])
      assert.equal(store.events.list({ kind: 'gate_run', limit: 100 }).length, 1)
      assert.equal(store.events.list({ kind: 'gate_failed', limit: 100 }).length, 1)
      const shown = await byName.get('release_show').execute({ release: 'rel-1' }, exec)
      assert.equal(shown.result.scopeLocked, true)
    } finally {
      workspace.dispose()
    }
  })
})

test('k5995: release_push через registry пушит ветку релиза в origin и отдаёт статус CI провайдера', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      const exec = execFor(dir)
      await seedPreparedRelease(store, byName, exec, [
        { name: 'ok', command: 'node --version', required: true, timeoutMin: 1, when: 'pre-push' },
      ])
      const ran = await byName.get('release_checks').execute({ release: 'rel-1' }, exec)
      assert.equal(ran.result.ok, true)
      store.settings.set('release.pushBy', 'orchestrator')
      const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      await writeFile(join(dir, 'marker.txt'), 'release\n', 'utf8')
      git('init')
      git('config', 'user.name', 'Release Test')
      git('config', 'user.email', 'release@example.test')
      git('config', 'commit.gpgsign', 'false')
      git('add', 'marker.txt')
      git('commit', '-m', 'init')
      git('branch', '-M', 'release-1')
      const origin = join(dir, '.origin.git')
      git('init', '--bare', origin)
      git('remote', 'add', 'origin', origin)

      const pushed = await byName.get('release_push').execute({ release: 'rel-1', confirm: true }, exec)

      assert.equal(pushed.ok, true, pushed.message)
      assert.equal(pushed.result.code, 'CI_NOT_GREEN')
      const stored = store.releases.get('rel-1')
      assert.equal(stored.status, 'pushing')
      assert.equal(typeof stored.pushedAt, 'string')
      const [event] = store.events.list({ kind: 'push', limit: 10 })
      assert.equal(event.payload.branch, 'release-1')
      const remoteSha = execFileSync('git', ['--git-dir', origin, 'rev-parse', '--verify', 'refs/heads/release-1'], { encoding: 'utf8' }).trim()
      assert.equal(remoteSha, git('rev-parse', 'HEAD').trim())
    } finally {
      workspace.dispose()
    }
  })
})

test('k5995: release_push через registry без remote - честный PUSH_FAILED, а не CONFIG', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      const exec = execFor(dir)
      await seedPreparedRelease(store, byName, exec, [])
      store.settings.set('release.pushBy', 'orchestrator')
      const green = await byName.get('release_checks').execute({ release: 'rel-1' }, exec)
      assert.equal(green.ok, true)

      const pushed = await byName.get('release_push').execute({ release: 'rel-1', confirm: true }, exec)

      assert.equal(pushed.ok, false)
      assert.equal(pushed.code, 'PUSH_FAILED')
      assert.match(pushed.message, /не отправлена/)
      assert.equal(store.releases.get('rel-1').status, 'running')
      assert.equal(store.events.list({ kind: 'push', limit: 10 }).length, 0)
    } finally {
      workspace.dispose()
    }
  })
})

test('k5996: release_unblock через registry снимает блокировку и пишет событие', async () => {
  await withTempDir(async (dir) => {
    const { workspace, byName } = await setup(dir)
    try {
      const store = workspace.storeFor(dir)
      const exec = execFor(dir)
      await byName.get('release_create').execute({ id: 'rel-1', releaseBranch: 'release-1' }, exec)
      const blocked = await byName.get('release_block').execute({ release: 'rel-1', reason: 'стенд' }, exec)
      assert.equal(blocked.result.blocked, true)

      const unblocked = await byName.get('release_unblock').execute({ release: 'rel-1' }, exec)

      assert.equal(unblocked.ok, true, unblocked.message)
      assert.equal(unblocked.result.blocked, false)
      assert.equal(store.releases.get('rel-1').blockReason, null)
      const [event] = store.events.list({ kind: 'release_unblock', limit: 10 })
      assert.deepEqual(event.payload, { releaseId: 'rel-1', reason: 'стенд' })
    } finally {
      workspace.dispose()
    }
  })
})
