/**
 * k5973 · Доска и боковая панель на одном /board: общий источник данных,
 * одинаковый счётчик In Progress и взаимное обновление после мутаций.
 * node:test + happy-dom + react-dom/client; JSX модулей грузится esbuild-хуком.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import { afterEach, test } from 'node:test'

import { transformSync } from 'esbuild'
import { Window } from 'happy-dom'
import React from 'react'

registerHooks({
  load(url, context, nextLoad) {
    const pathname = new URL(url).pathname
    if (!pathname.endsWith('.jsx')) return nextLoad(url, context)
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
globalThis.HTMLElement = window.HTMLElement
globalThis.Node = window.Node
globalThis.Event = window.Event
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { BoardView } = await import('./board.jsx')
const { SidebarScreen } = await import('./sidebar.jsx')

const card = (id, columnId, extra = {}) => ({
  id,
  title: 'Задача ' + id,
  columnId,
  column: null,
  type: 'feat',
  priority: 'P2',
  status: 'waiting',
  statusReason: null,
  tags: [],
  complexity: 'C2',
  agent: null,
  model: null,
  release: null,
  parent: null,
  orderNo: null,
  ...extra,
})

const SETTINGS = {
  pool: { models: [{ model: 'sub/subq-savant-1.4', count: 1 }] },
  board: { mode: 'kanban', intakeOpen: false, stop: false },
  flow: { manualMode: false },
}

/** Транспорт с живой доской: move меняет колонку, board отдаёт текущее состояние. */
function syncTransport() {
  const board = {
    columns: [
      { id: 'todo', title: 'Todo', position: 0, wipLimit: null, cards: 1 },
      { id: 'in_progress', title: 'In Progress', position: 1, wipLimit: 3, cards: 2 },
      { id: 'done', title: 'Done', position: 2, wipLimit: null, cards: 0 },
    ],
    cards: [
      card('k1', 'in_progress', { status: 'running', agent: 'coder-1m', model: 'sub/subq-savant-1.4' }),
      card('k2', 'in_progress'),
      card('k3', 'todo'),
    ],
  }
  const calls = { board: 0, move: [] }
  return {
    board,
    calls,
    transport: {
      async board() {
        calls.board += 1
        return structuredClone(board)
      },
      async move(params) {
        calls.move.push(params)
        const item = board.cards.find((entry) => entry.id === params.id)
        if (item) item.columnId = params.columnId
        return { ok: true }
      },
      async settings() { return { settings: structuredClone(SETTINGS) } },
    },
  }
}

let roots = []
let hosts = []

afterEach(async () => {
  for (const root of roots) await act(async () => { root.unmount() })
  for (const host of hosts) host.remove()
  roots = []
  hosts = []
  document.body.innerHTML = ''
})

/** Обе панели в одном документе и с общим транспортом - как в AppShell. */
async function mountBoth(transport) {
  const boardHost = document.createElement('div')
  const sideHost = document.createElement('div')
  document.body.append(boardHost, sideHost)
  const boardRoot = createRoot(boardHost)
  const sideRoot = createRoot(sideHost)
  roots = [boardRoot, sideRoot]
  hosts = [boardHost, sideHost]
  await act(async () => {
    boardRoot.render(React.createElement(BoardView, { transport }))
    sideRoot.render(React.createElement(SidebarScreen, { transport }))
  })
  return { boardHost, sideHost }
}

const flush = async () => { await act(async () => {}) }

/** «в работе N» из футера Доски. */
function boardInProgress(host) {
  const match = host.querySelector('.panel-footer')?.textContent.match(/в работе (\d+)/)
  return match ? Number(match[1]) : null
}

/** Счётчик группы In Progress в боковой панели. */
function sidebarInProgress(host) {
  const group = [...host.querySelectorAll('.sb-group')]
    .find((node) => node.querySelector('.sb-group-name')?.textContent === 'In Progress')
  return group ? Number(group.querySelector('.sb-count').textContent) : null
}

/** Drag-and-drop без DragEvent: dataTransfer - обычный объект, drop бьёт по телу колонки. */
async function drag(host, cardId, columnId) {
  const node = [...host.querySelectorAll('.task-card')]
    .find((cardNode) => cardNode.getAttribute('aria-label')?.startsWith(cardId + ':'))
  assert.ok(node, 'нечего тащить: ' + cardId)
  const dataTransfer = { data: {}, effectAllowed: '', setData(type, value) { this.data[type] = value } }
  await act(async () => {
    const event = new window.Event('dragstart', { bubbles: true })
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
    node.dispatchEvent(event)
  })
  const body = host.querySelector('section.column[data-col="' + columnId + '"] .col-body')
  assert.ok(body, 'нет колонки ' + columnId)
  await act(async () => {
    const event = new window.Event('drop', { bubbles: true })
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
    body.dispatchEvent(event)
  })
  await flush()
}

test('k5973: Доска и боковая панель на одном /board дают одинаковый счётчик In Progress', async () => {
  const { transport } = syncTransport()
  const { boardHost, sideHost } = await mountBoth(transport)

  assert.equal(boardInProgress(boardHost), 2)
  assert.equal(sidebarInProgress(sideHost), 2)
})

test('k5973: перенос карточки на Доске обновляет обе панели', async () => {
  const { transport, calls } = syncTransport()
  const { boardHost, sideHost } = await mountBoth(transport)
  const before = calls.board

  await drag(boardHost, 'k1', 'todo')

  assert.deepEqual(calls.move.map((entry) => [entry.id, entry.columnId]), [['k1', 'todo']])
  assert.ok(calls.board > before, 'после мутации доска перечитана')
  assert.equal(boardInProgress(boardHost), 1)
  assert.equal(sidebarInProgress(sideHost), 1, 'боковая панель обновилась без своего запроса-инициатора')
})

test('k5973: обновление Доски (другой актор закрыл карточку) обновляет и боковую панель', async () => {
  const { transport, board } = syncTransport()
  const { boardHost, sideHost } = await mountBoth(transport)

  board.cards.find((entry) => entry.id === 'k2').columnId = 'done'
  await act(async () => { boardHost.querySelector('.panel-footer .btn').click() })
  await flush()

  assert.equal(boardInProgress(boardHost), 1)
  assert.equal(sidebarInProgress(sideHost), 1)
})
