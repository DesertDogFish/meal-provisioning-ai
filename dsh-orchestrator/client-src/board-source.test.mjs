/**
 * k5973 · источник доски: один снимок на подписчиков, тихий поллинг,
 * обновление по вкладке/фокусу и stale-while-revalidate при сбое.
 * Таймеры, часы и события подменяются - тест не ждёт реальные 8 секунд.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { BOARD_REFRESH_MS, createBoardSource, sharedBoardSource } from './board-source.js'

const BOARD = {
  columns: [{ id: 'in_progress', title: 'In Progress', position: 0 }],
  cards: [{ id: 'k1', columnId: 'in_progress', title: 'В работе' }],
}

const flush = () => new Promise((resolve) => setImmediate(resolve))

/** Управляемые часы: интервал проверяется без реального ожидания. */
function clock(start = 1_000_000) {
  let value = start
  return { now: () => value, advance: (ms) => { value += ms } }
}

/** Управляемый setInterval: tick вручную, size - живые таймеры. */
function fakeTimers() {
  let next = 0
  const timers = new Map()
  return {
    setInterval(callback) {
      const id = ++next
      timers.set(id, callback)
      return id
    },
    clearInterval(id) { timers.delete(id) },
    tick() { for (const callback of [...timers.values()]) callback() },
    get size() { return timers.size },
  }
}

/** Фейковое событие-цель (document/window): listeners по типу. */
function fakeEvents(extra = {}) {
  const listeners = new Map()
  return {
    ...extra,
    addEventListener(type, listener) {
      listeners.set(type, new Set([...(listeners.get(type) ?? []), listener]))
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener) },
    dispatch(type) { for (const listener of listeners.get(type) ?? []) listener() },
  }
}

/** Транспорт-фейк: отдаёт текущую доску, умеет падать по команде и считать вызовы. */
function fakeTransport() {
  let board = structuredClone(BOARD)
  let failure = null
  const calls = []
  return {
    calls,
    async board() {
      calls.push('board')
      if (failure) {
        const error = failure
        failure = null
        throw error
      }
      return structuredClone(board)
    },
    setBoard(next) { board = structuredClone(next) },
    failNext(error) { failure = error },
  }
}

/** Источник с управляемыми часами, таймерами и событиями. */
function setup() {
  const transport = fakeTransport()
  const timers = fakeTimers()
  const time = clock()
  const doc = fakeEvents({ hidden: false })
  const win = fakeEvents()
  const source = createBoardSource(transport, {
    document: doc,
    window: win,
    now: time.now,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  })
  return { transport, timers, time, doc, win, source }
}

test('подписка грузит доску, поллинг обновляет снимок, отписка снимает таймер', async () => {
  const { transport, timers, time, source } = setup()
  const unsubscribe = source.subscribe(() => {})
  await flush()

  assert.deepEqual(transport.calls, ['board'])
  assert.equal(source.getSnapshot().status, 'ready')
  assert.equal(source.getSnapshot().data.cards.length, 1)
  assert.equal(timers.size, 1)

  transport.setBoard({ columns: BOARD.columns, cards: [...BOARD.cards, { id: 'k2', columnId: 'in_progress' }] })
  time.advance(BOARD_REFRESH_MS)
  timers.tick()
  await flush()

  assert.equal(transport.calls.length, 2)
  assert.equal(source.getSnapshot().data.cards.length, 2)
  unsubscribe()
  assert.equal(timers.size, 0)
})

test('сбой повтора не гасит снимок: статус ready, данные прежние, пометка stale', async () => {
  const { transport, timers, time, source } = setup()
  const unsubscribe = source.subscribe(() => {})
  await flush()

  transport.failNext(Object.assign(new Error('нет сети'), { code: 'OFFLINE' }))
  time.advance(BOARD_REFRESH_MS)
  timers.tick()
  await flush()

  const snapshot = source.getSnapshot()
  assert.equal(snapshot.status, 'ready')
  assert.equal(snapshot.stale, true)
  assert.equal(snapshot.data.cards.length, 1)
  assert.match(snapshot.error.message, /нет сети/)
  unsubscribe()
})

test('первый сбой без снимка - состояние offline', async () => {
  const { transport, source } = setup()
  transport.failNext(Object.assign(new Error('нет связи'), { code: 'OFFLINE' }))
  const unsubscribe = source.subscribe(() => {})
  await flush()

  assert.equal(source.getSnapshot().status, 'offline')
  assert.equal(source.getSnapshot().data, undefined)
  unsubscribe()
})

test('скрытая вкладка не грузит; возврат вкладки и фокус - грузят', async () => {
  const { transport, timers, time, doc, win, source } = setup()
  const unsubscribe = source.subscribe(() => {})
  await flush()
  assert.equal(transport.calls.length, 1)

  doc.hidden = true
  time.advance(BOARD_REFRESH_MS)
  timers.tick()
  await flush()
  assert.equal(transport.calls.length, 1, 'в фоне запросов нет')

  doc.hidden = false
  time.advance(2000)
  doc.dispatch('visibilitychange')
  await flush()
  assert.equal(transport.calls.length, 2)

  time.advance(2000)
  win.dispatch('focus')
  await flush()
  assert.equal(transport.calls.length, 3)
  unsubscribe()
})

test('свежий снимок переиспользуется, устаревший - перезагружается при новой подписке', async () => {
  const { transport, time, source } = setup()
  source.subscribe(() => {})()
  await flush()
  assert.equal(transport.calls.length, 1)

  time.advance(2000)
  const fresh = source.subscribe(() => {})
  await flush()
  assert.equal(transport.calls.length, 1, 'снимок моложе интервала не перезапрашивается')

  time.advance(BOARD_REFRESH_MS)
  const stale = source.subscribe(() => {})
  await flush()
  assert.equal(transport.calls.length, 2, 'устаревший снимок обновляется')
  fresh()
  stale()
})

test('refresh форсирует запрос, а параллельные повторы делят один полёт', async () => {
  const pending = []
  const transport = { board: () => new Promise((resolve) => { pending.push(resolve) }) }
  const source = createBoardSource(transport, { document: fakeEvents(), window: fakeEvents() })

  const first = source.refresh()
  const second = source.refresh()
  await Promise.resolve()
  assert.equal(pending.length, 1, 'два повтора - один запрос')

  pending[0](structuredClone(BOARD))
  await Promise.all([first, second])
  assert.equal(source.getSnapshot().status, 'ready')
})

test('общий источник: один на транспорт, разные транспорты - разные', () => {
  const first = {}
  const second = {}
  assert.equal(sharedBoardSource(first), sharedBoardSource(first))
  assert.notEqual(sharedBoardSource(first), sharedBoardSource(second))
})

test('k5974: blur снимает таймер, focus - один догон и один таймер', async () => {
  const { transport, timers, time, win, source } = setup()
  const unsubscribe = source.subscribe(() => {})
  await flush()
  assert.equal(timers.size, 1)

  win.dispatch('blur')
  assert.equal(timers.size, 0, 'окно без фокуса не опрашивает')

  time.advance(2000)
  win.dispatch('focus')
  await flush()
  assert.equal(transport.calls.length, 2, 'возврат догнал снимок')
  assert.equal(timers.size, 1, 'интервал не удвоился')
  unsubscribe()
})

test('k5974: скрытие вкладки событием снимает таймер, возврат - догон', async () => {
  const { transport, timers, time, doc, source } = setup()
  const unsubscribe = source.subscribe(() => {})
  await flush()
  assert.equal(timers.size, 1)

  doc.hidden = true
  doc.dispatch('visibilitychange')
  assert.equal(timers.size, 0)

  doc.hidden = false
  time.advance(2000)
  doc.dispatch('visibilitychange')
  await flush()
  assert.equal(transport.calls.length, 2)
  assert.equal(timers.size, 1)
  unsubscribe()
})

test('k5974: без подписчиков таймера нет, и события не шлют запросы', async () => {
  const { transport, timers, doc, win, source } = setup()
  const unsubscribe = source.subscribe(() => {})
  await flush()
  unsubscribe()
  assert.equal(timers.size, 0)

  doc.dispatch('visibilitychange')
  win.dispatch('focus')
  await flush()
  assert.equal(transport.calls.length, 1, 'источник без слушателей молчит')
})

test('k5974: на время повтора refreshing виден, прежние данные не гаснут (SWR)', async () => {
  let release
  const pending = new Promise((resolve) => { release = resolve })
  let calls = 0
  const transport = {
    board() {
      calls += 1
      return calls === 1 ? Promise.resolve(structuredClone(BOARD)) : pending
    },
  }
  const timers = fakeTimers()
  const time = clock()
  const source = createBoardSource(transport, {
    document: fakeEvents({ hidden: false }),
    window: fakeEvents(),
    now: time.now,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  })
  const unsubscribe = source.subscribe(() => {})
  await flush()
  assert.equal(source.getSnapshot().refreshing, false)

  time.advance(BOARD_REFRESH_MS)
  timers.tick()
  const during = source.getSnapshot()
  assert.equal(during.refreshing, true, 'повтор помечен занятым')
  assert.equal(during.status, 'ready', 'скелетон не гасит доску')
  assert.equal(during.data.cards.length, 1)

  release(structuredClone(BOARD))
  await flush()
  assert.equal(source.getSnapshot().refreshing, false)
  unsubscribe()
})
