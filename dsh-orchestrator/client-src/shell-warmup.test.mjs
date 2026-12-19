/**
 * k5974 · прогрев лент при открытии панели: пока открыта первая вкладка,
 * остальные ленты один раз грузятся в кеш - переключение не показывает loading.
 * В фоне (скрытая вкладка) прогрев не идёт, а на возврате выполняется.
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
      return { ok: true, events: [], cursor: params.since ?? 0 }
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

const tabLink = (hostElement, label) => [...hostElement.querySelectorAll('.app-tabs a')].find((link) => link.textContent === label)

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('k5974: открытие панели прогревает все ленты по одному разу', async () => {
  const { transport, calls } = fakeTransport()
  await mount(React.createElement(AppShell, { transport }))
  await settle()

  // Доска уже грузится открытым экраном, прогрев её не дублирует.
  assert.deepEqual(calls, { board: 1, agents: 1, pool: 1, journal: 1, metrics: 1 })
})

test('k5974: переключение вкладок показывает кеш, а не loading', async () => {
  const { transport, calls, block } = fakeTransport()
  const hostElement = await mount(React.createElement(AppShell, { transport }))
  await settle()

  // Агенты: держим повтор открытым - без кеша был бы скелетон.
  const agentsGate = deferred()
  block.agents = agentsGate.promise
  await click(tabLink(hostElement, 'Агенты'))
  const agents = hostElement.querySelector('.orch-agents')
  assert.ok(agents.querySelector('.agents-table'), 'таблица сразу из кеша')
  assert.equal(agents.querySelector('.state-skeleton'), null, 'скелетон при переключении не показывается')
  agentsGate.resolve()
  await settle()
  assert.equal(calls.agents, 2, 'тихий повтор после открытия вкладки')

  // Журнал: та же проверка на live-ленте.
  const journalGate = deferred()
  block.journal = journalGate.promise
  await click(tabLink(hostElement, 'Журнал'))
  const journal = hostElement.querySelector('.orch-journal')
  assert.ok(journal.querySelector('.journal-live'), 'лента уже на экране')
  assert.equal(journal.querySelector('.state-skeleton'), null, 'скелетона журнала нет')
  journalGate.resolve()
  await settle()

  // Метрики: кеш прогрева отдаёт данные до ответа повтора.
  const metricsGate = deferred()
  block.metrics = metricsGate.promise
  await click(tabLink(hostElement, 'Метрики'))
  const metrics = hostElement.querySelector('.orch-metrics')
  assert.ok(metrics, 'экран метрик смонтирован')
  assert.equal(metrics.querySelector('.state-skeleton'), null, 'скелетона метрик нет')
  metricsGate.resolve()
  await settle()
  assert.equal(calls.metrics, 2, 'тихий повтор метрик')
})

test('k5974: в скрытой вкладке прогрев не идёт, на возврате выполняется', async (t) => {
  t.after(() => { delete document.hidden })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })

  const { transport, calls } = fakeTransport()
  await mount(React.createElement(AppShell, { transport }))
  await settle()

  assert.equal(calls.board, 1, 'открытый экран делает свою первую загрузку')
  assert.deepEqual([calls.agents, calls.pool, calls.journal, calls.metrics], [0, 0, 0, 0], 'в фоне прогрев ждёт')

  delete document.hidden
  await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')) })
  await settle()
  assert.deepEqual([calls.agents, calls.pool, calls.journal, calls.metrics], [1, 1, 1, 1], 'возврат прогрел ленты один раз')
})
