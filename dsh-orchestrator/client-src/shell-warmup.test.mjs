/**
 * k6033 · прогрев лент при открытии панели: на входе грузятся только быстрые
 * агенты, остальные экраны - по намерению (наведение/фокус на вкладке).
 * Журнал греется одной последней страницей, а не всем журналом.
 * В фоне (скрытая вкладка) вход не греет даже агентов, на возврате - греет.
 * node:test + happy-dom + react-dom/client; JSX модулей грузится esbuild-хуком.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import { afterEach, test } from 'node:test'

import { transformSync } from 'esbuild'
import { Window } from 'happy-dom'

registerHooks({
  load(url, context, nextLoad) {
    if (!new URL(url).pathname.endsWith('.jsx')) return nextLoad(url, context)
    const { code } = transformSync(fs.readFileSync(new URL(url), 'utf8'), {
      loader: 'jsx',
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
      format: 'esm',
    })
    return { format: 'module', source: code, shortCircuit: true }
  },
})

const window = new Window()
globalThis.window = window
globalThis.document = window.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { AppShell } = await import('./shell.jsx')

const BOARD = {
  columns: [{ id: 'in_progress', title: 'In Progress', position: 0 }],
  cards: [{ id: 'k1', columnId: 'in_progress', title: 'В работе' }],
}

const AGENTS = [{ id: 'lead', status: 'running', cardId: null, model: 'sub/subq-savant-1.4', lastContactAt: '2026-12-18T04:53:00Z', arm: null }]

/** Отложенный ответ: тест держит загрузку открытой и проверяет, что данные не гаснут. */
function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

const JOURNAL = Array.from({ length: 120 }, (_, index) => ({
  id: index + 1, ts: '2026-12-18T10:00:00', kind: 'tick', cardId: null, agent: 'lead', model: null,
  actor: 'agent', expId: null, arm: null, payload: {}, rulesVersion: 'test',
}))

/**
 * Транспорт панели со счётчиками лент. block.<ресурс> - promise, который держит
 * повтор открытой (начиная со второго вызова), чтобы поймать видимый loading.
 */
function fakeTransport() {
  const calls = { board: 0, agents: 0, pool: 0, journal: 0, metrics: 0 }
  const block = {}
  const hold = async (name) => { if (calls[name] > 1 && block[name]) await block[name] }
  const transport = {
    async board() {
      calls.board += 1
      await hold('board')
      return structuredClone(BOARD)
    },
    async settings() {
      return { settings: { pool: { models: [] }, board: {}, flow: {} } }
    },
    async releases() { return { releases: [] } },
    async call(tool) {
      if (tool === 'agentStatus') {
        calls.agents += 1
        await hold('agents')
        return { agents: structuredClone(AGENTS), cursor: 7 }
      }
      if (tool === 'pool') {
        calls.pool += 1
        await hold('pool')
        return { at: '2026-12-18T05:00:00Z', models: [] }
      }
      throw new Error('неожиданный инструмент: ' + tool)
    },
    async journal(params = {}) {
      calls.journal += 1
      await hold('journal')
      const limit = params.limit ?? 50
      if (params.latest) {
        const events = JOURNAL.slice(-limit)
        return { ok: true, events: structuredClone(events), cursor: events.at(-1)?.id ?? 0, oldest: events[0]?.id ?? null, hasMore: JOURNAL.length > limit }
      }
      if (params.before !== undefined) {
        const older = JOURNAL.filter((event) => event.id < params.before)
        const events = older.slice(-limit)
        return { ok: true, events: structuredClone(events), cursor: events.at(-1)?.id ?? params.before, oldest: events[0]?.id ?? params.before, hasMore: older.length > limit }
      }
      const since = params.since ?? 0
      const page = JOURNAL.filter((event) => event.id > since).slice(0, limit)
      return { ok: true, events: structuredClone(page), cursor: page.at(-1)?.id ?? since }
    },
    async metrics() {
      calls.metrics += 1
      await hold('metrics')
      return { metrics: {} }
    },
  }
  return { transport, calls, block }
}

let root = null
let host = null

async function mount(element) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root.render(element) })
  return host
}

/** Дать отработать промисам загрузчиков и эффектам. */
async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}

async function click(element) {
  assert.ok(element, 'элемент для клика не найден')
  await act(async () => { element.click() })
}

/** Наведение на вкладку: React ловит pointerover и превращает его в onPointerEnter. */
async function hover(element) {
  assert.ok(element, 'вкладка для наведения не найдена')
  await act(async () => { element.dispatchEvent(new window.Event('pointerover', { bubbles: true })) })
}

const tabLink = (hostElement, label) => [...hostElement.querySelectorAll('.app-tabs a')].find((link) => link.textContent === label)

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('k6033: вход греет только агентов, остальные экраны не грузятся', async () => {
  const { transport, calls } = fakeTransport()
  await mount(React.createElement(AppShell, { transport }))
  await settle()

  // Доска уже грузится открытым экраном, прогрев её не дублирует.
  assert.deepEqual(calls, { board: 1, agents: 1, pool: 0, journal: 0, metrics: 0 })
})

test('k6033: наведение на вкладку греет её ленту один раз, переключение показывает кеш', async () => {
  const { transport, calls, block } = fakeTransport()
  const hostElement = await mount(React.createElement(AppShell, { transport }))
  await settle()

  const journalTab = tabLink(hostElement, 'Журнал')
  await hover(journalTab)
  await settle()
  assert.equal(calls.journal, 1, 'наведение прогрело журнал одной страницей')
  await hover(journalTab)
  await settle()
  assert.equal(calls.journal, 1, 'повторное наведение не грузит снова')

  // Держим повтор открытым: без кеша был бы скелетон.
  const gate = deferred()
  block.journal = gate.promise
  await click(journalTab)
  const journal = hostElement.querySelector('.orch-journal')
  assert.ok(journal, 'экран журнала смонтирован')
  assert.ok(journal.querySelector('.journal-live'), 'лента уже на экране')
  assert.equal(journal.querySelector('.state-skeleton'), null, 'скелетона журнала нет')
  gate.resolve()
  await settle()
})

test('k6033: в скрытой вкладке вход не греет агентов, на возврате греет один раз', async (t) => {
  t.after(() => { delete document.hidden })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })

  const { transport, calls } = fakeTransport()
  await mount(React.createElement(AppShell, { transport }))
  await settle()

  assert.equal(calls.board, 1, 'открытый экран делает свою первую загрузку')
  assert.equal(calls.agents, 0, 'в фоне прогрев ждёт')

  delete document.hidden
  await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')) })
  await settle()
  assert.equal(calls.agents, 1, 'возврат прогрел агентов один раз')
})