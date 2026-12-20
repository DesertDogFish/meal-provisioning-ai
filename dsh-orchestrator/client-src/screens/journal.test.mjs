/**
 * S5 · journal.jsx: лента событий на фикстуре ответа GET /journal (курсор since),
 * фильтры, live-пауза, окно старых, состояния S10 и карточка-ссылка в drawer.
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
globalThis.localStorage = window.localStorage

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { Component, JournalView, default: screen, label, path } = await import('./journal.jsx')

/** Событие в конверте store, как его отдаёт journal-роут. */
function wire(input) {
  return {
    id: input.id,
    ts: input.ts,
    kind: input.kind,
    cardId: input.cardId ?? null,
    agent: input.agent ?? null,
    model: null,
    actor: input.actor ?? (input.agent ? 'agent' : 'system'),
    expId: null,
    arm: input.arm ?? null,
    payload: input.payload ?? {},
    rulesVersion: 'test',
  }
}

const EVENTS = [
  wire({ id: 101, ts: '2026-12-18T14:32:00', kind: 'ci', cardId: 'k4687', agent: 'ci', payload: { text: 'CI: прогон #4821 зелёный' } }),
  wire({ id: 102, ts: '2026-12-18T14:28:00', kind: 'commit', cardId: 'k4687', agent: 'coder-1m', payload: { text: 'Коммит a1f3c2e' } }),
  wire({ id: 103, ts: '2026-12-18T13:55:00', kind: 'measure', cardId: 'k4687', actor: 'lead', payload: { text: 'Замер t_code - 22 мин' } }),
  wire({ id: 104, ts: '2026-12-17T18:20:00', kind: 'transition', cardId: 'k4690', actor: 'lead', payload: { text: 'Переход Review → Done' } }),
  wire({ id: 105, ts: '2026-12-17T17:05:00', kind: 'comment', cardId: 'k4694', agent: 'coder-3o', payload: { text: 'Комментарий: «нужен отчёт»' } }),
  wire({ id: 106, ts: '2026-12-16T09:00:00', kind: 'mystery', payload: { stage: 't_code' } }),
]

const TODAY = '2026-12-18'

/**
 * Фейковый journal-транспорт: как хост, отдаёт страницу журнала по возрастанию id -
 * latest (последняя), before (старее id) или since (вперёд), с серверными фильтрами
 * kind/card/actor. push добавляет новые события, failWith - один отказ на следующий вызов.
 */
function fakeTransport(options = {}) {
  const events = structuredClone(options.seed ?? EVENTS)
  const calls = { journal: [], card: [] }
  let failure = options.fail ?? null
  let persistent = false
  const transport = {
    async journal(params = {}) {
      calls.journal.push(params)
      if (failure) {
        const error = failure
        if (!persistent) failure = null
        throw error
      }
      const limit = params.limit ?? 50
      const matching = events
        .filter((event) => params.kind === undefined || event.kind === params.kind)
        .filter((event) => params.card === undefined || event.cardId === params.card)
        .filter((event) => params.actor === undefined || event.actor === params.actor)
        .sort((a, b) => a.id - b.id)
      let page
      let hasMore
      if (params.latest) {
        page = matching.slice(-limit)
        hasMore = matching.length > limit
      } else if (params.before !== undefined) {
        const older = matching.filter((event) => event.id < params.before)
        page = older.slice(-limit)
        hasMore = older.length > limit
      } else {
        const since = params.since ?? 0
        const rest = matching.filter((event) => event.id > since)
        page = rest.slice(0, limit)
        hasMore = rest.length > limit
      }
      return {
        ok: true,
        events: structuredClone(page),
        cursor: page.length ? page[page.length - 1].id : params.before ?? params.since ?? 0,
        oldest: page.length ? page[0].id : params.before ?? null,
        hasMore,
      }
    },
    async card(id) {
      calls.card.push(id)
      return { id, title: 'Карточка ' + id, note: '', comments: [], attachments: [], events: [], flow: null }
    },
  }
  return {
    transport,
    calls,
    events,
    push(...items) { events.push(...items) },
    failWith(error, { persist = false } = {}) { failure = error; persistent = persist },
    recover() { failure = null; persistent = false },
  }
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

/** Пауза внутри act: даёт сработать таймеру live-опроса и примениться его ответу. */
async function wait(ms) {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })
}

async function click(element) {
  await act(async () => { element.click() })
}

async function setValue(element, value) {
  const proto = element.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new window.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

const rows = (hostElement) => [...hostElement.querySelectorAll('.j-row')]
const texts = (hostElement, selector) => [...hostElement.querySelectorAll(selector)].map((node) => node.textContent)

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
  window.localStorage.clear()
})

test('экран: дескриптор маршрута /journal', () => {
  assert.equal(path, '/journal')
  assert.equal(label, 'Журнал')
  assert.equal(typeof Component, 'function')
  assert.equal(screen.path, '/journal')
  assert.equal(screen.label, 'Журнал')
  assert.equal(screen.Component, Component)
})

test('лента: группировка по дням, иконки категорий, карточка-ссылка, агент и время', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(JournalView, { transport, today: TODAY }))

  assert.deepEqual(texts(hostElement, '.day-head h2'), ['Сегодня', 'Вчера', '16 декабря'])
  assert.deepEqual(texts(hostElement, '.day-head span'), ['3 событий', '2 событий', '1 событий'])
  assert.equal(rows(hostElement).length, EVENTS.length)

  assert.equal(rows(hostElement)[0].querySelector('.j-text').textContent, 'CI: прогон #4821 зелёный')
  assert.ok(rows(hostElement)[0].querySelector('.j-icon.is-success .i-check'))
  assert.ok(rows(hostElement)[1].querySelector('.j-icon.is-accent .i-commit'))
  assert.deepEqual(texts(hostElement, '.j-card').slice(0, 4), ['k4687', 'k4687', 'k4687', 'k4690'])
  assert.equal(rows(hostElement)[2].querySelector('.j-actor').textContent, 'lead')
  assert.equal(rows(hostElement)[0].querySelector('.j-agent').textContent, 'CI')
  assert.equal(rows(hostElement)[0].querySelector('.j-time').textContent, '14:32')
  assert.equal(rows(hostElement)[5].querySelector('.j-agent').textContent, 'mystery')
  assert.equal(rows(hostElement)[5].querySelector('.j-text').textContent, 'mystery · stage: t_code')
  assert.equal(hostElement.querySelectorAll('.j-card-none').length, 1)
})

test('фильтры: тип, карточка и агент ищут на сервере, период и поиск - по ленте', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(JournalView, { transport, today: TODAY }))

  await setValue(hostElement.querySelector('#j-type'), 'commit')
  await flush()
  assert.equal(hostElement.querySelector('#j-type').value, 'commit')
  assert.deepEqual(texts(hostElement, '.j-text'), ['Коммит a1f3c2e'])
  assert.equal(calls.journal.at(-1).kind, 'commit', 'тип ушёл на сервер')

  await setValue(hostElement.querySelector('#j-type'), 'all')
  await flush()
  await setValue(hostElement.querySelector('#j-card'), 'k4687')
  await flush()
  assert.equal(rows(hostElement).length, 3)
  assert.equal(calls.journal.at(-1).card, 'k4687', 'карточка ушла на сервер')

  await setValue(hostElement.querySelector('#j-card'), '')
  await flush()
  await setValue(hostElement.querySelector('#j-actor'), 'lead')
  await flush()
  assert.deepEqual(texts(hostElement, '.j-text'), ['Замер t_code - 22 мин', 'Переход Review → Done'])
  assert.equal(calls.journal.at(-1).actor, 'lead')

  await setValue(hostElement.querySelector('#j-actor'), 'all')
  await flush()
  await setValue(hostElement.querySelector('#j-from'), '2026-12-17')
  assert.equal(rows(hostElement).length, 5)
  await setValue(hostElement.querySelector('#j-to'), '2026-12-17')
  assert.equal(rows(hostElement).length, 2)

  await setValue(hostElement.querySelector('#j-from'), '')
  await setValue(hostElement.querySelector('#j-to'), '')
  await setValue(hostElement.querySelector('#j-search'), 'k4694')
  assert.deepEqual(texts(hostElement, '.j-text'), ['Комментарий: «нужен отчёт»'])
  assert.ok(hostElement.querySelector('.search-clear'))
})

test('фильтры: пустой результат и сброс возвращают ленту', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(JournalView, { transport, today: TODAY }))

  await setValue(hostElement.querySelector('#j-search'), 'ничего-такого-нет')
  assert.equal(rows(hostElement).length, 0)
  assert.ok(hostElement.querySelector('.empty-found').textContent.includes('Нет событий по фильтру'))

  await click([...hostElement.querySelectorAll('.empty-found button')].find((button) => button.textContent === 'Сбросить фильтры'))
  await flush()
  assert.equal(rows(hostElement).length, EVENTS.length)
  assert.equal(hostElement.querySelector('.empty-found'), null)
})

test('live: пауза копит новые события, счётчик и продолжение', async () => {
  const feed = fakeTransport({ seed: EVENTS.slice(0, 2) })
  const hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY, pollIntervalMs: 5 }))

  feed.push(wire({ id: 201, ts: '2026-12-18T15:00:00', kind: 'create', cardId: 'k4700', agent: 'lead', payload: { text: 'Новое событие' } }))
  await wait(40)
  assert.equal(rows(hostElement).length, 3)
  assert.equal(rows(hostElement)[0].querySelector('.j-text').textContent, 'Новое событие')

  await click([...hostElement.querySelectorAll('.journal-live button')].find((button) => button.textContent.includes('Пауза')))
  assert.ok(hostElement.querySelector('.journal-live.is-paused'))
  feed.push(wire({ id: 202, ts: '2026-12-18T15:01:00', kind: 'create', cardId: 'k4700', agent: 'lead', payload: { text: 'Пока на паузе' } }))
  await wait(40)
  assert.equal(rows(hostElement).length, 3)
  assert.equal(hostElement.querySelector('.j-new').textContent, '+1 новых')

  await click(hostElement.querySelector('.j-new'))
  assert.equal(rows(hostElement).length, 4)
  assert.equal(rows(hostElement)[0].querySelector('.j-text').textContent, 'Пока на паузе')
  assert.equal(hostElement.querySelector('.j-new'), null)
  assert.ok([...hostElement.querySelectorAll('.journal-live button')].some((button) => button.textContent.includes('Продолжить')))

  await click([...hostElement.querySelectorAll('.journal-live button')].find((button) => button.textContent.includes('Продолжить')))
  assert.equal(hostElement.querySelector('.live-status').textContent, 'live')

  feed.failWith(new Error('сеть пропала'), { persist: true })
  await wait(40)
  assert.equal(hostElement.querySelector('.live-status').textContent, 'нет связи')
  feed.recover()
  await wait(40)
  assert.equal(hostElement.querySelector('.live-status').textContent, 'live')
})

test('подгрузка старых: последняя страница сразу, дальше прокрутка вверх и кнопка', async () => {
  const seed = Array.from({ length: 12 }, (_, index) => wire({
    id: index + 1,
    ts: '2026-12-18T' + String(10 + index).padStart(2, '0') + ':00:00',
    kind: 'tick',
    payload: { text: 'Событие ' + (index + 1) },
  }))
  const { transport, calls } = fakeTransport({ seed })
  const hostElement = await mount(React.createElement(JournalView, { transport, today: TODAY, pageSize: 5 }))

  // Вход - последняя страница (свежие события), а не начало журнала.
  assert.equal(rows(hostElement).length, 5)
  assert.equal(rows(hostElement)[0].querySelector('.j-text').textContent, 'Событие 12')
  assert.deepEqual(calls.journal.map((args) => args.latest), [true])
  assert.ok(hostElement.querySelector('.feed-count').textContent.includes('Показано 5 · есть старые'))

  const scroll = hostElement.querySelector('.journal-scroll')
  await act(async () => { scroll.dispatchEvent(new window.Event('scroll', { bubbles: true })) })
  await flush()
  assert.equal(rows(hostElement).length, 10)
  assert.equal(calls.journal.at(-1).before, 8, 'вглубь идём от самого старого загруженного')

  const more = [...hostElement.querySelectorAll('.feed-more button')][0]
  await click(more)
  await flush()
  assert.equal(rows(hostElement).length, 12)
  assert.equal(more.textContent, 'Старых событий нет')
  assert.equal(more.disabled, true)
})

test('длинный журнал не читается целиком: вход - одна последняя страница', async () => {
  const seed = Array.from({ length: 5001 }, (_, index) => wire({
    id: index + 1,
    ts: '2026-12-18T10:00:00',
    kind: 'tick',
  }))
  const feed = fakeTransport({ seed })
  const hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY }))

  assert.equal(feed.calls.journal.length, 1, 'на вход один запрос, а не весь журнал')
  assert.equal(feed.calls.journal[0].latest, true)
  assert.equal(rows(hostElement).length, 50)
  assert.ok(hostElement.querySelector('.feed-count').textContent.includes('Показано 50 · есть старые'))
})

test('пусто: журнал без событий показывает пустое состояние S10', async () => {
  const { transport } = fakeTransport({ seed: [] })
  const hostElement = await mount(React.createElement(JournalView, { transport, today: TODAY }))
  assert.ok(hostElement.querySelector('.state-body.is-center'))
  assert.equal(hostElement.querySelector('.state-title').textContent, 'Журнал пуст')
  assert.ok(hostElement.textContent.includes('Плагин ещё не записал ни одного события'))
})

test('ошибка: сбой journal показывает ошибку с причиной и повтором', async () => {
  const failure = Object.assign(new Error('store недоступен'), { code: 'HTTP_500' })
  const feed = fakeTransport({ fail: failure })
  const hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY }))

  assert.ok(hostElement.querySelector('.error-icon'))
  assert.equal(hostElement.querySelector('.state-title').textContent, 'Не удалось загрузить журнал')
  assert.ok(hostElement.textContent.includes('store недоступен'))

  await click([...hostElement.querySelectorAll('button')].find((button) => button.textContent.includes('Повторить')))
  assert.equal(rows(hostElement).length, EVENTS.length)
})

test('не подключено: NOT_CONNECTED - честный заголовок, а не ошибка связи', async () => {
  const failure = Object.assign(new Error('Инструмент «journal» не подключён к панели'), { code: 'NOT_CONNECTED' })
  const { transport } = fakeTransport({ fail: failure })
  const hostElement = await mount(React.createElement(JournalView, { transport, today: TODAY }))

  assert.equal(hostElement.querySelector('.state-title').textContent, 'Журнал не подключён')
  assert.ok(hostElement.textContent.includes('нет роута панели'))
  assert.equal(hostElement.querySelector('.offline-bar'), null)
})

test('offline: сбой сети показывает полосу «нет связи»', async () => {
  const failure = Object.assign(new Error('нет сети'), { code: 'OFFLINE' })
  const { transport } = fakeTransport({ fail: failure })
  const hostElement = await mount(React.createElement(JournalView, { transport, today: TODAY }))

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
})

test('карточка-ссылка открывает реальный drawer и закрывается', async () => {
  const feed = fakeTransport()
  const hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY }))

  await click(hostElement.querySelector('.j-card'))
  assert.deepEqual(feed.calls.card, ['k4687'])
  assert.ok(hostElement.querySelector('.orch-card-drawer'))
  assert.equal(hostElement.querySelector('.drawer-title').textContent, 'Карточка k4687')

  await click(hostElement.querySelector('.drawer-close'))
  assert.equal(hostElement.querySelector('.orch-card-drawer'), null)
})

test('страницы идут от свежих к старым по before, без чтения журнала с начала', async () => {
  const seed = Array.from({ length: 120 }, (_, index) => wire({
    id: index + 1,
    ts: '2026-12-18T' + String(10 + Math.floor(index / 60)).padStart(2, '0') + ':' + String(index % 60).padStart(2, '0') + ':00',
    kind: 'tick',
  }))
  const feed = fakeTransport({ seed })
  const hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY }))

  assert.equal(feed.calls.journal.length, 1)
  await click([...hostElement.querySelectorAll('.feed-more button')][0])
  await flush()
  await click([...hostElement.querySelectorAll('.feed-more button')][0])
  await flush()

  assert.deepEqual(feed.calls.journal.map((args) => ({ latest: args.latest, before: args.before, since: args.since })), [
    { latest: true, before: undefined, since: undefined },
    { latest: undefined, before: 71, since: undefined },
    { latest: undefined, before: 21, since: undefined },
  ])
  assert.equal(hostElement.querySelectorAll('.j-row').length, 120)
  assert.ok(hostElement.querySelector('.feed-count').textContent.includes('журнал до начала'))
})

test('фильтры журнала переживают уход с экрана и перезагрузку панели', async () => {
  const feed = fakeTransport()
  let hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY }))
  await setValue(hostElement.querySelector('#j-card'), 'k4687')
  await flush()
  assert.equal(rows(hostElement).length, 3)

  await act(async () => { root.unmount() })
  root = null
  host.remove()

  hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY }))
  assert.equal(hostElement.querySelector('#j-card').value, 'k4687')
  assert.equal(rows(hostElement).length, 3)
  assert.equal(JSON.parse(window.localStorage.getItem('panel.ui')).journalFilters.card, 'k4687')
})

test('k5974: на время первой загрузки виден индикатор повтора, затем он гаснет', async () => {
  const feed = fakeTransport()
  const original = feed.transport.journal
  let release
  const gate = new Promise((resolve) => { release = resolve })
  let first = true
  feed.transport.journal = async (params) => {
    if (first) {
      first = false
      await gate
    }
    return original(params)
  }
  const hostElement = await mount(React.createElement(JournalView, { transport: feed.transport, today: TODAY }))

  assert.ok(hostElement.querySelector('.live-busy'), 'идёт повтор - индикатор на месте')
  assert.ok(hostElement.querySelector('.state-skeleton'), 'данных ещё нет - честный скелетон')

  await act(async () => { release() })
  await flush()
  assert.equal(hostElement.querySelector('.live-busy'), null, 'ответ пришёл - индикатор снят')
  assert.equal(hostElement.querySelectorAll('.j-row').length, EVENTS.length)
})
