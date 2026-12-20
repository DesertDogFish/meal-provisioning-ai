/**
 * S7 · sidebar.jsx: рендер боковой панели на happy-dom с фейковым транспортом.
 * node:test + react-dom/client; JSX модуля грузится esbuild-хуком.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'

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
globalThis.MouseEvent = window.MouseEvent
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { ToolError, createTransport } = await import('../transport.js')
const { SidebarScreen, path, label, Component, default: descriptor } = await import('./sidebar.jsx')
const { default: SIDEBAR_CSS } = await import('../styles/sidebar-css.js')

const COLUMNS = [
  { id: 'triage', title: 'Triage', position: 0, wipLimit: null, cards: 2 },
  { id: 'todo', title: 'Todo', position: 1, wipLimit: null, cards: 0 },
  { id: 'in_progress', title: 'In Progress', position: 2, wipLimit: 3, cards: 2 },
  { id: 'review', title: 'Review', position: 3, wipLimit: 4, cards: 1 },
  { id: 'testing', title: 'Testing', position: 4, wipLimit: 4, cards: 0 },
  { id: 'pre_release', title: 'Pre-release', position: 5, wipLimit: 2, cards: 0 },
  { id: 'done', title: 'Done', position: 6, wipLimit: null, cards: 1 },
  { id: 'archive', title: 'Archive', position: 7, wipLimit: null, cards: 1 },
]

const card = (id, columnId, extra = {}) => ({
  id, title: 'Задача ' + id, columnId, column: null, type: 'feat', priority: 'P2',
  status: 'waiting', tags: [], complexity: 2, agent: null, model: null, release: null, ...extra,
})

const CARDS = [
  card('k1', 'triage'),
  card('k2', 'triage'),
  card('k3', 'in_progress', { status: 'running', agent: 'coder-1m', model: 'SubQ Savant 1.4', release: 'rel-17.12' }),
  card('k4', 'in_progress', { model: 'opencode-go/deepseek-v4.1-flash', release: 'rel-17.12' }),
  card('k5', 'review', { status: 'running', model: 'opencode-go/deepseek-v4.1-flash', release: 'rel-16.12' }),
  card('k6', 'done', { release: 'rel-17.12' }),
  card('k7', 'archive'),
]

const SETTINGS = {
  pool: {
    models: [
      { model: 'sub/subq-savant-1.4', count: 1 },
      { model: 'opencode-go/deepseek-v4.1-flash', count: 2 },
    ],
  },
  board: { mode: 'kanban', intakeOpen: true, stop: false },
  flow: { manualMode: false },
}

/** Транспорт-фейк: первый board может упасть - проверяется S10 и повтор. */
function fakeTransport({ failBoard = 0, cards = CARDS, columns = COLUMNS } = {}) {
  const calls = []
  let failures = failBoard
  return {
    calls,
    async board() {
      calls.push('board')
      if (failures > 0) { failures -= 1; throw new ToolError('OFFLINE', 'нет связи с панелью') }
      return { columns, cards }
    },
    async settings() { calls.push('settings'); return { settings: SETTINGS } },
  }
}

/** Транспорт-фейк с живыми настройками: settingsChange меняет store, settings отдаёт новое состояние. */
function leverTransport({ failChange = null } = {}) {
  const calls = []
  const current = {
    pool: SETTINGS.pool,
    board: { ...SETTINGS.board },
    flow: { ...SETTINGS.flow },
  }
  return {
    calls,
    async board() { calls.push({ name: 'board' }); return { columns: COLUMNS, cards: CARDS } },
    async settings() {
      calls.push({ name: 'settings' })
      return { settings: { pool: current.pool, board: { ...current.board }, flow: { ...current.flow } } }
    },
    async settingsChange(args) {
      calls.push({ name: 'settingsChange', args })
      if (failChange) throw failChange
      const [section, field] = args.key.split('.')
      current[section][field] = args.value
      return { ok: true, changed: true, key: args.key }
    },
  }
}

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}

async function mount(transport, props = {}) {
  const host = window.document.createElement('div')
  window.document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(SidebarScreen, { transport, ...props })) })
  return {
    host,
    async click(node) {
      assert.ok(node, 'клик по отсутствующему элементу')
      await act(async () => { node.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
    },
    async unmount() { await act(async () => { root.unmount() }); host.remove() },
  }
}

const text = (host, selector) => host.querySelector(selector)?.textContent ?? ''

test('маршрут /sidebar: контейнер S7 с пулом, релизом, стеком, полосами и рычагами', async () => {
  const view = await mount(fakeTransport())
  assert.ok(view.host.querySelector('.orch-sb'))
  assert.equal(text(view.host, '.sb-pool-label'), 'Пул 2/3')
  assert.equal(view.host.querySelectorAll('.pd').length, 3)
  assert.equal(view.host.querySelectorAll('.pd.on').length, 2)
  // Имя модели короткое, полное - в тултипе
  assert.deepEqual([...view.host.querySelectorAll('.sb-pool-name')].map((node) => node.textContent), ['savant', 'flash'])
  assert.match(view.host.querySelector('.sb-pool-group').getAttribute('data-tip'), /sub\/subq-savant-1\.4/)
  assert.equal(text(view.host, '.sb-release'), 'rel-17.12')
  assert.equal(view.host.querySelector('.sb-open').getAttribute('href'), '#/board')
  assert.ok(view.host.querySelector('.sb-board'), 'нет скролла стека')
  assert.deepEqual(
    [...view.host.querySelectorAll('.sb-board .sb-group-name')].map((node) => node.textContent),
    ['Todo', 'In Progress', 'Review', 'Testing', 'Pre-release'],
  )
  assert.deepEqual(
    [...view.host.querySelectorAll('.sb-strip')].map((node) => node.getAttribute('data-strip')),
    ['triage', 'done', 'archive'],
  )
  const levers = [...view.host.querySelectorAll('.sb-levers .sb-icon-btn')]
  assert.deepEqual(levers.map((node) => node.getAttribute('data-lever')), ['mode', 'intake', 'manual', 'stop'])
  assert.ok(levers.at(-1).classList.contains('is-danger'))
  assert.match(levers.at(-1).getAttribute('data-tip'), /Стоп/)
  await view.unmount()
})

test('Triage выезжает по полосе и сворачивается', async () => {
  const view = await mount(fakeTransport())
  assert.equal(view.host.querySelector('.sb-flyout'), null)
  await view.click(view.host.querySelector('[data-strip="triage"]'))
  const flyout = view.host.querySelector('.sb-flyout-left')
  assert.ok(flyout)
  assert.ok(view.host.querySelector('.sb-scrim'))
  assert.deepEqual([...flyout.querySelectorAll('.sb-card-id')].map((node) => node.textContent), ['k1', 'k2'])
  await view.click(flyout.querySelector('.sb-flyout-head .sb-icon-btn'))
  assert.equal(view.host.querySelector('.sb-flyout'), null)
  assert.equal(view.host.querySelector('.sb-scrim'), null)
  await view.unmount()
})

test('Done/Archive: вкладки переключают списки', async () => {
  const view = await mount(fakeTransport())
  await view.click(view.host.querySelector('[data-strip="done"]'))
  let flyout = view.host.querySelector('.sb-flyout-right')
  assert.ok(flyout)
  assert.equal(flyout.querySelector('[data-tab="done"]').getAttribute('aria-selected'), 'true')
  assert.deepEqual([...flyout.querySelectorAll('.sb-flyout-body .sb-card-id')].map((node) => node.textContent), ['k6'])
  await view.click(flyout.querySelector('[data-tab="archive"]'))
  flyout = view.host.querySelector('.sb-flyout-right')
  assert.equal(flyout.querySelector('[data-tab="archive"]').getAttribute('aria-selected'), 'true')
  assert.deepEqual([...flyout.querySelectorAll('.sb-flyout-body .sb-card-id')].map((node) => node.textContent), ['k7'])
  await view.unmount()
})

test('Archive: полоса сразу открывает вкладку Archive', async () => {
  const view = await mount(fakeTransport())
  await view.click(view.host.querySelector('[data-strip="archive"]'))
  const flyout = view.host.querySelector('.sb-flyout-right')
  assert.ok(flyout)
  assert.equal(flyout.querySelector('[data-tab="archive"]').getAttribute('aria-selected'), 'true')
  assert.deepEqual([...flyout.querySelectorAll('.sb-flyout-body .sb-card-id')].map((node) => node.textContent), ['k7'])
  await view.unmount()
})

test('Esc и клик по scrim закрывают выезжающую панель', async () => {
  const view = await mount(fakeTransport())
  await view.click(view.host.querySelector('[data-strip="triage"]'))
  assert.ok(view.host.querySelector('.sb-flyout-left'))
  await act(async () => {
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  assert.equal(view.host.querySelector('.sb-flyout'), null)

  await view.click(view.host.querySelector('[data-strip="triage"]'))
  assert.ok(view.host.querySelector('.sb-scrim'))
  await view.click(view.host.querySelector('.sb-scrim'))
  assert.equal(view.host.querySelector('.sb-flyout'), null)
  assert.equal(view.host.querySelector('.sb-scrim'), null)
  await view.unmount()
})

test('карточка: тип, критичность, статус и мета', async () => {
  const view = await mount(fakeTransport())
  const cards = [...view.host.querySelectorAll('.sb-board .sb-card')]
  assert.equal(cards[0].getAttribute('data-type'), 'feat')
  assert.equal(cards[0].getAttribute('data-priority'), 'P2')
  assert.equal(cards[0].getAttribute('data-status'), 'running')
  assert.ok(cards[0].querySelector('.sb-crit-dot'))
  assert.ok(cards[0].querySelector('.sb-status[data-status="running"] svg'))
  assert.match(cards[0].querySelector('.sb-card-meta').textContent, /coder-1m/)
  // Без агента и меток мета остаётся: статус есть у каждой карточки
  assert.ok(cards[1].querySelector('.sb-card-meta .sb-status'))
  await view.unmount()
})

test('две колонки: слева Todo, справа In Progress → Pre-release; эпик раскрывает подзадачи', async () => {
  const cards = [
    card('e1', 'todo', { parent: null }),
    card('e1-1', 'todo', { parent: 'e1', orderNo: 1 }),
    card('e1-2', 'in_progress', { parent: 'e1', orderNo: 2, status: 'done' }),
    card('k8', 'in_progress', { status: 'running' }),
  ]
  const view = await mount(fakeTransport({ cards }))
  const left = view.host.querySelector('.sb-col-left')
  const right = view.host.querySelector('.sb-col-right')
  assert.ok(left && right)
  assert.deepEqual([...left.querySelectorAll('.sb-group-name')].map((n) => n.textContent), ['Todo'])
  assert.deepEqual([...right.querySelectorAll('.sb-group-name')].map((n) => n.textContent), ['In Progress', 'Review', 'Testing', 'Pre-release'])
  // Ребёнок из колонки эпика не дублируется отдельной карточкой, эпик показывает прогресс 1/2
  assert.equal(left.querySelectorAll('.sb-card').length, 0)
  assert.equal(text(left, '.sb-epic-count'), '1/2')
  assert.equal(right.querySelectorAll('.sb-epic').length, 0)
  // Ребёнок из чужой колонки (In Progress при эпике в Todo) остаётся в своей группе
  assert.deepEqual([...right.querySelectorAll('.sb-card-id')].map((node) => node.textContent), ['e1-2', 'k8'])
  // Клик по эпику раскрывает подзадачи
  await view.click(left.querySelector('.sb-epic-head'))
  const kids = [...left.querySelectorAll('.sb-epic-children .sb-card-id')].map((n) => n.textContent)
  assert.deepEqual(kids, ['e1-1', 'e1-2'])
  assert.equal(left.querySelector('.sb-epic-head').getAttribute('aria-expanded'), 'true')
  await view.unmount()
})

test('k6027: In Progress не пустеет, когда все карточки - дети эпика из Todo', async () => {
  const cards = [
    card('e1', 'todo'),
    card('e1-1', 'in_progress', { parent: 'e1', orderNo: 1, status: 'running', agent: 'coder-1m' }),
    card('e1-2', 'in_progress', { parent: 'e1', orderNo: 2, status: 'blocked' }),
  ]
  const view = await mount(fakeTransport({ cards }))
  const group = [...view.host.querySelectorAll('.sb-group')]
    .find((node) => node.querySelector('.sb-group-name')?.textContent === 'In Progress')
  assert.ok(group, 'нет группы In Progress')
  assert.equal(group.querySelector('.sb-count').textContent, '2')
  assert.deepEqual([...group.querySelectorAll('.sb-card-id')].map((node) => node.textContent), ['e1-1', 'e1-2'])
  assert.equal(group.querySelector('.sb-empty'), null, 'In Progress показывает пустое состояние вместо карточек')
  await view.unmount()
})

test('k6027: карточка In Progress отдаёт id, заголовок, агента и статус', async () => {
  const view = await mount(fakeTransport())
  const group = [...view.host.querySelectorAll('.sb-group')]
    .find((node) => node.querySelector('.sb-group-name')?.textContent === 'In Progress')
  const rows = [...group.querySelectorAll('.sb-card')]
  assert.deepEqual(rows.map((node) => node.querySelector('.sb-card-id').textContent), ['k3', 'k4'])
  assert.deepEqual(rows.map((node) => node.querySelector('.sb-card-title').textContent), ['Задача k3', 'Задача k4'])
  assert.deepEqual(rows.map((node) => node.getAttribute('data-status')), ['running', 'waiting'])
  assert.deepEqual(rows.map((node) => node.querySelector('.sb-card-agent')?.textContent ?? null), ['coder-1m', null])
  assert.deepEqual(rows.map((node) => node.querySelector('.sb-status').getAttribute('data-status')), ['running', 'waiting'])
  assert.equal(group.querySelector('.sb-count').textContent, '2', 'счётчик расходится со списком')
  await view.unmount()
})

test('k6027: пустая колонка In Progress - счётчик 0 и пустое состояние', async () => {
  const view = await mount(fakeTransport({ cards: [card('k1', 'todo')] }))
  const group = [...view.host.querySelectorAll('.sb-group')]
    .find((node) => node.querySelector('.sb-group-name')?.textContent === 'In Progress')
  assert.ok(group, 'нет группы In Progress')
  assert.equal(group.querySelector('.sb-count').textContent, '0')
  assert.equal(group.querySelectorAll('.sb-card').length, 0)
  assert.equal(group.querySelector('.sb-empty')?.textContent, 'Карточек нет')
  await view.unmount()
})

test('standalone (better-sidebar): S7 обёрнут в .orch-panel-root с токенами и темой', async () => {
  const view = await mount(fakeTransport(), { standalone: true })
  const root = view.host.querySelector('.orch-panel-root')
  assert.ok(root, 'нет обёртки .orch-panel-root — токены не определены')
  assert.equal(root.getAttribute('data-theme'), 'light')
  assert.ok(root.querySelector('.orch-sb'), 'панель S7 не внутри обёртки')
  await view.unmount()
})

test('CSS: панель тянется по ширине контейнера, две колонки доски и широкий выезд', () => {
  assert.match(SIDEBAR_CSS, /width:\s*100%/)
  assert.doesNotMatch(SIDEBAR_CSS, /max-width:\s*480px/)
  assert.match(SIDEBAR_CSS, /@scope \(\.orch-sb\)/)
  assert.match(SIDEBAR_CSS, /\.sb-board\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/)
  assert.match(SIDEBAR_CSS, /\.sb-flyout\s*\{[^}]*width:\s*calc\(100% - 20px\)/)
  assert.match(SIDEBAR_CSS, /\.sb-flyout-list\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill/)
  // Пунктир в сайдбаре тонкий и приглушённый (1px + color-mix с border)
  assert.match(SIDEBAR_CSS, /\.sb-epic-children \.sb-card\s*\{[^}]*border-width:\s*1px;[^}]*border-style:\s*dashed/)
  assert.match(SIDEBAR_CSS, /\.sb-epic-children \.sb-card\s*\{[^}]*color-mix\(in srgb, var\(--epic-color\) 55%, var\(--border\)\)/)
})

test('S10: ошибка связи показана, повтор перезагружает панель', async () => {
  const transport = fakeTransport({ failBoard: 1 })
  const view = await mount(transport)
  assert.ok(view.host.querySelector('.offline-bar'))
  assert.match(text(view.host, '.offline-bar'), /Нет связи с плагином/)
  const retry = [...view.host.querySelectorAll('button')].find((node) => node.textContent.includes('Повторить'))
  await view.click(retry)
  assert.equal(transport.calls.filter((call) => call === 'board').length, 2)
  assert.ok(view.host.querySelector('.sb-head'), 'после повтора панель не отрисовалась')
  await view.unmount()
})

test('транспорт: settingsChange шлёт POST /api/orchestrator/settings/change с телом', async () => {
  const requests = []
  const transport = createTransport({
    location: { search: '' },
    fetchImpl: async (url, init) => {
      requests.push({ url, init })
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, changed: true, key: 'board.mode' }) }
    },
  })
  const answer = await transport.settingsChange({ key: 'board.mode', value: 'release', ownerInstruction: null })
  assert.equal(answer.changed, true)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].url, '/api/orchestrator/settings/change')
  assert.equal(requests[0].init.method, 'POST')
  assert.equal(requests[0].init.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(requests[0].init.body), { key: 'board.mode', value: 'release', ownerInstruction: null })
})

test('рычаги: клик меняет настройку через settingsChange и перезагружает состояние', async () => {
  const transport = leverTransport()
  const view = await mount(transport)
  const lever = (id) => view.host.querySelector('[data-lever="' + id + '"]')

  await view.click(lever('mode'))
  await flush()
  assert.match(lever('mode').getAttribute('data-tip'), /Режим: Релизы/)
  assert.equal(lever('mode').getAttribute('aria-pressed'), 'false')

  await view.click(lever('intake'))
  await flush()
  assert.match(lever('intake').getAttribute('data-tip'), /закрыт/)
  assert.equal(lever('intake').getAttribute('aria-pressed'), 'false')

  await view.click(lever('manual'))
  await flush()
  assert.match(lever('manual').getAttribute('data-tip'), /включён/)
  assert.equal(lever('manual').getAttribute('aria-pressed'), 'true')

  await view.click(lever('stop'))
  await flush()
  assert.match(lever('stop').getAttribute('data-tip'), /Стоп: этапы не берут новые карточки/)
  assert.equal(lever('stop').getAttribute('aria-pressed'), 'true')
  const toggles = transport.calls.filter((call) => call.name === 'settingsChange')
  assert.deepEqual(toggles.map((call) => call.args), [
    { key: 'board.mode', value: 'release', ownerInstruction: null },
    { key: 'board.intakeOpen', value: false, ownerInstruction: null },
    { key: 'flow.manualMode', value: true, ownerInstruction: null },
    { key: 'board.stop', value: true, ownerInstruction: null },
  ])
  assert.equal(transport.calls.filter((call) => call.name === 'settings').length, 5)
  await view.unmount()
})

test('рычаги: отказ settingsChange показан в alert, состояние не меняется', async () => {
  const transport = leverTransport({ failChange: new ToolError('SETTINGS_FORBIDDEN', 'нет права менять настройку') })
  const view = await mount(transport)
  const lever = (id) => view.host.querySelector('[data-lever="' + id + '"]')
  await view.click(lever('manual'))
  await flush()
  const alert = view.host.querySelector('[role="alert"]')
  assert.ok(alert, 'нет сообщения об отказе')
  assert.match(alert.textContent, /Не удалось переключить «Ручной режим»: нет права менять настройку/)
  assert.match(lever('manual').getAttribute('data-tip'), /выключен/)
  assert.equal(lever('manual').hasAttribute('disabled'), false)
  assert.equal(transport.calls.filter((call) => call.name === 'settingsChange').length, 1)
  assert.equal(transport.calls.filter((call) => call.name === 'settings').length, 1)
  await view.unmount()
})

test('дескриптор маршрута: path, label, Component', () => {
  assert.equal(path, '/sidebar')
  assert.equal(label, 'Боковая')
  assert.equal(Component, SidebarScreen)
  assert.deepEqual(descriptor, { path, label, Component })
})
