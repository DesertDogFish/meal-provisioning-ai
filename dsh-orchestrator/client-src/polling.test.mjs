/**
 * Умный поллинг: таймер живёт только пока поверхность активна (вкладка
 * видима, окно в фокусе, корень панели в вьюпорте), на возврате - один
 * догоняющий refresh. Таймеры, события, часы и IntersectionObserver
 * подменяются: тест не ждёт реальные секунды.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { createSmartPolling, isDocumentVisible, isSurfaceActive, isWindowFocused, runWhenActive } from './polling.js'

/** Управляемые часы для minGapMs. */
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

/** Фейковая событие-цель (document/window): listeners по типу. */
function fakeEvents(extra = {}) {
  const listeners = new Map()
  return {
    ...extra,
    addEventListener(type, listener) {
      listeners.set(type, new Set([...(listeners.get(type) ?? []), listener]))
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener) },
    dispatch(type) { for (const listener of listeners.get(type) ?? []) listener() },
    count(type) { return listeners.get(type)?.size ?? 0 },
  }
}

/** Фейковый IntersectionObserver: тест сам решает, что видно. */
function fakeObserver() {
  const instances = []
  class Observer {
    constructor(callback) { this.callback = callback; this.targets = []; instances.push(this) }
    observe(target) { this.targets.push(target) }
    disconnect() { this.targets = [] }
    emit(isIntersecting) { this.callback([{ isIntersecting }]) }
  }
  return { Observer, instances }
}

/** Контроллер с управляемыми окружениями. */
function setup(options = {}) {
  const timers = fakeTimers()
  const time = clock()
  const doc = fakeEvents({ hidden: false })
  const win = fakeEvents()
  const { Observer, instances } = fakeObserver()
  let calls = 0
  const polling = createSmartPolling({
    callback: () => { calls += 1 },
    intervalMs: options.intervalMs ?? 5000,
    document: doc,
    window: win,
    now: time.now,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    IntersectionObserver: Observer,
    ...options,
  })
  return {
    timers, time, doc, win, polling, observer: () => instances.at(-1),
    calls: () => calls,
  }
}

test('поверхность: видимость вкладки, фокус окна и их сочетание', () => {
  const doc = fakeEvents({ hidden: false })
  assert.equal(isDocumentVisible(doc), true)
  assert.equal(isWindowFocused(doc), true, 'без hasFocus считаем окно фокусным')
  doc.hidden = true
  assert.equal(isDocumentVisible(doc), false)
  assert.equal(isSurfaceActive(doc), false)

  const visibility = { visibilityState: 'visible', hasFocus: () => false }
  assert.equal(isDocumentVisible(visibility), true)
  assert.equal(isSurfaceActive(visibility), false, 'видимая вкладка без фокуса не активна')
  visibility.hasFocus = () => true
  assert.equal(isSurfaceActive(visibility), true)
})

test('скрытая вкладка не ставит таймер; возврат - один догон и снова интервал', () => {
  const { doc, timers, polling, calls } = setup()
  doc.hidden = true
  polling.start()
  assert.equal(timers.size, 0, 'в фоне таймера нет')
  assert.equal(calls(), 0)

  doc.hidden = false
  doc.dispatch('visibilitychange')
  assert.equal(calls(), 1, 'возврат догоняет один раз')
  assert.equal(timers.size, 1)

  timers.tick()
  assert.equal(calls(), 2, 'дальше - обычный тик')
})

test('тик при скрытой вкладке без события ничего не шлёт', () => {
  const { doc, timers, polling, calls } = setup()
  polling.start()
  assert.equal(timers.size, 1)
  doc.hidden = true
  timers.tick()
  assert.equal(calls(), 0, 'скрытая вкладка не опрашивается даже при живом таймере')
})

test('blur снимает таймер, focus догоняет и не плодит второй интервал', () => {
  const { win, timers, polling, calls } = setup()
  polling.start()
  assert.equal(timers.size, 1)

  win.dispatch('blur')
  assert.equal(timers.size, 0, 'окно без фокуса - таймера нет')

  win.dispatch('focus')
  assert.equal(calls(), 1, 'фокус догоняет один раз')
  assert.equal(timers.size, 1, 'интервал один, не дублируется')

  win.dispatch('focus')
  assert.equal(calls(), 2, 'повторный фокус - ещё один догон')
  assert.equal(timers.size, 1)
})

test('intervalMs 0: таймера нет, догон по возврату тоже молчит', () => {
  const { win, timers, polling, calls } = setup({ intervalMs: 0 })
  polling.start()
  assert.equal(timers.size, 0)
  win.dispatch('focus')
  assert.equal(calls(), 0)
})

test('enabled=false не ставит таймер; включение ставит его без лишнего вызова', () => {
  const { timers, polling, calls } = setup({ enabled: false })
  polling.start()
  assert.equal(timers.size, 0)
  polling.setEnabled(true)
  assert.equal(timers.size, 1)
  assert.equal(calls(), 0, 'включение не притворяется refresh')
  polling.setEnabled(false)
  assert.equal(timers.size, 0)
})

test('immediate: первый refresh сразу при старте, затем интервал', () => {
  const { timers, polling, calls } = setup({ immediate: true })
  polling.start()
  assert.equal(calls(), 1)
  assert.equal(timers.size, 1)
  timers.tick()
  assert.equal(calls(), 2)
})

test('minGapMs: догон сразу после тика не дублирует запрос', () => {
  const { time, win, timers, polling, calls } = setup({ minGapMs: 1000 })
  polling.start()
  timers.tick()
  assert.equal(calls(), 1)
  win.dispatch('focus')
  assert.equal(calls(), 1, 'в пределах зазора догон пропущен')
  time.advance(1000)
  win.dispatch('focus')
  assert.equal(calls(), 2)
})

test('IntersectionObserver: скрытый корень панели останавливает, видимый - догоняет', () => {
  const { polling, timers, calls, observer } = setup()
  const root = {}
  polling.setRoot(root)
  polling.start()
  assert.equal(timers.size, 1)

  observer().emit(false)
  assert.equal(timers.size, 0, 'корень вне вьюпорта - пауза')
  timers.tick()

  observer().emit(true)
  assert.equal(calls(), 1, 'появление в вьюпорте - догон')
  assert.equal(timers.size, 1)
})

test('stop снимает таймер и слушателей: события больше ничего не будят', () => {
  const { doc, win, timers, polling, calls } = setup()
  polling.start()
  polling.stop()
  assert.equal(timers.size, 0)
  assert.equal(doc.count('visibilitychange'), 0)
  assert.equal(win.count('focus'), 0)
  win.dispatch('focus')
  doc.dispatch('visibilitychange')
  assert.equal(calls(), 0)
  assert.equal(timers.size, 0)
})
test('runWhenActive: скрытая вкладка откладывает запуск, возврат запускает один раз', () => {
  const doc = fakeEvents({ hidden: true })
  const win = fakeEvents()
  let runs = 0
  const stop = runWhenActive(() => { runs += 1 }, { document: doc, window: win })
  assert.equal(runs, 0, 'в фоне прогрев не идёт')

  doc.hidden = false
  doc.dispatch('visibilitychange')
  assert.equal(runs, 1)
  win.dispatch('focus')
  doc.dispatch('visibilitychange')
  assert.equal(runs, 1, 'повторный возврат не запускает второй раз')
  stop()
})

test('runWhenActive: окно без фокуса ждёт focus', () => {
  const doc = fakeEvents({ hidden: false, hasFocus: () => false })
  const win = fakeEvents()
  let runs = 0
  runWhenActive(() => { runs += 1 }, { document: doc, window: win })
  assert.equal(runs, 0)
  win.dispatch('focus')
  assert.equal(runs, 1)
})

test('runWhenActive: отмена снимает ожидание', () => {
  const doc = fakeEvents({ hidden: true })
  const win = fakeEvents()
  let runs = 0
  const stop = runWhenActive(() => { runs += 1 }, { document: doc, window: win })
  stop()
  doc.hidden = false
  doc.dispatch('visibilitychange')
  assert.equal(runs, 0)
})