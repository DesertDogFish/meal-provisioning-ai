/**
 * S2 · board.jsx: доска на фикстуре ответа GET /board (8 колонок, 10 карточек),
 * фильтры, перенос карточки и вход плагина (2 регистрации слотов).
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

// Документ нужен react-dom/client до его импорта, поэтому импорты ниже - динамические.
const window = new Window()
globalThis.window = window
globalThis.document = window.document
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { BoardView } = await import('./board.jsx')
const { default: entryPlugin } = await import('../entry.jsx')

const COLUMN_DEFS = [
  ['triage', 'Triage', null],
  ['todo', 'Todo', 6],
  ['in_progress', 'In Progress', 3],
  ['review', 'Review', 4],
  ['testing', 'Testing', 4],
  ['pre_release', 'Pre-release', 2],
  ['done', 'Done', 20],
  ['archive', 'Archive', null],
]

/** Краткая карточка в контракте tools.find, как её отдаёт GET /board. */
function briefCard(id, columnId, overrides = {}) {
  const column = COLUMN_DEFS.find(([cid]) => cid === columnId)
  return {
    id,
    title: 'Карточка ' + id,
    columnId,
    column: column[1],
    type: 'feat',
    priority: 'P2',
    status: 'waiting',
    statusReason: null,
    tags: [],
    complexity: 'C2',
    agent: 'coder-1m',
    model: 'savant',
    release: null,
    parent: null,
    orderNo: null,
    ...overrides,
  }
}

const CARDS = [
  briefCard('k1', 'triage', { type: 'bug', priority: 'P1', status: 'blocked', tags: ['ui'], agent: 'coder-2j' }),
  briefCard('k2', 'todo', { status: 'running' }),
  briefCard('k3', 'todo', { type: 'docs', priority: 'P3', complexity: 'C1' }),
  briefCard('k4', 'in_progress', { type: 'process', priority: 'P0', status: 'blocked' }),
  briefCard('k5', 'review', { type: 'ci', priority: 'P1', status: 'done' }),
  briefCard('k6', 'testing', { type: 'tech', status: 'waiting' }),
  briefCard('k7', 'pre_release', { status: 'done' }),
  briefCard('k8', 'done', { type: 'bug', status: 'done' }),
  briefCard('k9', 'archive', { type: 'docs', status: 'done', tags: ['store'] }),
  briefCard('k10', 'todo', { status: 'waiting', agent: 'lead' }),
]

const BOARD = {
  columns: COLUMN_DEFS.map(([id, title, wipLimit], position) => ({
    id,
    title,
    position,
    wipLimit,
    cards: CARDS.filter((card) => card.columnId === id).length,
  })),
  cards: CARDS,
}

/**
 * Фейковый транспорт панели: board отдаёт копию доски, move меняет колонку.
 * failBoard(callNumber) -> Error | null управляет сбоями без сети и HTTP.
 */
function fakeTransport({ failBoard, board: source = BOARD } = {}) {
  const calls = { board: 0, move: [], card: [] }
  const board = structuredClone(source)
  const transport = {
    board: async () => {
      calls.board += 1
      const failure = failBoard ? failBoard(calls.board) : null
      if (failure) throw failure
      return board
    },
    move: async (params) => {
      calls.move.push(params)
      const card = board.cards.find((item) => item.id === params.id)
      if (card) card.columnId = params.columnId
      return { ok: true }
    },
    card: async (id) => {
      calls.card.push(id)
      return {
        id,
        title: 'Карточка ' + id,
        note: '',
        tags: [],
        comments: [],
        events: [],
        attachments: [],
        children: [],
      }
    },
  }
  return { transport, calls, board }
}

let root = null
let host = null

/** Монтирование с ожиданием эффектов: act дожидает загрузку доски из транспорта. */
async function mount(element) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root.render(element) })
  return host
}

/** Пустой act: дожимает микротаски (move -> reload -> board). */
async function flush() {
  await act(async () => {})
}

async function click(element) {
  await act(async () => { element.click() })
}

async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

async function choose(select, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(select, value)
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
}

/** Drag-and-drop без DragEvent: dataTransfer - обычный объект, drop бьёт по телу колонки. */
async function dragNode(hostElement, node, columnId) {
  assert.ok(node, 'нечего тащить')
  const dataTransfer = { data: {}, effectAllowed: '', setData(type, value) { this.data[type] = value } }
  await act(async () => {
    const event = new window.Event('dragstart', { bubbles: true })
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
    node.dispatchEvent(event)
  })
  const body = hostElement.querySelector('section.column[data-col="' + columnId + '"] .col-body')
  assert.ok(body, 'нет колонки ' + columnId)
  await act(async () => {
    const event = new window.Event('drop', { bubbles: true })
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
    body.dispatchEvent(event)
  })
  await flush()
}

async function drag(hostElement, cardId, columnId) {
  const card = [...hostElement.querySelectorAll('.task-card')]
    .find((node) => node.getAttribute('aria-label')?.startsWith(cardId + ':'))
  assert.ok(card, 'нет карточки ' + cardId)
  await dragNode(hostElement, card, columnId)
}

/** id карточек колонки в порядке разметки. */
function cardsIn(hostElement, columnId) {
  return [...hostElement.querySelectorAll('section.column[data-col="' + columnId + '"] .task-card')]
    .map((node) => node.getAttribute('aria-label')?.split(':')[0])
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('вход плагина: две регистрации слотов - main и sidebar.panellist', () => {
  const registered = []
  const ctx = {
    slots: {
      inject(ownerKey, install) { return install() ?? (() => {}) },
      register(options) { registered.push(options); return () => {} },
    },
    effect(effect) { return effect() ?? (() => {}) },
  }
  entryPlugin.apply(ctx)
  assert.deepEqual(registered.map((item) => item.name), ['main', 'sidebar.panellist'])
  assert.equal(registered[0].key, 'orchestrator')
  assert.equal(registered[1].id, 'orchestrator')
})

test('вход плагина: вкладка в Better Sidebar через ctx.betterSidebar.registerTab', () => {
  const tabs = []
  const ctx = {
    slots: {
      inject(ownerKey, install) { return install() ?? (() => {}) },
      register() { return () => {} },
    },
    effect(effect) { return effect() ?? (() => {}) },
    plugin(spec) {
      spec.apply({
        betterSidebar: { registerTab(descriptor) { tabs.push(descriptor); return () => {} } },
        effect(effect) { return effect() ?? (() => {}) },
      })
    },
  }
  entryPlugin.apply(ctx)
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].id, 'dsh-orchestrator:orchestrator')
  assert.equal(tabs[0].title(), 'Оркестратор')
  assert.equal(tabs[0].single, true)
})

test('вход плагина: без сервиса Better Sidebar плагин не падает', () => {
  const registered = []
  const ctx = {
    slots: {
      inject(ownerKey, install) { return install() ?? (() => {}) },
      register(options) { registered.push(options); return () => {} },
    },
    effect(effect) { return effect() ?? (() => {}) },
    plugin() {},
  }
  entryPlugin.apply(ctx)
  assert.equal(registered.length, 2)
})

test('доска: 8 колонок, 10 карточек, счётчики и WIP из ответа /board', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  const columns = [...hostElement.querySelectorAll('section.column')]
  assert.deepEqual(columns.map((node) => node.getAttribute('data-col')), COLUMN_DEFS.map(([id]) => id))
  assert.equal(hostElement.querySelectorAll('.task-card').length, CARDS.length)
  assert.deepEqual(columns.map((node) => node.querySelector('.count-chip').textContent), ['1', '3', '1', '1', '1', '1', '1', '1'])
  assert.equal(
    hostElement.querySelector('section.column[data-col="todo"] .col-wip').textContent.replace(/\s+/g, ' ').trim(),
    '3 / 6',
  )
  assert.equal(hostElement.querySelector('section.column[data-col="triage"] .col-wip'), null)
  assert.ok(hostElement.querySelector('.toolbar'))
  assert.ok(hostElement.querySelector('.scope-line').textContent.includes('релизы не подключены'))
  assert.ok(hostElement.querySelector('.panel-footer').textContent.includes('карточек 10'))
  assert.ok(hostElement.querySelector('.panel-footer').textContent.includes('колонок 8'))
})

/** Карточка доски по id из aria-label («k2: заголовок»). */
function cardOf(hostElement, id) {
  return [...hostElement.querySelectorAll('.task-card')]
    .find((node) => node.getAttribute('aria-label')?.startsWith(id + ':'))
}

/** CSS, который доска реально положила в документ (все style-блоки). */
function cssOf(hostElement) {
  return [...hostElement.querySelectorAll('style')].map((node) => node.textContent).join('\n')
}

test('статусы: data-status на карточке и иконке, CSS макета с анимациями в документе', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  const blocked = cardOf(hostElement, 'k1')
  assert.equal(blocked.getAttribute('data-status'), 'blocked')
  assert.equal(blocked.querySelector('.status-i').getAttribute('data-status'), 'blocked')
  const running = cardOf(hostElement, 'k2')
  assert.equal(running.getAttribute('data-status'), 'running')
  assert.equal(running.querySelector('.status-i').getAttribute('data-status'), 'running')
  assert.equal(cardOf(hostElement, 'k10').getAttribute('data-status'), 'waiting')

  const css = cssOf(hostElement)
  for (const name of ['tc-border-run', 'tc-blocked-glow', 'board-spin', 'board-breathe', 'board-sway']) {
    assert.ok(css.includes('@keyframes ' + name), 'нет keyframes ' + name)
    assert.ok(css.includes('animation: ' + name), 'нет триггера ' + name)
  }
  assert.ok(css.includes('@scope (.orch-epic)'), 'CSS стека эпика не подключён к доске')
})

test('статус меняется: атрибут карточки и иконки обновляются после перечитывания доски', async () => {
  const { transport, board } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  assert.equal(cardOf(hostElement, 'k2').getAttribute('data-status'), 'running')
  board.cards.find((card) => card.id === 'k2').status = 'done'
  await click(hostElement.querySelector('.panel-footer .btn'))
  await flush()

  assert.equal(cardOf(hostElement, 'k2').getAttribute('data-status'), 'done')
  assert.equal(cardOf(hostElement, 'k2').querySelector('.status-i').getAttribute('data-status'), 'done')
})

test('эпик-стек: статусы карточки эпика и детей, текущий ребёнок по running', async () => {
  const { transport, board } = fakeTransport({ board: EPIC_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  const epicCard = hostElement.querySelector('.d1-epic .task-card')
  assert.equal(epicCard.getAttribute('data-status'), 'waiting')
  assert.equal(epicCard.getAttribute('data-epic'), 'mint')
  assert.equal(epicCard.querySelector('.status-i').getAttribute('data-status'), 'waiting')
  assert.equal(cardOf(hostElement, 'k21'), undefined, 'ребёнок в колонке эпика не дублируется отдельной карточкой')
  assert.equal(cardOf(hostElement, 'k22').getAttribute('data-epic-role'), 'child')
  assert.equal(cardOf(hostElement, 'k22').getAttribute('data-epic'), 'mint')
  assert.equal(cardOf(hostElement, 'k30').getAttribute('data-epic-role'), null)

  await click(epicCard)
  const childOf = (id) => [...hostElement.querySelectorAll('.d1-epic-child')]
    .find((node) => node.querySelector('.tc-id')?.textContent === id)
  assert.equal(childOf('k22').querySelector('.status-i').getAttribute('data-status'), 'running')
  assert.ok(childOf('k22').classList.contains('is-current'))
  assert.equal(childOf('k21').querySelector('.status-i').getAttribute('data-status'), 'waiting')
  assert.equal(childOf('k24').querySelector('.status-i').getAttribute('data-status'), 'done')

  board.cards.find((card) => card.id === 'k22').status = 'blocked'
  await click(hostElement.querySelector('.panel-footer .btn'))
  await flush()

  assert.equal(childOf('k22').querySelector('.status-i').getAttribute('data-status'), 'blocked')
  assert.equal(childOf('k22').classList.contains('is-current'), false)
})

test('loading: до ответа транспорта - скелетон доски из S10', async () => {
  let resolveBoard
  const transport = {
    board: () => new Promise((resolve) => { resolveBoard = resolve }),
    move: async () => ({ ok: true }),
  }
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  assert.ok(hostElement.querySelector('.state-skeleton.is-board'))
  await act(async () => { resolveBoard(structuredClone(BOARD)) })
  assert.ok(hostElement.querySelector('section.column'))
})

test('error: сбой /board показывает состояние ошибки S10 с причиной и повтором', async () => {
  const transport = {
    board: async () => { throw Object.assign(new Error('store недоступен'), { code: 'HTTP_500' }) },
    move: async () => ({ ok: true }),
  }
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  assert.ok(hostElement.querySelector('.error-icon'))
  assert.ok(hostElement.textContent.includes('store недоступен'))
  assert.ok([...hostElement.querySelectorAll('button')].some((button) => button.textContent.includes('Повторить')))
})

test('offline: сбой сети после загрузки оставляет последний снимок доски', async () => {
  let offline = false
  const transport = {
    board: async () => {
      if (offline) throw Object.assign(new Error('нет сети'), { code: 'OFFLINE' })
      return structuredClone(BOARD)
    },
    move: async () => ({ ok: true }),
  }
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  offline = true
  await click(hostElement.querySelector('.panel-footer .btn'))
  await flush()

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
  assert.equal(hostElement.querySelectorAll('.offline-col').length, 8)
  assert.ok(hostElement.textContent.includes('Доска остаётся по последнему снимку'))
})

test('поиск: фильтрует карточки по id и показывает чип сброса', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await type(hostElement.querySelector('input[aria-label="Поиск по карточкам"]'), 'k4')
  assert.deepEqual([...hostElement.querySelectorAll('.task-card')].map((node) => node.getAttribute('aria-label').split(':')[0]), ['k4'])
  assert.ok(hostElement.querySelector('.filters-bar').textContent.includes('Поиск: k4'))

  await click(hostElement.querySelector('.filter-chip button'))
  assert.equal(hostElement.querySelectorAll('.task-card').length, CARDS.length)
  assert.equal(hostElement.querySelector('.filters-bar'), null)
})

test('фильтр по типу: только выбранный тип, счётчик активных и сброс', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await choose(hostElement.querySelector('#board-filter-type'), 'bug')
  assert.deepEqual(
    [...new Set([...hostElement.querySelectorAll('.task-card')].map((node) => node.getAttribute('data-type')))],
    ['bug'],
  )
  assert.equal(hostElement.querySelectorAll('.task-card').length, 2)
  assert.equal(hostElement.querySelector('.filter-count').textContent, '1')

  await click(hostElement.querySelector('.filter-reset'))
  assert.equal(hostElement.querySelectorAll('.task-card').length, CARDS.length)
})

test('фильтры и поиск доски переживают уход с экрана и повторный монтаж', async () => {
  const storage = window.localStorage
  const previous = globalThis.localStorage
  globalThis.localStorage = storage
  storage.clear()
  try {
    const first = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
    await choose(first.querySelector('#board-filter-type'), 'bug')
    assert.equal(JSON.parse(storage.getItem('panel.ui')).boardFilters.type, 'bug')
    await act(async () => { root.unmount() })
    root = null
    first.remove()

    const second = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
    assert.equal(second.querySelector('#board-filter-type').value, 'bug')
    assert.equal(second.querySelectorAll('.task-card').length, 2)
    await type(second.querySelector('input[aria-label="Поиск по карточкам"]'), 'k8')
    assert.equal(JSON.parse(storage.getItem('panel.ui')).boardSearch, 'k8')
    assert.deepEqual(
      [...second.querySelectorAll('.task-card')].map((node) => node.getAttribute('aria-label').split(':')[0]),
      ['k8'],
    )
    await act(async () => { root.unmount() })
    root = null
    second.remove()

    const third = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
    assert.equal(third.querySelector('#board-filter-type').value, 'bug')
    assert.equal(third.querySelector('input[aria-label="Поиск по карточкам"]').value, 'k8')
    assert.deepEqual(
      [...third.querySelectorAll('.task-card')].map((node) => node.getAttribute('aria-label').split(':')[0]),
      ['k8'],
    )

    await click(third.querySelector('.filter-reset'))
    const saved = JSON.parse(storage.getItem('panel.ui'))
    assert.equal(saved.boardFilters.type, '')
    assert.equal(saved.boardSearch, '')
  } finally {
    storage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('битые фильтры и поиск доски в localStorage дают дефолты', async () => {
  const storage = window.localStorage
  const previous = globalThis.localStorage
  globalThis.localStorage = storage
  storage.clear()
  try {
    for (const raw of [
      JSON.stringify({ version: 1, boardFilters: { type: 42, evil: 'k1' }, boardSearch: 7 }),
      '{битый json',
    ]) {
      storage.setItem('panel.ui', raw)
      const hostElement = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
      assert.equal(hostElement.querySelector('#board-filter-type').value, '')
      assert.equal(hostElement.querySelector('input[aria-label="Поиск по карточкам"]').value, '')
      assert.equal(hostElement.querySelectorAll('.task-card').length, CARDS.length)
      await act(async () => { root.unmount() })
      root = null
      hostElement.remove()
    }
  } finally {
    storage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('сворачивание колонки: полоска со счётчиком, разворот возвращает колонку', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await click(hostElement.querySelector('section.column[data-col="todo"] .col-fold'))
  assert.equal(hostElement.querySelector('section.column[data-col="todo"]'), null)
  const strip = hostElement.querySelector('.col-collapsed[data-col="todo"]')
  assert.ok(strip)
  assert.equal(strip.querySelector('.col-collapsed-n').textContent, '3')

  await click(strip)
  assert.ok(hostElement.querySelector('section.column[data-col="todo"]'))
})

test('свёрнутая колонка остаётся свёрнутой после перемонтирования и сброса мусора', async () => {
  const storage = window.localStorage
  const previous = globalThis.localStorage
  globalThis.localStorage = storage
  storage.clear()
  try {
    const first = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
    await click(first.querySelector('section.column[data-col="todo"] .col-fold'))
    assert.ok(first.querySelector('.col-collapsed[data-col="todo"]'))
    await act(async () => { root.unmount() })
    root = null
    first.remove()

    const second = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
    assert.ok(second.querySelector('.col-collapsed[data-col="todo"]'), 'колонка осталась свёрнутой')
    assert.equal(second.querySelector('section.column[data-col="todo"]'), null)
    await click(second.querySelector('.col-collapsed[data-col="todo"]'))
    assert.ok(second.querySelector('section.column[data-col="todo"]'))
    await act(async () => { root.unmount() })
    root = null
    second.remove()

    const third = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
    assert.ok(third.querySelector('section.column[data-col="todo"]'), 'развёрнутая колонка осталась развёрнутой')

    storage.setItem('panel.ui', '{битый json')
    await act(async () => { root.unmount() })
    root = null
    third.remove()
    const fourth = await mount(React.createElement(BoardView, { transport: fakeTransport().transport }))
    assert.ok(fourth.querySelector('section.column[data-col="todo"]'), 'битый JSON не ломает доску')
    await click(fourth.querySelector('section.column[data-col="todo"] .col-fold'))
    assert.equal(JSON.parse(storage.getItem('panel.ui')).version, 1)
  } finally {
    storage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('перенос: drop в колонку зовёт move и перечитывает доску', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await drag(hostElement, 'k2', 'review')

  assert.deepEqual(calls.move, [{ id: 'k2', columnId: 'review', reason: 'panel' }])
  assert.equal(calls.board, 2)
  assert.deepEqual(cardsIn(hostElement, 'review').sort(), ['k2', 'k5'])
  assert.deepEqual(cardsIn(hostElement, 'todo').sort(), ['k10', 'k3'])
})

test('перенос в Done: сначала подтверждение, затем move с confirm: true', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await drag(hostElement, 'k2', 'done')
  assert.equal(calls.move.length, 0)
  const confirm = hostElement.querySelector('.board-confirm')
  assert.ok(confirm)
  assert.ok(confirm.textContent.includes('k2'))
  assert.ok(confirm.textContent.includes('Done'))

  await click([...confirm.querySelectorAll('button')].find((button) => button.textContent === 'Подтвердить'))
  await flush()
  assert.deepEqual(calls.move, [{ id: 'k2', columnId: 'done', reason: 'panel', confirm: true }])
})

test('отказ move: причина видна полосой, доска остаётся на месте', async () => {
  const { transport } = fakeTransport()
  transport.move = async () => { throw Object.assign(new Error('переход запрещён правилами'), { code: 'FLOW_DENIED' }) }
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await drag(hostElement, 'k2', 'review')

  const alert = hostElement.querySelector('.board-alert[role="alert"]')
  assert.ok(alert)
  assert.ok(alert.textContent.includes('переход запрещён правилами'))
  assert.deepEqual(cardsIn(hostElement, 'todo').sort(), ['k10', 'k2', 'k3'])
})

const EPIC_CHILDREN = [
  briefCard('k21', 'todo', { parent: 'k20', orderNo: 2 }),
  briefCard('k22', 'in_progress', { parent: 'k20', orderNo: 1, status: 'running' }),
  briefCard('k23', 'pre_release', { parent: 'k20', orderNo: 3 }),
  briefCard('k24', 'done', { parent: 'k20', orderNo: 4, status: 'done' }),
]
const EPIC_CARDS = [
  briefCard('k20', 'todo', { title: 'Эпик: стек', agent: 'lead', complexity: 'C5' }),
  ...EPIC_CHILDREN,
  briefCard('k30', 'review'),
]
const EPIC_BOARD = {
  columns: COLUMN_DEFS.map(([id, title, wipLimit], position) => ({
    id,
    title,
    position,
    wipLimit,
    cards: EPIC_CARDS.filter((card) => card.columnId === id).length,
  })),
  cards: EPIC_CARDS,
}

test('эпик: карточка с детьми - S9-стек, раскрытие в детей по orderNo', async () => {
  const { transport } = fakeTransport({ board: EPIC_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  assert.equal(hostElement.querySelectorAll('.d1-epic').length, 1, 'эпик - только родитель с детьми')
  assert.equal(
    hostElement.querySelectorAll('.task-card').length,
    EPIC_CARDS.length - 1,
    'ребёнок k21 в колонке эпика не дублируется отдельной карточкой',
  )
  const epic = hostElement.querySelector('.d1-epic')
  const card = epic.querySelector('.task-card')
  assert.equal(card.getAttribute('aria-expanded'), 'false')
  assert.equal(card.querySelector('.tc-stack-n').textContent, '4')
  assert.equal(card.querySelector('.tc-done').textContent, 'готово 1/4')
  assert.equal(epic.querySelector('.d1-epic-children'), null)

  await click(card)
  assert.equal(card.getAttribute('aria-expanded'), 'true')
  assert.equal(epic.querySelectorAll('.d1-epic-child').length, 4)
  assert.deepEqual(
    [...epic.querySelectorAll('.d1-child-top .tc-id')].map((node) => node.textContent),
    ['k22', 'k21', 'k23', 'k24'],
    'дети идут по orderNo',
  )
  assert.deepEqual([...epic.querySelectorAll('.d1-order')].map((node) => node.textContent), ['1', '', '', '4'])
  assert.equal(epic.querySelectorAll('.d1-epic-child.is-locked').length, 2)
  assert.ok(epic.querySelector('.d1-epic-child.is-current').textContent.includes('в работе'))
  assert.equal(epic.querySelector('.epic-progress-text').textContent, 'готово 1 из 4')
  assert.equal(epic.querySelector('.epic-progress-percent').textContent, '25%')
  const bar = epic.querySelector('[role="progressbar"]')
  assert.equal(bar.getAttribute('aria-valuenow'), '1')
  assert.equal(bar.getAttribute('aria-valuemax'), '4')

  await click(card)
  assert.equal(epic.querySelector('.d1-epic-children'), null)
})

test('эпик: раскрытый стек остаётся раскрытым после перемонтирования', async () => {
  const storage = window.localStorage
  const previous = globalThis.localStorage
  globalThis.localStorage = storage
  storage.clear()
  try {
    const first = await mount(React.createElement(BoardView, { transport: fakeTransport({ board: EPIC_BOARD }).transport }))
    await click(first.querySelector('.d1-epic .task-card'))
    assert.equal(first.querySelector('.d1-epic .task-card').getAttribute('aria-expanded'), 'true')
    await act(async () => { root.unmount() })
    root = null
    first.remove()

    const second = await mount(React.createElement(BoardView, { transport: fakeTransport({ board: EPIC_BOARD }).transport }))
    const epic = second.querySelector('.d1-epic')
    assert.equal(epic.querySelector('.task-card').getAttribute('aria-expanded'), 'true', 'эпик остался раскрытым')
    assert.equal(epic.querySelectorAll('.d1-epic-child').length, 4)
    await click(epic.querySelector('.task-card'))
    assert.equal(epic.querySelector('.d1-epic-children'), null)
    await act(async () => { root.unmount() })
    root = null
    second.remove()

    const third = await mount(React.createElement(BoardView, { transport: fakeTransport({ board: EPIC_BOARD }).transport }))
    assert.equal(third.querySelector('.d1-epic .task-card').getAttribute('aria-expanded'), 'false', 'закрытый эпик остался закрытым')
  } finally {
    storage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('эпик: ребёнок стека открывает свою карточку, футер - карточку эпика', async () => {
  const { transport, calls } = fakeTransport({ board: EPIC_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  await click(hostElement.querySelector('.d1-epic .task-card'))

  await click(hostElement.querySelectorAll('.d1-epic-child-card')[0])
  await flush()
  assert.deepEqual(calls.card, ['k22'])
  assert.equal(hostElement.querySelector('.drawer-id').textContent, 'k22')

  await click(hostElement.querySelector('.drawer-close'))
  await flush()
  assert.equal(hostElement.querySelector('.orch-card-drawer'), null)

  await click(hostElement.querySelector('.epic-foot .btn'))
  await flush()
  assert.deepEqual(calls.card, ['k22', 'k20'])
  assert.equal(hostElement.querySelector('.drawer-id').textContent, 'k20')
})


const SAME_COLUMN_CHILDREN = ['k41', 'k42', 'k43', 'k44', 'k45'].map((id, index) => briefCard(id, 'todo', {
  parent: 'k40',
  orderNo: index + 1,
  status: index === 0 ? 'running' : 'waiting',
}))
const SAME_COLUMN_CARDS = [
  briefCard('k40', 'todo', { title: 'Эпик с пятью детьми в той же колонке', agent: 'lead' }),
  ...SAME_COLUMN_CHILDREN,
  briefCard('k99', 'review'),
]
const SAME_COLUMN_BOARD = {
  columns: COLUMN_DEFS.map(([id, title, wipLimit], position) => ({
    id,
    title,
    position,
    wipLimit,
    cards: SAME_COLUMN_CARDS.filter((card) => card.columnId === id).length,
  })),
  cards: SAME_COLUMN_CARDS,
}

test('эпик: 5 детей в той же колонке - клик раскрывает/сворачивает, дублей нет, дети кликабельны', async () => {
  const { transport, calls } = fakeTransport({ board: SAME_COLUMN_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  const topLevelIds = () => [...hostElement.querySelectorAll('.task-card')]
    .map((node) => node.getAttribute('aria-label')?.split(':')[0])

  assert.deepEqual(
    [...hostElement.querySelectorAll('section.column[data-col="todo"] .task-card')].map((node) => node.getAttribute('aria-label')?.split(':')[0]),
    ['k40'],
    'дети из колонки эпика не рисуются отдельными BoardCard',
  )
  assert.equal(hostElement.querySelectorAll('.d1-epic-child').length, 0)
  assert.equal(hostElement.querySelector('.d1-epic .task-card').getAttribute('aria-expanded'), 'false')

  await click(hostElement.querySelector('.d1-epic .task-card'))

  const epic = hostElement.querySelector('.d1-epic')
  assert.ok(epic.classList.contains('is-open'))
  assert.equal(hostElement.querySelector('.d1-epic .task-card').getAttribute('aria-expanded'), 'true')
  assert.ok(epic.querySelector('.d1-epic-children'))
  assert.deepEqual(
    [...epic.querySelectorAll('.d1-epic-child .tc-id')].map((node) => node.textContent),
    ['k41', 'k42', 'k43', 'k44', 'k45'],
    'подзадачи видны в стеке по ордеру',
  )
  assert.equal(epic.querySelectorAll('.d1-epic-child-card[role="button"]').length, 5)
  assert.deepEqual(topLevelIds().sort(), ['k40', 'k99'], 'раскрытие не создаёт дублей карточек')

  await click(epic.querySelectorAll('.d1-epic-child-card')[2])
  await flush()
  assert.deepEqual(calls.card, ['k43'], 'ребёнок стека кликабелен')
  assert.equal(hostElement.querySelector('.drawer-id').textContent, 'k43')
  await click(hostElement.querySelector('.drawer-close'))
  await flush()

  await click(hostElement.querySelector('.d1-epic .task-card'))
  assert.equal(hostElement.querySelector('.d1-epic .task-card').getAttribute('aria-expanded'), 'false')
  assert.equal(hostElement.querySelector('.d1-epic-children'), null)
})

test('hover: наведение не раскрывает эпик и не меняет состояние', async () => {
  const { transport } = fakeTransport({ board: SAME_COLUMN_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  const card = hostElement.querySelector('.d1-epic .task-card')
  await act(async () => {
    card.dispatchEvent(new window.Event('mouseover', { bubbles: true }))
    card.dispatchEvent(new window.Event('mouseenter'))
  })
  assert.equal(card.getAttribute('aria-expanded'), 'false')
  assert.equal(hostElement.querySelector('.d1-epic-children'), null)

  await click(card)
  await act(async () => {
    card.dispatchEvent(new window.Event('mouseover', { bubbles: true }))
    card.dispatchEvent(new window.Event('mouseout', { bubbles: true }))
  })
  assert.equal(hostElement.querySelector('.d1-epic .task-card').getAttribute('aria-expanded'), 'true')
  assert.equal(hostElement.querySelectorAll('.d1-epic-child').length, 5, 'hover не сворачивает раскрытый стек')
})

test('эпик: openEpics в panel.ui ставится при раскрытии и снимается при сворачивании', async () => {
  const storage = window.localStorage
  const previous = globalThis.localStorage
  globalThis.localStorage = storage
  storage.clear()
  try {
    const hostElement = await mount(React.createElement(BoardView, { transport: fakeTransport({ board: SAME_COLUMN_BOARD }).transport }))
    await click(hostElement.querySelector('.d1-epic .task-card'))
    assert.deepEqual(JSON.parse(storage.getItem('panel.ui')).openEpics, { k40: true })
    await click(hostElement.querySelector('.d1-epic .task-card'))
    assert.deepEqual(JSON.parse(storage.getItem('panel.ui')).openEpics, {})
  } finally {
    storage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('фильтр: ребёнок без родителя в выдаче остаётся отдельной карточкой', async () => {
  const { transport } = fakeTransport({ board: EPIC_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await type(hostElement.querySelector('input[aria-label="Поиск по карточкам"]'), 'k22')
  assert.deepEqual(
    [...hostElement.querySelectorAll('.task-card')].map((node) => node.getAttribute('aria-label')?.split(':')[0]),
    ['k22'],
    'отфильтрованный ребёнок не теряется, когда родитель-эпик не в выдаче',
  )
  assert.equal(hostElement.querySelector('.d1-epic'), null)
})

test('DnD: ребёнка из раскрытого стека можно перенести в другую колонку', async () => {
  const { transport, calls } = fakeTransport({ board: SAME_COLUMN_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  await click(hostElement.querySelector('.d1-epic .task-card'))

  const child = [...hostElement.querySelectorAll('.d1-epic-child')]
    .find((node) => node.querySelector('.tc-id')?.textContent === 'k42')
    .querySelector('.d1-epic-child-card')
  await dragNode(hostElement, child, 'review')

  assert.deepEqual(calls.move, [{ id: 'k42', columnId: 'review', reason: 'panel' }])
  assert.equal(calls.board, 2)
  assert.ok(cardsIn(hostElement, 'review').includes('k42'))
})

