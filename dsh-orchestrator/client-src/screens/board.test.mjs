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
const { epicTone } = await import('./epic-color.js')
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

/** Настройки рычагов по умолчанию: режим канбана, всё выключено, приём закрыт. */
const DEFAULT_SETTINGS = Object.freeze({
  board: { mode: 'kanban', intakeOpen: false, stop: false },
  flow: { manualMode: false },
  release: { autoPush: false, autoMergePr: false },
  automation: { autoRetry: false, failoverModels: false },
})

/** Подпись отключённого контрола из board.jsx: для проверки, что заглушек не осталось. */
const NOT_CONNECTED = 'Не подключено: у панели нет роута для этого действия'

/** Один релиз в списке GET /releases: id, имя и статус store. */
const RELEASES = Object.freeze([{ id: 'rel-1', name: 'Релиз 1', status: 'running', blocked: false }])

/** Запись значения в дерево настроек по ключу: 'board.mode' -> settings.board.mode. */
function setSetting(tree, key, value) {
  const parts = key.split('.')
  let node = tree
  for (const part of parts.slice(0, -1)) {
    if (node[part] === null || typeof node[part] !== 'object') node[part] = {}
    node = node[part]
  }
  node[parts.at(-1)] = value
}

/**
 * Фейковый транспорт панели: board отдаёт копию доски, move меняет колонку,
 * settings/settingsChange - живые рычаги (запись в дерево настроек), releases - список релизов.
 * failBoard(callNumber) -> Error | null управляет сбоями без сети и HTTP.
 */
function fakeTransport({
  failBoard, board: source = BOARD, settings: sourceSettings = DEFAULT_SETTINGS,
  releases: sourceReleases = RELEASES, failChange, failRelease,
} = {}) {
  const calls = { board: 0, move: [], card: [], settingsChange: [], releaseChecks: [], releasePush: [], releaseBlock: [], change: [] }
  const board = structuredClone(source)
  const settings = structuredClone(sourceSettings)
  const releases = structuredClone(sourceReleases)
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
    call: async (tool, args) => {
      calls.change.push([tool, args])
      if (tool !== 'change') throw new Error('нет роута ' + tool)
      const card = board.cards.find((item) => item.id === args.id)
      if (card) Object.assign(card, args.patch)
      return { ok: true, card }
    },
    settings: async () => ({ ok: true, settings: structuredClone(settings) }),
    settingsChange: async (params) => {
      calls.settingsChange.push(params)
      if (failChange) throw failChange
      setSetting(settings, params.key, params.value)
      return { ok: true, changed: true, key: params.key, old: null, new: params.value }
    },
    releases: async () => ({ releases: structuredClone(releases) }),
    releaseChecks: async (params) => {
      calls.releaseChecks.push(params)
      if (failRelease) throw failRelease
      return { ok: true, release: releases[0], checks: [], passed: 2, failed: 0, failedRequired: [] }
    },
    releasePush: async (params) => {
      calls.releasePush.push(params)
      if (failRelease) throw failRelease
      return { ok: true, pushed: true, prUrl: null, merged: false, release: releases[0] }
    },
    releaseBlock: async (params) => {
      calls.releaseBlock.push(params)
      if (failRelease) throw failRelease
      return { ...releases[0], blocked: true, blockReason: params.reason }
    },
  }
  return { transport, calls, board, settings, releases }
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
  assert.ok(hostElement.querySelector('.scope-line').textContent.includes('Режим: канбан'))
  assert.ok(hostElement.querySelector('.scope-line').textContent.includes('релиз не выбран'))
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

test('k6006: метка running/suspended - кнопка с подтверждением, change обновляет доску', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  const confirmButton = (bar) => [...bar.querySelectorAll('button')].find((button) => button.textContent === 'Подтвердить')

  assert.equal(cardOf(hostElement, 'k1').querySelector('.status-toggle'), null, 'blocked не переключается')

  await click(cardOf(hostElement, 'k2').querySelector('.status-toggle'))
  const paused = hostElement.querySelector('.board-confirm')
  assert.ok(paused)
  assert.ok(paused.textContent.includes('k2'))
  assert.deepEqual(calls.change, [], 'до подтверждения мутации нет')
  await click([...paused.querySelectorAll('button')].find((button) => button.textContent === 'Отмена'))
  assert.equal(hostElement.querySelector('.board-confirm'), null)
  assert.deepEqual(calls.change, [])

  await click(cardOf(hostElement, 'k2').querySelector('.status-toggle'))
  await click(confirmButton(hostElement.querySelector('.board-confirm')))
  await flush()
  assert.deepEqual(calls.change, [['change', { id: 'k2', patch: { status: 'suspended', statusReason: 'manual' } }]])
  assert.equal(cardOf(hostElement, 'k2').querySelector('.status-i').getAttribute('data-status'), 'suspended')
  assert.equal(hostElement.querySelector('.orch-card-drawer'), null, 'клик по метке не открывает карточку')

  await click(cardOf(hostElement, 'k2').querySelector('.status-toggle'))
  assert.ok(hostElement.querySelector('.board-confirm').textContent.includes('Возобновить k2'))
  await click(confirmButton(hostElement.querySelector('.board-confirm')))
  await flush()
  assert.deepEqual(calls.change.at(-1), ['change', { id: 'k2', patch: { status: 'running', statusReason: null } }])
  assert.equal(cardOf(hostElement, 'k2').querySelector('.status-i').getAttribute('data-status'), 'running')
})

test('эпик-стек: статусы карточки эпика и детей, текущий ребёнок по running', async () => {
  const { transport, board } = fakeTransport({ board: EPIC_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  const epicCard = hostElement.querySelector('.d1-epic .task-card')
  assert.equal(epicCard.getAttribute('data-status'), 'waiting')
  assert.equal(epicCard.getAttribute('data-epic'), epicTone('k20'))
  assert.equal(epicCard.querySelector('.status-i').getAttribute('data-status'), 'waiting')
  assert.equal(cardOf(hostElement, 'k21'), undefined, 'ребёнок в колонке эпика не дублируется отдельной карточкой')
  // k5936: ребёнок в другой колонке наследует тон эпика и получает пунктир (data-epic-role=child).
  assert.equal(cardOf(hostElement, 'k22').getAttribute('data-epic-role'), 'child')
  assert.equal(cardOf(hostElement, 'k22').getAttribute('data-epic'), epicTone('k20'))
  assert.equal(cardOf(hostElement, 'k30').getAttribute('data-epic-role'), null)
  assert.equal(cardOf(hostElement, 'k30').getAttribute('data-epic'), null)
  const css = cssOf(hostElement)
  assert.ok(css.includes('.task-card[data-epic][data-epic-role="child"] .task-card__surface'), 'ребёнок эпика должен иметь правило пунктирной рамки')
  assert.ok(/data-epic\]\[data-epic-role="child"[^}]*border-style:\s*dashed/.test(css), 'рамка ребёнка эпика должна быть пунктирной')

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

test('offline: сбой обновления не гасит доску - остаётся последний снимок (SWR)', async () => {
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

  // k5973: тихий повтор упал - таблица не гаснет и не уезжает в состояние ошибки.
  assert.equal(hostElement.querySelector('.offline-bar'), null)
  assert.equal(hostElement.querySelectorAll('section.column').length, 8)
  assert.ok(hostElement.textContent.includes('в работе'))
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

/** Доска k5936: колонки с суммами и карточки с временем из полей сервера. */
const TIME_BOARD = {
  columns: [
    {
      id: 'triage', title: 'Triage', position: 0, wipLimit: null, cards: 1,
      time: { sumKind: 'forecast', sumMin: 60, forecastMin: 60, remainingMin: 60, overrunMin: 0, cards: 1, noEstimate: 0 },
    },
    {
      id: 'in_progress', title: 'In Progress', position: 1, wipLimit: 3, cards: 2,
      time: { sumKind: 'remaining', sumMin: 25, forecastMin: 120, remainingMin: 25, overrunMin: 10, cards: 2, noEstimate: 0 },
    },
    {
      id: 'done', title: 'Done', position: 2, wipLimit: 20, cards: 1,
      time: { sumKind: null, sumMin: null, forecastMin: null, remainingMin: null, overrunMin: null, cards: 1, noEstimate: 0 },
    },
  ],
  cards: [
    briefCard('k50', 'triage', { forecastMin: 60, elapsedMin: 0, remainingMin: 60, overrunMin: 0, started: false, source: 'p50' }),
    briefCard('k51', 'in_progress', { forecastMin: 60, elapsedMin: 35, remainingMin: 25, overrunMin: 0, started: true, source: 'estimate' }),
    briefCard('k52', 'in_progress', { forecastMin: 60, elapsedMin: 70, remainingMin: 0, overrunMin: 10, started: true, source: 'estimate' }),
    briefCard('k53', 'done', { forecastMin: 60, elapsedMin: 10, remainingMin: 50, overrunMin: 0, started: true, source: 'p50' }),
  ],
}

test('время k5936: чип в мета-строке карточки, сумма в шапке колонки, Done без суммы', async () => {
  const { transport } = fakeTransport({ board: TIME_BOARD })
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  const chipOf = (id) => cardOf(hostElement, id).querySelector('.tc-time')

  assert.equal(chipOf('k50').textContent, '~60 мин')
  assert.equal(chipOf('k50').title, 'прогноз 60 мин · прошло 0 мин · осталось 60')
  assert.equal(chipOf('k51').textContent, 'осталось ~25 мин')
  assert.equal(chipOf('k52').textContent, 'перерасход 10 мин')
  assert.ok(chipOf('k52').classList.contains('is-overrun'))
  assert.equal(chipOf('k53'), null, 'в Done время карточки не рисуется')
  // Чип живёт в существующей тонкой мета-строке, а не отдельной строкой/плашкой.
  assert.ok(cardOf(hostElement, 'k51').querySelector('.tc-meta .tc-time'))
  assert.equal(hostElement.querySelectorAll('.tc-time').length, 3)

  const columnTime = (id) => hostElement.querySelector('section.column[data-col="' + id + '"] .col-time')
  assert.equal(columnTime('triage').textContent, 'Σ ~1 ч')
  assert.equal(columnTime('in_progress').textContent, 'Σ ~25 мин')
  assert.equal(columnTime('in_progress').getAttribute('title'), 'карточек: 2 · без оценки: 0 · перерасход: 10 мин')
  assert.equal(columnTime('done'), null, 'у Done суммы нет')
  assert.ok(cssOf(hostElement).includes('.task-card .tc-time'), 'стиль чипа времени в документе')
  assert.ok(cssOf(hostElement).includes('.col-time'), 'стиль суммы колонки в документе')
})

/** Подпись элемента тулбара без пробелов по краям. */
function toolbarButton(hostElement, selector, label) {
  return [...hostElement.querySelectorAll('.toolbar ' + selector)]
    .find((node) => node.textContent.includes(label))
}

test('рычаги тулбара: состояние читается из GET /settings, disabled-заглушек нет', async () => {
  const settings = structuredClone(DEFAULT_SETTINGS)
  settings.board.mode = 'release'
  settings.board.intakeOpen = true
  settings.flow.manualMode = true
  settings.board.stop = true
  const { transport } = fakeTransport({ settings })
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  const seg = (label) => toolbarButton(hostElement, '.seg button', label)
  const sw = (label) => toolbarButton(hostElement, 'label.switch', label).querySelector('input')
  const chip = (label) => toolbarButton(hostElement, '.tool-chip', label)

  assert.equal(seg('Релиз').getAttribute('aria-pressed'), 'true')
  assert.equal(seg('Канбан').getAttribute('aria-pressed'), 'false')
  assert.equal(sw('Приём из Triage').checked, true)
  assert.equal(sw('Ручной режим').checked, true)
  assert.equal(hostElement.querySelector('.stop-btn').getAttribute('aria-pressed'), 'true')
  assert.equal(chip('Авто-мерж ПР').getAttribute('aria-pressed'), 'false')
  assert.equal(chip('Failover модели').getAttribute('aria-pressed'), 'false')
  // k5954: устаревшие ключи (release.autoPush, automation.autoRetry) не рисуются живыми рычагами.
  assert.equal(chip('Авто-пуш'), undefined)
  assert.equal(chip('Авто-ретраи'), undefined)
  assert.ok(hostElement.querySelector('.scope-line').textContent.includes('Режим: релизы'))
  for (const node of [seg('Канбан'), seg('Релиз'), hostElement.querySelector('.stop-btn'),
    chip('Авто-мерж ПР'), chip('Failover модели')]) {
    assert.equal(node.disabled, false, 'кнопка не заглушка: ' + node.textContent.trim())
  }
  assert.equal(sw('Приём из Triage').disabled, false)
  assert.equal(sw('Ручной режим').disabled, false)
  assert.equal(hostElement.querySelector('.toolbar [title="' + NOT_CONNECTED + '"]'), null)
})

test('рычаги тулбара: клик по каждому шлёт settingsChange со своим ключом, состояние обновляется и переживает перезагрузку', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  const seg = (label) => toolbarButton(hostElement, '.seg button', label)
  const sw = (label) => toolbarButton(hostElement, 'label.switch', label).querySelector('input')
  const chip = (label) => toolbarButton(hostElement, '.tool-chip', label)
  const stop = () => hostElement.querySelector('.stop-btn')

  await click(seg('Релиз'))
  await flush()
  assert.equal(seg('Релиз').getAttribute('aria-pressed'), 'true')
  await click(sw('Приём из Triage'))
  await flush()
  assert.equal(sw('Приём из Triage').checked, true)
  await click(sw('Ручной режим'))
  await flush()
  assert.equal(sw('Ручной режим').checked, true)
  await click(stop())
  await flush()
  assert.equal(stop().getAttribute('aria-pressed'), 'true')
  await click(chip('Авто-мерж ПР'))
  await flush()
  assert.equal(chip('Авто-мерж ПР').getAttribute('aria-pressed'), 'true')
  await click(chip('Failover модели'))
  await flush()
  assert.equal(chip('Failover модели').getAttribute('aria-pressed'), 'true')

  assert.deepEqual(calls.settingsChange.map((call) => [call.key, call.value]), [
    ['board.mode', 'release'],
    ['board.intakeOpen', true],
    ['flow.manualMode', true],
    ['board.stop', true],
    ['release.autoMergePr', true],
    ['automation.failoverModels', true],
  ])

  // Повторный клик снимает рычаг: значение уходит то же, но false.
  await click(stop())
  await flush()
  assert.equal(stop().getAttribute('aria-pressed'), 'false')
  assert.deepEqual(calls.settingsChange.at(-1), { key: 'board.stop', value: false, ownerInstruction: null })

  // «Перезагрузка»: новое монтирование с тем же store-транспортом видит сохранённые значения.
  await act(async () => { root.unmount() })
  root = null
  hostElement.remove()
  const again = await mount(React.createElement(BoardView, { transport }))
  assert.equal(toolbarButton(again, '.seg button', 'Релиз').getAttribute('aria-pressed'), 'true')
  assert.equal(toolbarButton(again, 'label.switch', 'Приём из Triage').querySelector('input').checked, true)
  assert.equal(toolbarButton(again, 'label.switch', 'Ручной режим').querySelector('input').checked, true)
  assert.equal(again.querySelector('.stop-btn').getAttribute('aria-pressed'), 'false')
  assert.equal(toolbarButton(again, '.tool-chip', 'Failover модели').getAttribute('aria-pressed'), 'true')
})

test('рычаги тулбара: ошибка settingsChange показывается в полосе ошибки и снимается кликом', async () => {
  const { transport } = fakeTransport({ failChange: new Error('store недоступен') })
  const hostElement = await mount(React.createElement(BoardView, { transport }))

  await click(toolbarButton(hostElement, '.seg button', 'Релиз'))
  await flush()
  const alert = hostElement.querySelector('.board-alert[role="alert"]')
  assert.ok(alert, 'ошибка рычага должна быть видна')
  assert.match(alert.textContent, /board\.mode/)
  assert.match(alert.textContent, /store недоступен/)
  assert.equal(toolbarButton(hostElement, '.seg button', 'Канбан').getAttribute('aria-pressed'), 'true', 'состояние не сменилось')
  await click(alert.querySelector('.btn'))
  assert.equal(hostElement.querySelector('.board-alert'), null)
})

test('Pre-release: Проверить, Залить и Заблокировать мержи зовут инструменты релиза, подтверждение обязательно', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(BoardView, { transport }))
  const pre = () => hostElement.querySelector('section.column[data-col="pre_release"] .pre-actions')
  const btn = (label) => [...pre().querySelectorAll('button')].find((node) => node.textContent.includes(label))

  // Пока релиз не выбран, кнопки выключены из-за отсутствия данных, а не «заглушкой».
  assert.equal(btn('Проверить').disabled, true)
  assert.match(btn('Проверить').getAttribute('title'), /Выберите релиз/)

  await choose(hostElement.querySelector('.toolbar select[aria-label="Активный релиз"]'), 'rel-1')
  await flush()
  assert.equal(btn('Проверить').disabled, false)
  assert.equal(btn('Залить').disabled, false)
  assert.equal(btn('Заблокировать мержи').disabled, false)

  await click(btn('Проверить'))
  await flush()
  assert.deepEqual(calls.releaseChecks, [{ release: 'rel-1' }])
  assert.match(hostElement.querySelector('.board-note').textContent, /Проверки: пройдено 2, упало 0/)

  await click(btn('Залить'))
  await flush()
  assert.equal(calls.releasePush.length, 0, 'без подтверждения push не уходит')
  const confirmPush = hostElement.querySelector('.board-release')
  assert.match(confirmPush.textContent, /Залить релиз rel-1/)
  await click([...confirmPush.querySelectorAll('button')].find((node) => node.textContent.includes('Подтвердить')))
  await flush()
  assert.deepEqual(calls.releasePush, [{ release: 'rel-1', confirm: true }])
  assert.equal(hostElement.querySelector('.board-release'), null)

  await click(btn('Заблокировать мержи'))
  await flush()
  assert.equal(calls.releaseBlock.length, 0, 'без подтверждения блокировка не уходит')
  await type(hostElement.querySelector('.board-release input'), 'ждём фикс')
  await click(hostElement.querySelector('.board-release .btn-primary'))
  await flush()
  assert.deepEqual(calls.releaseBlock, [{ release: 'rel-1', reason: 'ждём фикс' }])
  assert.match(hostElement.querySelector('.board-note').textContent, /Мержи в релиз rel-1 заблокированы/)
})
