/**
 * S9 · epic.jsx: стек эпика на фикстуре ответа GET /board - свёрнутая стопка,
 * раскрытие по клику, дети по ордеру с замком, прогресс, переход к карточке,
 * честное «не подключено» для epic_stack и состояния S10.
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
const { ToolError } = await import('../transport.js')
const { EpicScreen, columnFlags, groupEpics, progressOf, lockOf, default: screen, path, label, Component } = await import('./epic.jsx')
const { default: EPIC_CSS } = await import('../styles/epic-css.js')
const { STATES_CSS } = await import('./states.jsx')

const COLUMN_DEFS = [
  ['todo', 'Todo', 6],
  ['in_progress', 'In Progress', 3],
  ['review', 'Review', 4],
  ['testing', 'Testing', 4],
  ['pre_release', 'Pre-release', 2],
  ['done', 'Done', 20],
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
  briefCard('k100', 'todo', { title: 'Эпик: стек', agent: 'lead', complexity: 'C5' }),
  briefCard('k101', 'pre_release', { parent: 'k100', orderNo: 1 }),
  briefCard('k102', 'in_progress', { parent: 'k100', orderNo: 2, status: 'running' }),
  briefCard('k103', 'todo', { parent: 'k100', orderNo: 3 }),
  briefCard('k104', 'done', { parent: 'k100', orderNo: 4, status: 'done' }),
  briefCard('k300', 'review'),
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

const NOT_CONNECTED_TEXT = 'Инструмент «epic_stack» не подключён к панели: у него нет роута /api/orchestrator'

/** Фейковый транспорт панели: board отдаёт копию доски, epic_stack честно не подключён. */
function fakeTransport({ failBoard, stackError } = {}) {
  const calls = { board: 0, call: [] }
  const transport = {
    board: async () => {
      calls.board += 1
      const failure = failBoard ? failBoard(calls.board) : null
      if (failure) throw failure
      return structuredClone(BOARD)
    },
    call: async (tool, args) => {
      calls.call.push({ tool, args })
      throw stackError ?? new ToolError('NOT_CONNECTED', NOT_CONNECTED_TEXT)
    },
  }
  return { transport, calls }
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

async function flush() {
  await act(async () => {})
}

async function click(element) {
  assert.ok(element, 'кликать некуда')
  await act(async () => { element.click() })
  await flush()
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('экран: дескриптор маршрута /epic', () => {
  assert.equal(path, '/epic')
  assert.equal(label, 'Стек эпика')
  assert.equal(typeof Component, 'function')
  assert.equal(screen.path, '/epic')
  assert.equal(screen.label, 'Стек эпика')
  assert.equal(screen.Component, Component)
})

test('чистые хелперы: эпики по ордеру, прогресс и замок ждут Pre-release', () => {
  const shuffled = [CARDS[4], CARDS[2], CARDS[0], CARDS[3], CARDS[1], CARDS[5]]
  const groups = groupEpics(shuffled, BOARD.columns)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].epic.id, 'k100')
  assert.deepEqual(groups[0].children.map((child) => child.id), ['k101', 'k102', 'k103', 'k104'])

  const flags = columnFlags(BOARD.columns)
  assert.deepEqual(progressOf(groups[0].children, flags.done), { done: 1, total: 4, percent: 25 })
  assert.deepEqual(
    progressOf([{ id: 'k9', columnId: 'done', status: 'waiting' }], flags.done),
    { done: 1, total: 1, percent: 100 },
    'готовность считается и по колонке Done, а не только по статусу',
  )
  assert.equal(lockOf(groups[0].children, 0, flags.free).locked, false)
  assert.equal(lockOf(groups[0].children, 1, flags.free).locked, false)
  const locked = lockOf(groups[0].children, 2, flags.free)
  assert.equal(locked.locked, true)
  assert.ok(locked.reason.includes('k102'))
})

test('статусы: data-status на карточке и детях, смена статуса меняет иконку и текущего', async () => {
  const board = structuredClone(BOARD)
  const transport = {
    board: async () => board,
    call: async () => { throw new ToolError('NOT_CONNECTED', NOT_CONNECTED_TEXT) },
  }
  const hostElement = await mount(React.createElement(EpicScreen, { transport }))

  const card = hostElement.querySelector('.task-card')
  assert.equal(card.getAttribute('data-status'), 'waiting')
  assert.equal(card.querySelector('.status-i').getAttribute('data-status'), 'waiting')

  await click(card)
  const childOf = (id) => [...hostElement.querySelectorAll('.d1-epic-child')]
    .find((node) => node.querySelector('.tc-id')?.textContent === id)
  assert.equal(childOf('k102').querySelector('.status-i').getAttribute('data-status'), 'running')
  assert.ok(childOf('k102').classList.contains('is-current'))
  assert.equal(childOf('k101').querySelector('.status-i').getAttribute('data-status'), 'waiting')

  board.cards.find((item) => item.id === 'k102').status = 'blocked'
  await click(hostElement.querySelector('.col-add'))

  assert.equal(childOf('k102').querySelector('.status-i').getAttribute('data-status'), 'blocked')
  assert.equal(childOf('k102').classList.contains('is-current'), false)
})

test('loading: до ответа транспорта - скелетон из S10', async () => {
  let resolveBoard
  const transport = {
    board: () => new Promise((resolve) => { resolveBoard = resolve }),
    call: async () => { throw new ToolError('NOT_CONNECTED', NOT_CONNECTED_TEXT) },
  }
  const hostElement = await mount(React.createElement(EpicScreen, { transport }))
  assert.ok(hostElement.querySelector('.state-skeleton'))
  assert.equal(hostElement.querySelector('.task-card'), null)

  await act(async () => { resolveBoard(structuredClone(BOARD)) })
  assert.ok(hostElement.querySelector('.task-card'))
})

test('ready: свёрнутая стопка - слои, счётчик детей и прогресс', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(EpicScreen, { transport }))

  assert.ok(hostElement.querySelector('style'), 'CSS экрана не в разметке')
  assert.ok(hostElement.querySelector('.epic-page'))
  assert.equal(hostElement.querySelector('.epic-copy h1').textContent, 'Стек эпика')
  assert.equal(hostElement.querySelectorAll('.task-card').length, 1, 'стендалон-карточка без детей не эпик')
  const card = hostElement.querySelector('.task-card')
  assert.equal(card.getAttribute('aria-expanded'), 'false')
  assert.equal(card.querySelector('.tc-stack-n').textContent, '4')
  assert.equal(card.querySelector('.tc-done').textContent, 'готово 1/4')
  assert.equal(hostElement.querySelector('.count-chip').textContent, '1')
  assert.equal(hostElement.querySelector('.col-wip').textContent, '4 детей')
  assert.equal(hostElement.querySelector('.d1-epic-children'), null)
  assert.equal(hostElement.querySelectorAll('.order-legend li').length, 3)
  assert.deepEqual(calls.call, [], 'без раскрытия хост не дёргается')
})

test('раскрытие: дети по ордеру, текущий, замки, прогресс и честное «не подключено»', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(EpicScreen, { transport }))

  await click(hostElement.querySelector('.task-card'))

  assert.ok(hostElement.querySelector('.d1-epic.is-open'))
  assert.equal(hostElement.querySelector('.task-card').getAttribute('aria-expanded'), 'true')
  assert.equal(hostElement.querySelectorAll('.d1-epic-child').length, 4)
  assert.deepEqual(
    [...hostElement.querySelectorAll('.d1-order')].map((node) => node.textContent),
    ['1', '2', '', ''],
  )
  assert.equal(hostElement.querySelectorAll('.d1-epic-child.is-locked').length, 2)
  assert.equal(hostElement.querySelectorAll('.d1-lock').length, 2)
  assert.ok(hostElement.querySelector('.d1-epic-child.is-current').textContent.includes('k102'))
  assert.ok(hostElement.querySelector('.d1-epic-child.is-current').textContent.includes('в работе'))

  const bar = hostElement.querySelector('[role="progressbar"]')
  assert.equal(bar.getAttribute('aria-valuenow'), '1')
  assert.equal(bar.getAttribute('aria-valuemax'), '4')
  assert.equal(hostElement.querySelector('.epic-progress-text').textContent, 'готово 1 из 4')
  assert.equal(hostElement.querySelector('.epic-progress-percent').textContent, '25%')
  assert.deepEqual(
    [...hostElement.querySelectorAll('.epic-ribbon-chip')].map((node) => node.textContent),
    ['k101', 'k102', 'k103'],
  )

  assert.deepEqual(calls.call, [{ tool: 'epic_stack', args: { parent: 'k100' } }])
  assert.ok(hostElement.querySelector('.epic-note[role="status"]').textContent.includes('не подключён'))
  assert.ok(hostElement.querySelector('.epic-foot .epic-add').disabled)

  await click(hostElement.querySelector('.task-card'))
  assert.equal(hostElement.querySelector('.d1-epic-children'), null)
})

test('переход к карточке: клик по ребёнку отдаёт его id', async () => {
  const { transport } = fakeTransport()
  const opened = []
  const hostElement = await mount(React.createElement(EpicScreen, { transport, onOpenCard: (id) => opened.push(id) }))

  await click(hostElement.querySelector('.task-card'))
  await click(hostElement.querySelectorAll('.d1-epic-child-card')[1])

  assert.deepEqual(opened, ['k102'])
})

test('empty: на доске нет эпиков - состояние «Эпиков нет»', async () => {
  const transport = {
    board: async () => ({
      columns: BOARD.columns,
      cards: [briefCard('k300', 'review')],
    }),
    call: async () => { throw new ToolError('NOT_CONNECTED', NOT_CONNECTED_TEXT) },
  }
  const hostElement = await mount(React.createElement(EpicScreen, { transport }))
  assert.ok(hostElement.querySelector('.state-body.is-center'))
  assert.ok(hostElement.textContent.includes('Эпиков нет'))
})

test('error: сбой /board - состояние ошибки S10 с причиной и повтором', async () => {
  const { transport } = fakeTransport({
    failBoard: () => Object.assign(new Error('store недоступен'), { code: 'HTTP_500' }),
  })
  const hostElement = await mount(React.createElement(EpicScreen, { transport }))
  assert.ok(hostElement.querySelector('.error-icon'))
  assert.ok(hostElement.textContent.includes('store недоступен'))
  assert.ok([...hostElement.querySelectorAll('button')].some((button) => button.textContent.includes('Повторить')))
})

test('offline: сбой сети после загрузки оставляет последний снимок стека', async () => {
  let offline = false
  const transport = {
    board: async () => {
      if (offline) throw Object.assign(new Error('нет сети'), { code: 'OFFLINE' })
      return structuredClone(BOARD)
    },
    call: async () => { throw new ToolError('NOT_CONNECTED', NOT_CONNECTED_TEXT) },
  }
  const hostElement = await mount(React.createElement(EpicScreen, { transport }))
  offline = true
  await click(hostElement.querySelector('.col-add'))

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
  assert.equal(hostElement.querySelectorAll('.offline-col').length, 1)
  assert.ok(hostElement.textContent.includes('Стек остаётся по последнему снимку'))
})

/** CSS-классы из JSX-исходника: строки className, включая тернарники и шаблоны. */
function usedClasses(source) {
  const classes = new Set()
  const marker = /className=/g
  let match
  while ((match = marker.exec(source))) {
    let index = marker.lastIndex
    while (index < source.length && /\s/.test(source[index])) index++
    let expression
    if (source[index] === '{') {
      let depth = 0
      let end = index
      for (; end < source.length; end++) {
        if (source[end] === '{') depth++
        else if (source[end] === '}' && --depth === 0) break
      }
      expression = source.slice(index + 1, end)
      marker.lastIndex = end
    } else {
      const quote = source[index]
      const end = source.indexOf(quote, index + 1)
      expression = source.slice(index, end + 1)
      marker.lastIndex = end
    }
    // Шаблон раскрывается в плоский текст: литеральные куски и выражения из ${...}.
    const flat = expression.replace(/`([^`]*)`/g, (_, body) => body.replace(/\$\{([^}]*)\}/g, ' $1 '))
    for (const literal of flat.match(/'([^']*)'|"([^"]*)"/g) ?? []) {
      for (const token of literal.slice(1, -1).split(/\s+/)) if (token) classes.add(token)
    }
  }
  return classes
}

/** CSS-классы из таблицы стилей: только селекторы, комментарии не считаются стилем. */
function cssClasses(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return new Set([...withoutComments.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]))
}

test('полнота: каждый className эпика имеет селектор в CSS экрана или общих примитивах панели', async () => {
  const { PANEL_CSS } = await import('../shell.jsx')
  const source = fs.readFileSync(new URL('./epic.jsx', import.meta.url), 'utf8')
  const used = usedClasses(source)
  assert.ok(used.has('task-card') && used.has('is-locked'), 'парсер className потерял классы')
  const styled = new Set([...cssClasses(EPIC_CSS), ...cssClasses(PANEL_CSS), ...cssClasses(STATES_CSS)])
  const missing = [...used].filter((name) => !styled.has(name)).sort()
  assert.deepEqual(missing, [], 'классы без стиля: ' + missing.join(', '))
})
