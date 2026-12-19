/**
 * 5A.3 · review-queue.jsx: чистые правила очереди (вердикты, кандидаты, сводка,
 * спектр C1-C5, сортировка, поиск), экран на фикстуре /board + /journal,
 * состояния S10 и правая панель с гейтами и вердиктом.
 * node:test + happy-dom + react-dom/client; JSX модуля грузится esbuild-хуком.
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
const {
  ReviewQueueScreen, REVIEW_STATES, REVIEW_STATE_LABELS, REVIEW_SORTS,
  complexityOf, reviewColumnOf, verdictsByCard, reviewCandidates,
  summarizeReviewQueue, complexityCounts, priorityRank, sortReviewCards,
  matchesReviewQuery, reviewerQueue, loadReviewQueue,
} = await import('./review-queue.jsx')
const descriptor = (await import('./review-queue.jsx')).default

const COLUMNS = [
  { id: 'todo', title: 'Todo', position: 0, wipLimit: null, cards: 2 },
  { id: 'in_progress', title: 'In Progress', position: 1, wipLimit: 3, cards: 0 },
  { id: 'review', title: 'Review', position: 2, wipLimit: 4, cards: 4 },
  { id: 'done', title: 'Done', position: 3, wipLimit: null, cards: 1 },
]

/** Краткая карточка в контракте tools.find, как её отдаёт GET /board. */
function briefCard(id, columnId, overrides = {}) {
  const column = COLUMNS.find((item) => item.id === columnId)
  return {
    id,
    title: 'Карточка ' + id,
    columnId,
    column: column.title,
    type: 'feat',
    priority: 'P2',
    status: 'waiting',
    tags: [],
    complexity: 'C2',
    agent: 'coder-1m',
    model: 'savant',
    ...overrides,
  }
}

const CARDS = [
  briefCard('k1', 'review', { title: 'Очередь Review: разгрузка', complexity: 'C2', priority: 'P1' }),
  briefCard('k2', 'review', { title: 'Панель: спектр сложности', complexity: 'C5', priority: 'P0' }),
  briefCard('k3', 'review', { title: 'ADR без оценки', complexity: 'C1', priority: 'P3' }),
  briefCard('k4', 'review', { title: 'Карточка без меты', complexity: null, priority: null }),
  briefCard('k5', 'todo'),
  briefCard('k6', 'done'),
]
const BOARD = { columns: COLUMNS, cards: CARDS }

/** Событие review_verdict в контракте store: payload вердикта уходит в журнал. */
function verdictEvent(id, cardId, verdict, payload = {}) {
  return {
    id,
    ts: new Date(Date.UTC(2026, 11, 18, 10, 0, id)).toISOString(),
    kind: 'review_verdict',
    cardId,
    agent: 'review-1',
    actor: 'agent',
    payload: { verdict, ...payload },
  }
}

const EVENTS = [
  verdictEvent(1, 'k1', 'approve', { commitRef: 'abc1234', notes: 'ок' }),
  verdictEvent(2, 'k2', 'reject', { notes: 'P1: нет теста' }),
  verdictEvent(3, 'k4', 'approve'),
]

/** Полная карточка из GET /card для правой панели. */
function cardDetail(id, overrides = {}) {
  return {
    id,
    title: 'Карточка ' + id,
    columnId: 'review',
    column: 'Review',
    comments: [{ id: 'c1', author: 'lead', text: 'approve: ок', createdAt: '2026-12-18T09:00:00.000Z' }],
    flow: { stage: 'review', owner: true, transitions: ['approve', 'accept', 'return'] },
    events: [],
    ...overrides,
  }
}

/**
 * Фейковый транспорт панели: board/journal/card отдают фикстуры, flowEvent
 * записывает вызов. fail*(callNumber) -> Error | null управляет сбоями без сети.
 */
function fakeTransport({ board = BOARD, events = EVENTS, card = null, failBoard, failJournal, failCard, flowEvent } = {}) {
  const calls = { board: 0, journal: [], card: [], flowEvent: [] }
  const transport = {
    board: async () => {
      calls.board += 1
      const failure = failBoard ? failBoard(calls.board) : null
      if (failure) throw failure
      return structuredClone(board)
    },
    journal: async (params) => {
      calls.journal.push(params)
      const failure = failJournal ? failJournal(calls.journal.length) : null
      if (failure) throw failure
      return { ok: true, events: structuredClone(events), cursor: events.length ? events[events.length - 1].id : 0 }
    },
    card: async (id) => {
      calls.card.push(id)
      const failure = failCard ? failCard(calls.card.length) : null
      if (failure) throw failure
      return structuredClone(card ?? cardDetail(id))
    },
    flowEvent: async (params) => {
      calls.flowEvent.push(params)
      if (flowEvent) return flowEvent(params)
      return { ok: true, from: 'review', to: 'testing', eventId: 9 }
    },
  }
  return { transport, calls }
}

let root = null
let host = null

/** Монтирование с ожиданием эффектов: act дожидает ответ транспорта. */
async function mount(element) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root.render(element) })
  return host
}

/** Пустой act: дожимает микротаски (запрос -> состояние). */
async function flush() {
  await act(async () => {})
}

async function click(element) {
  assert.ok(element, 'элемент для клика не найден')
  await act(async () => { element.click() })
}

async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

async function pressEscape() {
  await act(async () => {
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
}

const byText = (nodes, text) => [...nodes].find((node) => node.textContent.trim() === text)

const rowIds = (hostElement) => [...hostElement.querySelectorAll('.review-table tbody tr')]
  .map((row) => row.querySelector('.review-card-id').textContent)

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('экран: дескриптор маршрута /review-queue', () => {
  assert.equal(descriptor.path, '/review-queue')
  assert.equal(descriptor.label, 'Очередь Review')
  assert.equal(descriptor.Component, ReviewQueueScreen)
  assert.deepEqual(Object.keys(descriptor).sort(), ['Component', 'label', 'path'])
})

test('сложность: C1-C5 из строки и числа, остальное - не оценено', () => {
  assert.deepEqual([...REVIEW_STATES], ['approved', 'blocked', 'pending'])
  assert.deepEqual(REVIEW_STATE_LABELS, { approved: 'approve', blocked: 'block', pending: 'без вердикта' })
  assert.deepEqual(REVIEW_SORTS.map((item) => item.id), ['queue', 'complexity', 'card'])
  assert.equal(complexityOf('C3'), 'C3')
  assert.equal(complexityOf(' c5 '), 'C5')
  assert.equal(complexityOf(2), 'C2')
  assert.equal(complexityOf('C9'), null)
  assert.equal(complexityOf(null), null)
})

test('вердикты: последний по карточке, reject -> block, мусор пропускается', () => {
  const map = verdictsByCard([
    verdictEvent(1, 'k1', 'approve', { commitRef: 'aaa0001' }),
    { id: 2, kind: 'comment_added', cardId: 'k1', payload: {} },
    verdictEvent(3, 'k1', 'reject', { notes: 'вернул' }),
    verdictEvent(4, 'k2', 'lgtm'),
    { id: 5, kind: 'review_verdict', payload: { verdict: 'approve' } },
  ])
  assert.equal(map.size, 1)
  const k1 = map.get('k1')
  assert.equal(k1.state, 'blocked')
  assert.equal(k1.notes, 'вернул')
  assert.equal(k1.commitRef, '')
  assert.equal(k1.reviewer, 'review-1')
  assert.equal(k1.at, verdictEvent(3, 'k1', 'reject').ts)
})

test('кандидаты: только колонка Review, вердикт из журнала, чужая колонка не карточка', () => {
  const verdicts = verdictsByCard(EVENTS)
  const cards = reviewCandidates(BOARD, verdicts)
  assert.deepEqual(cards.map((card) => card.id), ['k1', 'k2', 'k3', 'k4'])
  assert.deepEqual(cards.map((card) => card.state), ['approved', 'blocked', 'pending', 'approved'])
  assert.equal(cards[0].commitRef, 'abc1234')
  assert.equal(cards[2].complexity, 'C1')
  assert.equal(cards[3].complexity, null)

  assert.deepEqual(reviewCandidates({ columns: [{ id: 'todo', title: 'Todo' }], cards: CARDS }, verdicts), [])
  const byTitle = reviewCandidates({
    columns: [{ id: 'x', title: 'Review' }],
    cards: [{ id: 'k9', columnId: 'x', title: 't', complexity: 'C3' }],
  })
  assert.deepEqual(byTitle.map((card) => [card.id, card.complexity, card.state]), [['k9', 'C3', 'pending']])
  assert.equal(reviewColumnOf({ columns: COLUMNS })?.id, 'review')
  assert.equal(reviewColumnOf({}), null)
})

test('сводка и спектр: числа по вердиктам и оценкам C1-C5', () => {
  const cards = reviewCandidates(BOARD, verdictsByCard(EVENTS))
  assert.deepEqual(summarizeReviewQueue(cards), { total: 4, approved: 2, blocked: 1, pending: 1 })
  assert.deepEqual(complexityCounts(cards), [
    { complexity: 'C1', count: 1 },
    { complexity: 'C2', count: 1 },
    { complexity: 'C3', count: 0 },
    { complexity: 'C4', count: 0 },
    { complexity: 'C5', count: 1 },
  ])
  assert.deepEqual(['P0', 'P1', 'P2', 'P3', null, 'PX'].map(priorityRank), [0, 1, 2, 3, 4, 4])
})

test('сортировка, поиск и очередь ревьюера', () => {
  const cards = reviewCandidates(BOARD, verdictsByCard(EVENTS))
  assert.deepEqual(sortReviewCards(cards, 'queue').map((card) => card.id), ['k2', 'k1', 'k3', 'k4'])
  assert.deepEqual(sortReviewCards(cards, 'complexity').map((card) => card.id), ['k3', 'k1', 'k2', 'k4'])
  assert.deepEqual(sortReviewCards(cards, 'card').map((card) => card.id), ['k1', 'k2', 'k3', 'k4'])
  assert.deepEqual(reviewerQueue(cards).map((card) => card.id), ['k2', 'k3'])
  assert.deepEqual(reviewerQueue([]), [])
  assert.equal(matchesReviewQuery(cards[0], 'K1'), true)
  assert.equal(matchesReviewQuery(cards[0], 'разгрузка'), true)
  assert.equal(matchesReviewQuery(cards[0], 'спектр'), false)
  assert.equal(matchesReviewQuery(cards[0], '   '), true)
})

test('загрузка: доска и журнал параллельно, страница вердиктов читается до конца', async () => {
  const page = Array.from({ length: 500 }, (_, index) => verdictEvent(index + 1, 'k' + (index + 1), 'approve'))
  const calls = []
  const transport = {
    board: async () => ({ columns: [{ id: 'review', title: 'Review' }], cards: [] }),
    journal: async (params) => {
      calls.push(params)
      if (params.since === 0) return { ok: true, events: page, cursor: 500 }
      return { ok: true, events: [verdictEvent(501, 'k501', 'reject')], cursor: 501 }
    },
  }
  await loadReviewQueue(transport)
  assert.deepEqual(calls, [
    { kind: 'review_verdict', since: 0, limit: 500 },
    { kind: 'review_verdict', since: 500, limit: 500 },
  ])
})

test('экран: цифры, спектр C1-C5, строки кандидатов и очередь ревьюера', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))

  assert.deepEqual(calls.journal, [{ kind: 'review_verdict', since: 0, limit: 500 }])

  const kpi = hostElement.querySelector('[role="group"][aria-label="Сводка очереди Review"]')
  assert.deepEqual([...kpi.querySelectorAll('.kpi-value')].map((node) => node.textContent), ['4', '2', '1', '1'])

  const spectrum = hostElement.querySelector('[aria-label="Спектр сложности C1-C5"]')
  assert.deepEqual(
    [...spectrum.querySelectorAll('.review-spectrum-item')].map((node) => node.getAttribute('aria-label')),
    ['C1: 1', 'C2: 1', 'C3: 0', 'C4: 0', 'C5: 1'],
  )
  assert.equal(spectrum.querySelector('.review-spectrum-foot').textContent, 'без оценки: 1')

  assert.deepEqual(rowIds(hostElement), ['k2', 'k1', 'k3', 'k4'])
  assert.deepEqual(
    [...hostElement.querySelectorAll('.review-table tbody .review-klass')].map((node) => node.textContent),
    ['block', 'approve', 'без вердикта', 'approve'],
  )

  const rail = hostElement.querySelector('[aria-label="Очередь ревьюера"]')
  assert.deepEqual(
    [...rail.querySelectorAll('.review-rail-meta')].map((node) => node.textContent),
    ['P0 · k2', 'P3 · k3'],
  )
})

test('фильтры: статус и сложность сужают таблицу, сброс возвращает', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))

  const filter = hostElement.querySelector('[aria-label="Фильтр по вердикту"]')
  await click(byText(filter.querySelectorAll('button'), 'approve 2'))
  assert.deepEqual(rowIds(hostElement), ['k1', 'k4'])

  const c5 = hostElement.querySelector('[aria-label="Спектр сложности C1-C5"] [aria-label="C5: 1"]')
  await click(c5)
  assert.equal(hostElement.querySelector('.review-table'), null)
  const empty = hostElement.querySelector('.review-filter-empty')
  assert.ok(empty.textContent.includes('вердикт «approve»'))
  assert.ok(empty.textContent.includes('сложность C5'))

  await click(empty.querySelector('button'))
  assert.equal(rowIds(hostElement).length, 4)
  assert.equal(c5.getAttribute('aria-pressed'), 'false')
})

test('поиск: по номеру и названию, пустой результат предлагает сброс', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))
  const search = hostElement.querySelector('input[aria-label="Поиск по карточкам"]')

  await type(search, 'k1')
  assert.deepEqual(rowIds(hostElement), ['k1'])

  await type(search, 'спектр')
  assert.deepEqual(rowIds(hostElement), ['k2'])

  await type(search, 'нет такого')
  assert.equal(hostElement.querySelector('.review-table'), null)
  assert.ok(hostElement.querySelector('.review-filter-empty').textContent.includes('запрос «нет такого»'))

  await click(hostElement.querySelector('.review-filter-empty button'))
  assert.equal(rowIds(hostElement).length, 4)
})

test('пусто: «Очередь Review пуста», без таблицы', async () => {
  const board = { columns: COLUMNS, cards: CARDS.filter((card) => card.columnId !== 'review') }
  const { transport } = fakeTransport({ board })
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))

  assert.ok(hostElement.textContent.includes('Очередь Review пуста'))
  assert.equal(hostElement.querySelector('.review-table'), null)
})

test('loading: скелетон таблицы до ответа транспорта', async () => {
  const transport = {
    board: () => new Promise(() => {}),
    journal: () => new Promise(() => {}),
  }
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))
  const skeleton = hostElement.querySelector('.review-state [role="status"]')
  assert.ok(skeleton)
  assert.equal(skeleton.getAttribute('aria-busy'), 'true')
  assert.equal(hostElement.querySelector('.review-table'), null)
})

test('error: причина и «Повторить», повтор загружает очередь', async () => {
  const { transport } = fakeTransport({
    failBoard: (call) => (call === 1 ? new ToolError('INTERNAL', 'store недоступен') : null),
  })
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))

  assert.ok(hostElement.querySelector('.error-icon'))
  assert.ok(hostElement.textContent.includes('store недоступен'))

  await click(byText(hostElement.querySelectorAll('button'), 'Повторить'))
  await flush()
  assert.ok(hostElement.querySelector('.review-table'))
})

test('offline: сбой сети после загрузки оставляет последний снимок', async () => {
  let offline = false
  const { transport } = fakeTransport({
    failBoard: () => (offline ? new ToolError('OFFLINE', 'Нет связи с панелью оркестратора') : null),
  })
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))

  offline = true
  await click(byText(hostElement.querySelectorAll('button'), 'Обновить'))
  await flush()

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
  assert.equal(rowIds(hostElement).length, 4)
})

test('drawer: гейты, этап и вердикт approve через flow/event', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))

  await click(byText(hostElement.querySelectorAll('.review-card-link'), 'k1Очередь Review: разгрузка'))
  await flush()

  assert.deepEqual(calls.card, ['k1'])
  let dialog = hostElement.querySelector('[role="dialog"][aria-label="Карточка k1"]')
  assert.ok(dialog)
  assert.deepEqual(
    [...dialog.querySelectorAll('.review-gate')].map((gate) => gate.className),
    ['review-gate is-ok', 'review-gate is-ok', 'review-gate is-unknown', 'review-gate is-ok'],
  )
  assert.ok(dialog.textContent.includes('вердикт ссылается на коммит abc1234'))
  assert.ok(dialog.textContent.includes('не подключено: у панели нет роута итераций'))
  assert.ok(dialog.textContent.includes('комментариев: 1'))
  assert.ok(dialog.textContent.includes('Этап: review'))

  const approve = byText(dialog.querySelectorAll('button'), 'approve')
  const block = byText(dialog.querySelectorAll('button'), 'block')
  assert.equal(approve.disabled, false)
  assert.equal(block.disabled, false)

  await click(approve)
  await flush()
  assert.deepEqual(calls.flowEvent, [{ card: 'k1', event: 'approve', decision: true }])
  assert.equal(calls.board, 2)
  dialog = hostElement.querySelector('[role="dialog"]')
  assert.ok(dialog.textContent.includes('approve записан: review → testing'))

  await pressEscape()
  assert.equal(hostElement.querySelector('[role="dialog"]'), null)
})

test('drawer: отказ flow/event показывается ошибкой, а не тихим успехом', async () => {
  const { transport } = fakeTransport({
    flowEvent: () => ({ error: { code: 'CHECKS_FAILED', message: 'не пройдены проверки этапа review' } }),
  })
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))
  await click(hostElement.querySelector('.review-card-link'))
  await flush()

  await click(byText(hostElement.querySelectorAll('button'), 'approve'))
  await flush()
  assert.ok(hostElement.textContent.includes('не пройдены проверки этапа review'))
})

test('drawer: без переходов approve/return кнопки вердикта отключены с причиной', async () => {
  const { transport } = fakeTransport({
    card: cardDetail('k2', { flow: { stage: 'pre_release', owner: true, transitions: ['complete'] } }),
  })
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))
  await click(hostElement.querySelector('.review-card-link'))
  await flush()

  const approve = byText(hostElement.querySelectorAll('[role="dialog"] button'), 'approve')
  const block = byText(hostElement.querySelectorAll('[role="dialog"] button'), 'block')
  assert.equal(approve.disabled, true)
  assert.equal(approve.getAttribute('title'), 'На этапе карточки нет перехода approve')
  assert.equal(block.disabled, true)
  assert.equal(block.getAttribute('title'), 'На этапе карточки нет перехода return')
})

test('drawer: сбой карточки - причина с повтором, гейт комментария честно молчит', async () => {
  const { transport } = fakeTransport({
    failCard: (call) => (call === 1 ? new ToolError('HTTP_500', 'карточка не прочиталась') : null),
  })
  const hostElement = await mount(React.createElement(ReviewQueueScreen, { transport }))
  await click(hostElement.querySelector('.review-card-link'))
  await flush()

  const dialog = hostElement.querySelector('[role="dialog"]')
  assert.ok(dialog.querySelector('.review-notice.is-danger'))
  assert.ok(dialog.textContent.includes('карточка не прочиталась'))
  assert.ok(dialog.textContent.includes('карточка не загрузилась'))

  await click(dialog.querySelector('.review-notice button'))
  await flush()
  assert.ok(dialog.textContent.includes('комментариев: 1'))
})
