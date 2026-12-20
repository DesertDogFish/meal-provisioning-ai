/**
 * S3 · drawer.jsx: рендер drawer карточки на happy-dom с фикстурой карточки.
 * node:test + react-dom/client; JSX модуля грузится esbuild-хуком, CSS среза - как текст.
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
    if (pathname.endsWith('.css')) {
      const source = fs.readFileSync(new URL(url), 'utf8')
      return { format: 'module', source: 'export default ' + JSON.stringify(source), shortCircuit: true }
    }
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
globalThis.KeyboardEvent = window.KeyboardEvent
globalThis.File = window.File
globalThis.FileReader = window.FileReader
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { CardDrawer, CARD_TABS } = await import('./drawer.jsx')
const { notConnected } = await import('../transport.js')
const { focusableWithin } = await import('./components.jsx')

const CREATED = '2026-12-18T10:00:00.000Z'
const ATTACHMENT = Object.freeze({
  id: 'a1',
  cardId: 'k4687',
  name: 'board.png',
  mime: 'image/png',
  size: 248000,
  addedBy: 'user',
  addedAt: CREATED,
  url: '/api/orchestrator/card/attachment?id=a1',
})

/** Карточка в контракте роута GET /api/orchestrator/card. */
function fixtureCard(overrides = {}) {
  return {
    id: 'k4687',
    title: 'Флоу + store: событие двигает карточку',
    columnId: 'in_progress',
    column: 'In Progress',
    type: 'feat',
    priority: 'P1',
    note: '## Что меняем\n- card.moved двигает карточку',
    status: 'running',
    statusReason: null,
    tags: ['ui', 'store'],
    complexity: 3,
    agent: 'coder-1m',
    model: 'SubQ Savant 1.4',
    release: 'rel-17.12',
    parent: 'k4618',
    orderNo: 1,
    prev: 'k4686',
    createdAt: CREATED,
    updatedAt: CREATED,
    doneAt: null,
    comments: [
      { id: 'c1', cardId: 'k4687', author: 'lead', source: 'agent', text: 'Проверить \u0060accent-soft\u0060', requiresAck: true, createdAt: CREATED, acks: [] },
      { id: 'c2', cardId: 'k4687', author: 'owner', source: 'human', text: 'Ок', requiresAck: false, createdAt: CREATED, acks: [] },
    ],
    children: [],
    events: [
      { id: 'e1', ts: CREATED, kind: 'comment_added', actor: 'lead', agent: 'lead', rulesVersion: '1', reason: null },
      { id: 'e2', ts: CREATED, kind: 'flow_transition', actor: 'user', agent: null, rulesVersion: '1', reason: 'в работу' },
    ],
    attachments: [],
    flow: { stage: 'coding', owner: true, transitions: ['accept', 'return'] },
    ...overrides,
  }
}

/** Транспорт-фейк: помнит вызовы и обновляет карточку так же, как роуты панели. */
function fakeTransport(initial = fixtureCard(), { board: initialBoard, brief, measures } = {}) {
  const calls = []
  let card = initial
  return {
    calls,
    card: async (id) => { calls.push(['card', id]); return card },
    board: async () => {
      calls.push(['board'])
      if (initialBoard instanceof Error) throw initialBoard
      return initialBoard ?? { columns: [], cards: [] }
    },
    call: async (tool, args) => {
      calls.push([tool, args])
      if (tool === 'change') {
        // Патч применяется как роут панели: note - описание, status/statusReason - метка статуса.
        card = { ...card, ...args.patch }
        return { ok: true, card }
      }
      if (brief && (tool === 'brief' || tool === 'briefs')) {
        if (brief.error) throw brief.error
        return tool === 'brief' ? { ok: true, brief: brief.current ?? null } : { ok: true, briefs: brief.versions ?? [] }
      }
      if (measures && tool === 'measures') {
        if (measures.error) throw measures.error
        return { ok: true, card: 'k4687', measurements: measures.list ?? [] }
      }
      throw notConnected(tool)
    },
    comment: async (id, content) => {
      calls.push(['comment', id, content])
      card = {
        ...card,
        comments: [...card.comments, { id: 'c' + (card.comments.length + 1), cardId: id, author: 'user', source: 'human', text: content, requiresAck: false, createdAt: CREATED, acks: [] }],
      }
      return { ok: true, comment: card.comments.at(-1) }
    },
    ack: async (id, commentId) => {
      calls.push(['ack', id, commentId])
      card = {
        ...card,
        comments: card.comments.map((item) => (item.id === commentId
          ? { ...item, acks: [...item.acks, { commentId, agent: 'user', ackedAt: CREATED }] }
          : item)),
      }
      return { ok: true, ack: { commentId, agent: 'user' } }
    },
    attach: async (params) => { calls.push(['attach', params]); return { ok: true } },
    detach: async (id, attachmentId) => {
      calls.push(['detach', id, attachmentId])
      card = { ...card, attachments: card.attachments.filter((item) => item.id !== attachmentId) }
      return { ok: true }
    },
    flowEvent: async (params) => { calls.push(['flowEvent', params]); return { ok: true } },
  }
}

/** Монтирование drawer в happy-dom и действия пользователя внутри act. */
async function mount(props) {
  const host = window.document.createElement('div')
  window.document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(CardDrawer, props)) })
  return {
    host,
    get drawer() { return host.querySelector('.drawer') },
    async click(node) {
      assert.ok(node, 'клик по отсутствующему элементу')
      await act(async () => { node.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
    },
    async type(node, value) {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set
      await act(async () => {
        setter.call(node, value)
        node.dispatchEvent(new window.Event('input', { bubbles: true }))
      })
    },
    async key(node, key, init = {}) {
      await act(async () => { node.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })) })
    },
    async choose(node, value) {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set
      await act(async () => {
        setter.call(node, value)
        node.dispatchEvent(new window.Event('change', { bubbles: true }))
      })
    },
    async unmount() { await act(async () => { root.unmount() }); host.remove() },
  }
}

const tab = (host, id) => host.querySelector('[data-tab="' + id + '"]')
const button = (host, label) => [...host.querySelectorAll('button')].find((node) => node.textContent.trim().startsWith(label))

test('шапка: карточка из транспорта, мета и шесть табов', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport() })
  assert.equal(view.drawer.getAttribute('data-state'), 'description')
  assert.equal(view.host.querySelector('.drawer-id').textContent, 'k4687')
  assert.equal(view.host.querySelector('.drawer-title').textContent, 'Флоу + store: событие двигает карточку')
  assert.equal(view.host.querySelector('.type-chip').getAttribute('data-type'), 'feat')
  assert.equal(view.host.querySelector('.crit-dot').getAttribute('data-priority'), 'P1')
  assert.equal(view.host.querySelector('.c-badge').textContent, 'C3')
  assert.equal(view.host.querySelector('.status-i').getAttribute('data-status'), 'running')
  assert.deepEqual([...view.host.querySelectorAll('.drawer-tab')].map((node) => node.getAttribute('data-tab')), CARD_TABS.map((item) => item.id))
  assert.equal(tab(view.host, 'description').getAttribute('aria-selected'), 'true')
  const meta = view.host.querySelector('.drawer-meta').textContent
  for (const text of ['Агент', 'coder-1m', 'Модель', 'SubQ Savant 1.4', 'Релиз', 'rel-17.12', 'Родитель', 'k4618', 'ui', 'store']) {
    assert.ok(meta.includes(text), 'нет меты: ' + text)
  }
  await view.unmount()
})

test('k6006: метка статуса - кнопка паузы/возобновления, мутация только после подтверждения', async () => {
  const transport = fakeTransport()
  const view = await mount({ cardId: 'k4687', transport })

  await view.click(view.host.querySelector('.status-toggle'))
  const paused = view.host.querySelector('.card-modal')
  assert.ok(paused, 'нет подтверждения паузы')
  assert.ok(paused.textContent.includes('Поставить k4687 на паузу?'))
  assert.deepEqual(transport.calls.filter(([tool]) => tool === 'change'), [], 'до подтверждения мутации нет')
  await view.click(button(paused, 'Поставить на паузу'))

  assert.deepEqual(transport.calls.find(([tool]) => tool === 'change'), ['change', { id: 'k4687', patch: { status: 'suspended', statusReason: 'manual' } }])
  assert.equal(view.host.querySelector('.status-i').getAttribute('data-status'), 'suspended')
  assert.equal(view.host.querySelector('.card-modal'), null)

  await view.click(view.host.querySelector('.status-toggle'))
  const resumed = view.host.querySelector('.card-modal')
  assert.ok(resumed.textContent.includes('Возобновить k4687?'))
  await view.click(button(resumed, 'Возобновить'))
  assert.deepEqual(transport.calls.filter(([tool]) => tool === 'change').at(-1), ['change', { id: 'k4687', patch: { status: 'running', statusReason: null } }])
  assert.equal(view.host.querySelector('.status-i').getAttribute('data-status'), 'running')
  await view.unmount()
})

test('табы переключаются: история показывает события карточки', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport() })
  await view.click(tab(view.host, 'history'))
  assert.equal(view.drawer.getAttribute('data-state'), 'history')
  assert.equal(tab(view.host, 'history').getAttribute('aria-selected'), 'true')
  assert.equal(tab(view.host, 'description').getAttribute('aria-selected'), 'false')
  assert.equal(view.host.querySelectorAll('.timeline-item').length, 2)
  assert.ok(view.host.textContent.includes('flow_transition'))
  assert.ok(view.host.textContent.includes('в работу'))
  await view.click(tab(view.host, 'comments'))
  assert.equal(view.drawer.getAttribute('data-state'), 'comments')
  await view.unmount()
})

test('описание: Save только при изменениях', async () => {
  const transport = fakeTransport()
  const view = await mount({ cardId: 'k4687', transport })
  const area = view.host.querySelector('.md-area')
  assert.equal(view.host.querySelector('.md-save').disabled, true)
  assert.equal(view.host.querySelector('.tab-dirty'), null)

  await view.type(area, 'новое описание')
  assert.equal(view.host.querySelector('.md-save').disabled, false)
  assert.ok(view.host.querySelector('.tab-dirty'))
  assert.ok(view.host.querySelector('.save-state').classList.contains('is-dirty'))

  await view.click(view.host.querySelector('.md-save'))
  const changes = transport.calls.filter(([tool]) => tool === 'change')
  assert.equal(changes.length, 1)
  assert.deepEqual(changes[0][1], { id: 'k4687', patch: { note: 'новое описание' } })
  assert.equal(view.host.querySelector('.md-save').disabled, true)
  assert.equal(view.host.querySelector('.tab-dirty'), null)
  await view.unmount()
})

test('описание без роута change: «не подключено», правки не теряются', async () => {
  const transport = fakeTransport()
  transport.call = async (tool) => { throw notConnected(tool) }
  const view = await mount({ cardId: 'k4687', transport })
  await view.type(view.host.querySelector('.md-area'), 'черновик')
  await view.click(view.host.querySelector('.md-save'))
  const notices = [...view.host.querySelectorAll('.notice')].map((node) => node.textContent).join('\n')
  assert.ok(notices.includes('не подключён'), 'нет честного «не подключено»: ' + notices)
  assert.equal(view.host.querySelector('.md-save').disabled, false)
  await view.unmount()
})

test('комментарий: ack обязательного прочтения', async () => {
  const transport = fakeTransport()
  const view = await mount({ cardId: 'k4687', transport })
  await view.click(tab(view.host, 'comments'))
  const first = view.host.querySelector('.comment')
  assert.ok(first.textContent.includes('обязательный к прочтению'))
  assert.ok(first.textContent.includes('прочитано 0'))
  assert.ok(first.querySelector('.comment-text .code'), 'код в комментарии не отрисован')
  await view.click(first.querySelector('.ack-btn'))
  assert.deepEqual(transport.calls.find(([tool]) => tool === 'ack'), ['ack', 'k4687', 'c1'])
  const updated = view.host.querySelector('.comment')
  assert.ok(updated.textContent.includes('прочитано 1'))
  assert.ok(updated.querySelector('.comment-acked').textContent.includes('Прочтение подтверждено'))
  assert.equal(updated.querySelector('.ack-btn'), null)
  await view.unmount()
})

test('комментарий: отправка текста через транспорт', async () => {
  const transport = fakeTransport()
  const view = await mount({ cardId: 'k4687', transport })
  const area = view.host.querySelector('.composer-area')
  const send = view.host.querySelector('.composer-row .btn')
  assert.equal(send.disabled, true)
  await view.type(area, 'Готово')
  assert.equal(send.disabled, false)
  await view.click(send)
  assert.deepEqual(transport.calls.find(([tool]) => tool === 'comment'), ['comment', 'k4687', 'Готово'])
  assert.equal(view.host.querySelector('.composer-area').value, '')
  assert.equal(view.host.querySelectorAll('.comment').length, 3)
  await view.unmount()
})

test('замеры: нет роута - честное «не подключено»', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport() })
  await view.click(tab(view.host, 'measures'))
  assert.equal(view.drawer.getAttribute('data-state'), 'measures')
  assert.ok(view.host.querySelector('.pane-measures').textContent.includes('не подключён'))
  await view.unmount()
})

const MEASURE_CLOSED = Object.freeze({
  id: 12,
  card: 'k4687',
  agent: 'coder-1m',
  model: 'SubQ Savant 1.4',
  startTs: '2026-12-18T09:00:00.000Z',
  finishTs: '2026-12-18T09:40:00.000Z',
  estimateMin: 45,
  complexity: 3,
  totalMin: 40,
  workMin: 30,
  stages: [
    { name: 'study', sec: 600 },
    { name: 'implement', sec: 1200 },
    { name: 'blocked', sec: 300 },
  ],
  open: false,
  status: 'closed',
})
const MEASURE_OPEN = Object.freeze({
  id: 13,
  card: 'k4687',
  agent: 'coder-2',
  model: 'pool/model',
  startTs: '2026-12-18T10:00:00.000Z',
  finishTs: null,
  estimateMin: null,
  complexity: null,
  totalMin: null,
  workMin: 10,
  stages: [{ name: 'study', sec: 600 }],
  open: true,
  status: 'open',
})

test('замеры: вкладка грузит список только при открытии и рендерит поля', async () => {
  const transport = fakeTransport(fixtureCard(), { measures: { list: [MEASURE_OPEN, MEASURE_CLOSED] } })
  const view = await mount({ cardId: 'k4687', transport })
  assert.equal(transport.calls.some(([tool]) => tool === 'measures'), false, 'до открытия вкладки транспорт не дёргается')

  await view.click(tab(view.host, 'measures'))
  assert.equal(view.drawer.getAttribute('data-state'), 'measures')
  const pane = view.host.querySelector('.pane-measures')
  assert.equal(pane.textContent.includes('не подключён'), false, 'вкладка не должна показывать «не подключено»')
  assert.equal(pane.querySelector('.measure-count').textContent, '2')
  const items = [...pane.querySelectorAll('.measure-item')]
  assert.equal(items.length, 2)
  assert.ok(items[0].textContent.includes('coder-2'))
  assert.ok(items[0].textContent.includes('pool/model'))
  assert.ok(items[0].textContent.includes('открыт'))
  assert.equal(items[0].querySelector('.measure-status').classList.contains('measure-status--open'), true)
  assert.ok(items[0].textContent.includes('работа: 10 мин'))
  assert.equal(items[0].querySelector('.measure-stage-name').textContent, 'study')
  assert.equal(items[0].querySelector('.measure-stage-time').textContent, '10 мин')

  assert.ok(items[1].textContent.includes('coder-1m'))
  assert.ok(items[1].textContent.includes('SubQ Savant 1.4'))
  assert.ok(items[1].textContent.includes('закрыт'))
  assert.equal(items[1].querySelector('.measure-status').classList.contains('measure-status--closed'), true)
  assert.ok(items[1].textContent.includes('сложность: C3'))
  assert.ok(items[1].textContent.includes('оценка: 45 мин'))
  assert.ok(items[1].textContent.includes('всего: 40 мин'))
  assert.ok(items[1].textContent.includes('работа: 30 мин'))
  assert.ok(items[1].textContent.includes('старт:'))
  assert.ok(items[1].textContent.includes('финиш:'))
  assert.deepEqual(
    [...items[1].querySelectorAll('.measure-stage')].map((node) => node.textContent),
    ['study10 мин', 'implement20 мин', 'blocked5 мин'],
  )
  assert.deepEqual(transport.calls.filter(([tool]) => tool === 'measures'), [['measures', { id: 'k4687' }]])

  await view.click(tab(view.host, 'history'))
  await view.click(tab(view.host, 'measures'))
  assert.equal(transport.calls.filter(([tool]) => tool === 'measures').length, 1, 'повторное открытие не дёргает транспорт')
  await view.unmount()
})

test('замеры: пустое состояние «замеров нет»', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport(fixtureCard(), { measures: { list: [] } }) })
  await view.click(tab(view.host, 'measures'))
  assert.equal(view.host.querySelector('.pane-measures .empty-note').textContent, 'Замеров по карточке ещё нет.')
  assert.equal(view.host.querySelector('.measure-item'), null)
  await view.unmount()
})

test('замеры: ошибка транспорта - заметка и повтор', async () => {
  const measures = { error: new Error('store недоступен'), list: [] }
  const view = await mount({ cardId: 'k4687', transport: fakeTransport(fixtureCard(), { measures }) })
  await view.click(tab(view.host, 'measures'))
  const alert = view.host.querySelector('.pane-measures .notice[role="alert"]')
  assert.ok(alert, 'нет заметки об ошибке')
  assert.ok(alert.textContent.includes('store недоступен'))

  measures.error = null
  measures.list = [MEASURE_CLOSED]
  await view.click(alert.querySelector('button'))
  assert.equal(view.host.querySelectorAll('.pane-measures .measure-item').length, 1)
  await view.unmount()
})

const BRIEF = Object.freeze({
  version: 3,
  text: '## Задание\nСделай вкладку брифа',
  hash: 'abc123def4567890',
  agent: 'lead',
  createdAt: CREATED,
})
const BRIEF_OLD = Object.freeze({ ...BRIEF, version: 2, text: 'старая версия брифа' })

test('бриф: вкладка грузит текущую версию и список только при открытии', async () => {
  const brief = { current: BRIEF, versions: [BRIEF_OLD, BRIEF] }
  const transport = fakeTransport(fixtureCard(), { brief })
  const view = await mount({ cardId: 'k4687', transport })

  assert.equal(transport.calls.some(([tool]) => tool === 'brief' || tool === 'briefs'), false, 'до открытия вкладки транспорт не дёргается')
  await view.click(tab(view.host, 'brief'))
  assert.equal(view.drawer.getAttribute('data-state'), 'brief')
  assert.equal(tab(view.host, 'brief').getAttribute('aria-selected'), 'true')
  assert.equal(view.host.querySelector('.brief-text').textContent, BRIEF.text)
  assert.deepEqual(
    [...view.host.querySelectorAll('.brief-version option')].map((node) => node.textContent),
    ['v3 · текущая', 'v2'],
    'версии идут от новой к старой, текущая помечена',
  )
  assert.equal(view.host.querySelector('.brief-hash').textContent, 'abc123def456')
  assert.equal(view.host.querySelector('.brief-current').textContent, 'текущая')
  assert.deepEqual(transport.calls.filter(([tool]) => tool === 'brief' || tool === 'briefs'), [
    ['brief', { id: 'k4687' }],
    ['briefs', { id: 'k4687' }],
  ])

  await view.choose(view.host.querySelector('.brief-version'), '2')
  assert.equal(view.host.querySelector('.brief-text').textContent, BRIEF_OLD.text)
  assert.equal(view.host.querySelector('.brief-current'), null)

  await view.click(tab(view.host, 'history'))
  await view.click(tab(view.host, 'brief'))
  assert.equal(transport.calls.filter(([tool]) => tool === 'brief' || tool === 'briefs').length, 2, 'повторное открытие не дёргает транспорт')
  await view.unmount()
})

test('бриф: пустое состояние «брифа нет»', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport(fixtureCard(), { brief: { current: null, versions: [] } }) })
  await view.click(tab(view.host, 'brief'))
  assert.equal(view.host.querySelector('.pane-brief .empty-note').textContent, 'Брифа нет.')
  assert.equal(view.host.querySelector('.brief-text'), null)
  await view.unmount()
})

test('бриф: ошибка транспорта - заметка и повтор', async () => {
  const brief = { error: new Error('store недоступен') }
  const view = await mount({ cardId: 'k4687', transport: fakeTransport(fixtureCard(), { brief }) })
  await view.click(tab(view.host, 'brief'))
  const alert = view.host.querySelector('.pane-brief .notice[role="alert"]')
  assert.ok(alert, 'нет заметки об ошибке')
  assert.ok(alert.textContent.includes('store недоступен'))

  brief.error = null
  brief.current = BRIEF
  brief.versions = [BRIEF]
  await view.click(alert.querySelector('button'))
  assert.equal(view.host.querySelector('.brief-text').textContent, BRIEF.text)
  await view.unmount()
})

test('бриф: нет роута - честное «не подключено»', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport() })
  await view.click(tab(view.host, 'brief'))
  assert.ok(view.host.querySelector('.pane-brief .notice').textContent.includes('не подключён'))
  await view.unmount()
})

test('бриф: копирование текста текущей версии', async () => {
  const copied = []
  Object.defineProperty(window.navigator, 'clipboard', {
    value: { writeText: async (text) => { copied.push(text) } },
    configurable: true,
  })
  const view = await mount({ cardId: 'k4687', transport: fakeTransport(fixtureCard(), { brief: { current: BRIEF, versions: [BRIEF] } }) })
  await view.click(tab(view.host, 'brief'))
  await view.click(view.host.querySelector('.brief-copy'))
  assert.deepEqual(copied, [BRIEF.text])
  assert.ok(view.host.querySelector('.brief-notice').textContent.includes('Скопировано'))
  await view.unmount()
})

test('низ: Принять отправляет flow_event accept', async () => {
  const transport = fakeTransport()
  const view = await mount({ cardId: 'k4687', transport })
  await view.click(button(view.host, 'Принять'))
  assert.deepEqual(transport.calls.find(([tool]) => tool === 'flowEvent'), ['flowEvent', { card: 'k4687', event: 'accept', decision: true }])
  await view.unmount()
})

test('вложения: файлы из card, удаление через detach', async () => {
  const transport = fakeTransport(fixtureCard({ attachments: [ATTACHMENT] }))
  const view = await mount({ cardId: 'k4687', transport })
  await view.click(tab(view.host, 'attachments'))
  assert.equal(view.drawer.getAttribute('data-state'), 'attachments')
  assert.equal(view.host.querySelectorAll('.thumb').length, 1)
  assert.equal(view.host.querySelector('.attach-count').textContent, '1 из 10 файлов')
  assert.equal(view.host.querySelector('.thumb img').getAttribute('src'), ATTACHMENT.url)
  await view.click(view.host.querySelector('.thumb-remove'))
  assert.ok(view.host.querySelector('.card-modal'))
  await view.click(button(view.host.querySelector('.card-modal'), 'Удалить'))
  assert.deepEqual(transport.calls.find(([tool]) => tool === 'detach'), ['detach', 'k4687', 'a1'])
  assert.equal(view.host.querySelectorAll('.thumb').length, 0)
  assert.equal(view.drawer.getAttribute('data-state'), 'attachments-empty')
  await view.unmount()
})

test('закрытие с несохранёнными правками спрашивает подтверждение', async () => {
  let closed = 0
  const view = await mount({ cardId: 'k4687', transport: fakeTransport(), onClose: () => { closed += 1 } })
  await view.type(view.host.querySelector('.md-area'), 'черновик')
  await view.click(view.host.querySelector('.drawer-close'))
  assert.equal(closed, 0)
  assert.ok(view.host.querySelector('.card-modal'))
  await view.click(button(view.host.querySelector('.card-modal'), 'Закрыть без сохранения'))
  assert.equal(closed, 1)
  await view.unmount()
})
const EPIC_BOARD = {
  columns: [
    { id: 'todo', title: 'Todo', position: 1 },
    { id: 'done', title: 'Done', position: 2 },
  ],
  cards: [
    { id: 'k4702', title: 'Второй ребёнок', parent: 'k4687', orderNo: 2, columnId: 'todo', column: 'Todo', status: 'waiting' },
    { id: 'k4701', title: 'Первый ребёнок', parent: 'k4687', orderNo: 1, columnId: 'done', column: 'Done', status: 'done' },
  ],
}

test('стек эпика: дети по orderNo из /board, прогресс и переход к ребёнку', async () => {
  const transport = fakeTransport(fixtureCard({ children: [{ id: 'k4701' }, { id: 'k4702' }] }), { board: EPIC_BOARD })
  const opened = []
  const view = await mount({ cardId: 'k4687', transport, onOpenCard: (id) => opened.push(id) })

  const section = view.host.querySelector('.orch-epic')
  assert.ok(section, 'нет секции «Стек эпика»')
  assert.ok(section.textContent.includes('Стек эпика'))
  assert.deepEqual(
    [...section.querySelectorAll('.d1-epic-child .tc-id')].map((node) => node.textContent),
    ['k4701', 'k4702'],
    'дети идут по orderNo, а не в порядке ответа доски',
  )
  assert.equal(section.querySelector('.epic-progress-text').textContent, 'готово 1 из 2')
  assert.equal(section.querySelector('.epic-progress-percent').textContent, '50%')

  await view.click(section.querySelectorAll('.d1-epic-child-card')[1])
  assert.deepEqual(opened, ['k4702'])
  await view.unmount()
})

test('стек эпика: сбой /board - честная заметка, drawer остаётся', async () => {
  const transport = fakeTransport(fixtureCard({ children: [{ id: 'k4701' }] }), {
    board: Object.assign(new Error('store недоступен'), { code: 'HTTP_500' }),
  })
  const view = await mount({ cardId: 'k4687', transport })
  const alert = view.host.querySelector('.orch-epic .notice[role="alert"]')
  assert.ok(alert)
  assert.ok(alert.textContent.includes('store недоступен'))
  await view.unmount()
})

test('стек эпика: без детей секции нет и /board не дёргается', async () => {
  const transport = fakeTransport()
  const view = await mount({ cardId: 'k4687', transport })
  assert.equal(view.host.querySelector('.orch-epic'), null)
  assert.equal(transport.calls.some(([tool]) => tool === 'board'), false)
  await view.unmount()
})

test('активная вкладка drawer запоминается между перемонтированиями; битый JSON - дефолт', async () => {
  const previous = globalThis.localStorage
  globalThis.localStorage = window.localStorage
  window.localStorage.clear()
  try {
    const first = await mount({ cardId: 'k4687', transport: fakeTransport() })
    await first.click(tab(first.host, 'history'))
    assert.equal(tab(first.host, 'history').getAttribute('aria-selected'), 'true')
    await first.unmount()

    const second = await mount({ cardId: 'k4687', transport: fakeTransport() })
    assert.equal(tab(second.host, 'history').getAttribute('aria-selected'), 'true')
    assert.equal(second.host.querySelector('.drawer').getAttribute('data-state'), 'history')
    await second.unmount()

    window.localStorage.setItem('panel.ui', '{битый')
    const third = await mount({ cardId: 'k4687', transport: fakeTransport() })
    assert.equal(tab(third.host, 'description').getAttribute('aria-selected'), 'true')
    await third.unmount()
  } finally {
    window.localStorage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

/** Тела правил CSS по точному селектору: вложенность @scope/@media разбирается построчно. */
function cssRuleBodies(css, selector) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((match) => match[1].split(',').map((part) => part.trim()).includes(selector))
    .map((match) => match[2])
}

test('k6035: фокус-ловушка - Tab и Shift+Tab ходят по кругу внутри drawer', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport() })
  const nodes = focusableWithin(view.drawer)
  assert.ok(nodes.length > 5, 'в drawer мало фокусируемых элементов: ' + nodes.length)
  const first = nodes[0]
  const last = nodes[nodes.length - 1]

  last.focus()
  await view.key(last, 'Tab')
  assert.ok(window.document.activeElement === first, 'Tab с последнего элемента - на первый')

  first.focus()
  await view.key(first, 'Tab', { shiftKey: true })
  assert.ok(window.document.activeElement === last, 'Shift+Tab с первого - на последний')

  view.drawer.focus()
  await view.key(view.drawer, 'Tab', { shiftKey: true })
  assert.ok(window.document.activeElement === last, 'Shift+Tab с самого окна - на последний')
  await view.unmount()
})

test('k6035: фокус-ловушка подтверждения держит фокус в верхнем слое', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport() })
  await view.type(view.host.querySelector('.md-area'), 'черновик')
  await view.click(view.host.querySelector('.drawer-close'))
  const modal = view.host.querySelector('.card-modal')
  assert.ok(modal, 'нет подтверждения закрытия')
  const nodes = focusableWithin(modal)
  assert.ok(nodes.length >= 2, 'в подтверждении мало кнопок: ' + nodes.length)

  nodes[nodes.length - 1].focus()
  await view.key(nodes[nodes.length - 1], 'Tab')
  assert.ok(window.document.activeElement === nodes[0], 'Tab в подтверждении не уходит в drawer')
  await view.unmount()
})

test('k6035: Esc закрывает чистый drawer, а при правках - только подтверждение', async () => {
  let closed = 0
  const clean = await mount({ cardId: 'k4687', transport: fakeTransport(), onClose: () => { closed += 1 } })
  await clean.key(window.document, 'Escape')
  assert.equal(closed, 1, 'чистый drawer закрывается Esc')
  await clean.unmount()

  closed = 0
  const dirty = await mount({ cardId: 'k4687', transport: fakeTransport(), onClose: () => { closed += 1 } })
  await dirty.type(dirty.host.querySelector('.md-area'), 'черновик')
  await dirty.key(window.document, 'Escape')
  assert.equal(closed, 0, 'с правками Esc не закрывает drawer')
  assert.ok(dirty.host.querySelector('.card-modal'), 'первый Esc открывает подтверждение')

  await dirty.key(window.document, 'Escape')
  assert.equal(closed, 0, 'Esc закрывает только подтверждение')
  assert.equal(dirty.host.querySelector('.card-modal'), null)

  await dirty.key(window.document, 'Escape')
  assert.ok(dirty.host.querySelector('.card-modal'), 'правки не потеряны: подтверждение снова')
  await dirty.click(button(dirty.host.querySelector('.card-modal'), 'Закрыть без сохранения'))
  assert.equal(closed, 1)
  await dirty.unmount()
})

test('k6035: CSS - drawer по центру, поля тянутся, анимация уважает prefers-reduced-motion', async () => {
  const view = await mount({ cardId: 'k4687', transport: fakeTransport() })
  const css = [...view.host.querySelectorAll('style')].map((node) => node.textContent).join('\n')

  const drawer = cssRuleBodies(css, '.drawer').join(';')
  assert.match(drawer, /position:\s*fixed/)
  assert.match(drawer, /inset:\s*0/)
  assert.match(drawer, /margin:\s*auto/)
  assert.match(drawer, /width:\s*min\(/)
  assert.match(drawer, /height:\s*min\(/)
  assert.match(drawer, /border-radius:\s*var\(--r-drawer\)\s*;/)
  assert.match(drawer, /animation:\s*card-drawer-open/)
  assert.doesNotMatch(drawer, /(?:^|;)\s*(?:top|right|bottom|left):/)

  const area = cssRuleBodies(css, '.md-area').join(';')
  assert.match(area, /height:\s*clamp\(/)
  assert.match(area, /resize:\s*vertical/)

  assert.match(css, /@keyframes card-drawer-open/)
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reduced, /\.drawer\s*,\s*\.backdrop\s*\{[^}]*animation:\s*none/)
  assert.match(reduced, /[^}]*transition:\s*none/)
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.drawer\s*\{[^}]*width:\s*calc\(100vw - 16px\)/)
  await view.unmount()
})

