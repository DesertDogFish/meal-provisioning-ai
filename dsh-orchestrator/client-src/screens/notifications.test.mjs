/**
 * S8 · notifications.jsx: центр уведомлений из реального транспорта, колокол с бейджем,
 * тост-стек с дедупом и автоскрытием, чат-строка, предпочтения (матрица, звук) и
 * состояния S10. node:test + happy-dom + react-dom/client; JSX модулей грузится
 * esbuild-хуком, как у соседних экранов.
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
globalThis.localStorage = window.localStorage
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { createTransport } = await import('../transport.js')
const {
  Component,
  NotificationsPage,
  NotificationBell,
  ToastStack,
  ToastLayer,
  ChatLine,
  path,
  label,
  default: screen,
  NOTIFICATION_ROUTES,
  NOTIF_EVENTS,
  DEFAULT_MATRIX,
  DEFAULT_PREFS,
  NOTIF_STORAGE_KEY,
  parseNotification,
  parseNotifications,
  timeAgo,
  dedupeToasts,
  readPrefs,
  writePrefs,
  shouldPlaySound,
  playNotificationSound,
  deliverNotification,
  useAudioUnlock,
} = await import('./notifications.jsx')

/** Уведомления в форме UI-DATA-MODEL §2.9 (kind/severity и time/createdAt - оба варианта). */
const NOTIFICATIONS = [
  { id: 'n1', kind: 'danger', text: 'CI на ПР красный — k4687', time: '2 мин назад', read: false, cardId: 'k4687' },
  { id: 'n2', severity: 'action', text: 'Нужно решение: k4618', time: '9 мин назад', read: false },
  { id: 'n3', kind: 'success', title: 'k4694 завершена', time: '43 мин назад', read: true, cardId: 'k4694' },
]

/**
 * Фейковый транспорт с роутами уведомлений и карточкой для drawer.
 * fail - изменяемые отказы по роутам; calls - что экран реально вызвал.
 */
function fakeTransport(options = {}) {
  const list = structuredClone(options.notifications ?? NOTIFICATIONS)
  const calls = { list: 0, read: [], readAll: 0, card: [] }
  const fail = { list: null, read: null, readAll: null }
  const transport = {
    async call(tool, args = {}) {
      if (tool === NOTIFICATION_ROUTES.list) {
        calls.list += 1
        if (fail.list) throw fail.list
        return { ok: true, notifications: structuredClone(list) }
      }
      if (tool === NOTIFICATION_ROUTES.read) {
        calls.read.push(args.id)
        if (fail.read) throw fail.read
        const item = list.find((notification) => notification.id === args.id)
        if (item) item.read = true
        return { ok: true }
      }
      if (tool === NOTIFICATION_ROUTES.readAll) {
        calls.readAll += 1
        if (fail.readAll) throw fail.readAll
        list.forEach((notification) => { notification.read = true })
        return { ok: true }
      }
      throw Object.assign(new Error('Инструмент «' + tool + '» не подключён к панели'), { code: 'NOT_CONNECTED' })
    },
    async card(id) {
      calls.card.push(id)
      return { id, title: 'Карточка ' + id, note: '', comments: [], attachments: [], events: [], flow: null }
    },
  }
  return { transport, calls, fail, list }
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

/** Пауза внутри act: даёт сработать таймеру автоскрытия тоста. */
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

const texts = (hostElement, selector) => [...hostElement.querySelectorAll(selector)].map((node) => node.textContent)

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
  window.localStorage.clear()
})

test('экран: дескриптор маршрута /notifications', () => {
  assert.equal(path, '/notifications')
  assert.equal(label, 'Уведомления')
  assert.equal(typeof Component, 'function')
  assert.equal(screen.path, '/notifications')
  assert.equal(screen.label, 'Уведомления')
  assert.equal(screen.Component, Component)
})

test('модель: время из createdAt и нормализация уведомления', () => {
  const now = Date.parse('2026-12-19T12:00:00Z')
  assert.equal(timeAgo('2026-12-19T11:58:00Z', now), '2 мин назад')
  assert.equal(timeAgo('2026-12-19T10:00:00Z', now), '2 ч назад')
  assert.equal(timeAgo('2026-12-17T12:00:00Z', now), '2 дн назад')
  assert.equal(timeAgo('не дата', now), '')

  assert.deepEqual(
    parseNotification({ id: 7, title: 'Заголовок', severity: 'danger', createdAt: '2026-12-19T11:58:00Z' }, now),
    { id: '7', kind: 'danger', text: 'Заголовок', time: '2 мин назад', read: false, cardId: null },
  )
  assert.equal(parseNotification({ id: 'n', text: 'x', kind: 'warning', read: true, cardId: 'k1' }).kind, 'warning')
  assert.equal(parseNotification({ id: 'n', text: 'x', severity: 'info' }).kind, 'accent')
  assert.throws(() => parseNotification({ text: 'без id' }), /id/)
  assert.throws(() => parseNotification({ id: 'n' }), /текста/)
  assert.throws(() => parseNotifications({}), /notifications/)
})

test('реальный транспорт: роуты подключены, сбой сети - offline, а не «не подключено»', async () => {
  const transport = createTransport({ fetchImpl: async () => { throw new Error('нет сети') } })
  const hostElement = await mount(React.createElement(NotificationsPage, { transport }))

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.equal(hostElement.textContent.includes('Уведомления не подключены'), false)
  assert.equal(hostElement.querySelectorAll('.notif-item').length, 0)
})

test('центр: список из роута, непрочитанные точкой, клик открывает drawer и отмечает', async () => {
  const fake = fakeTransport()
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  assert.equal(fake.calls.list, 1)
  assert.equal(hostElement.querySelectorAll('.notif-item').length, 3)
  assert.equal(hostElement.querySelectorAll('.notif-dot').length, 2)
  assert.deepEqual(texts(hostElement, '.notif-text'), NOTIFICATIONS.map((item) => item.text ?? item.title))
  assert.deepEqual(texts(hostElement, '.chat-line span'), NOTIFICATIONS.map((item) => item.text ?? item.title))
  assert.ok(hostElement.querySelector('.notif-icon.is-danger .i-alert'))

  await click(hostElement.querySelector('.notif-item'))
  assert.deepEqual(fake.calls.read, ['n1'])
  assert.deepEqual(fake.calls.card, ['k4687'])
  assert.equal(hostElement.querySelectorAll('.notif-dot').length, 1)
  assert.ok(hostElement.querySelector('.orch-card-drawer'))
  assert.equal(hostElement.querySelector('.drawer-title').textContent, 'Карточка k4687')

  await click(hostElement.querySelector('.drawer-close'))
  assert.equal(hostElement.querySelector('.orch-card-drawer'), null)
})

test('центр: «Прочитать все» отмечает всё одним роутом', async () => {
  const fake = fakeTransport()
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  await click(hostElement.querySelector('.notif-readall'))
  assert.equal(fake.calls.readAll, 1)
  assert.equal(hostElement.querySelectorAll('.notif-dot').length, 0)
  assert.equal(hostElement.querySelector('.notif-readall').disabled, true)
})

test('центр: отказ отметки не теряется - точка остаётся, причина на экране', async () => {
  const fake = fakeTransport()
  fake.fail.read = Object.assign(new Error('нет роута отметки'), { code: 'NOT_CONNECTED' })
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  await click(hostElement.querySelector('.notif-item'))
  assert.equal(hostElement.querySelectorAll('.notif-dot').length, 2)
  assert.ok(hostElement.querySelector('.notif-hint.is-error').textContent.includes('Уведомления не подключены'))
  assert.ok(hostElement.querySelector('.orch-card-drawer'))
})

test('колокол: бейдж непрочитанных, панель, клик и «Прочитать все»', async () => {
  const fake = fakeTransport()
  const hostElement = await mount(React.createElement(NotificationBell, { transport: fake.transport }))

  const bell = hostElement.querySelector('.app-bell')
  assert.equal(bell.getAttribute('aria-label'), 'Уведомления, 2 непрочитанных')
  assert.equal(bell.querySelector('.app-bell-count').textContent, '2')
  assert.equal(hostElement.querySelector('.notif-center'), null)

  await click(bell)
  assert.equal(bell.getAttribute('aria-expanded'), 'true')
  assert.equal(hostElement.querySelectorAll('.notif-item').length, 3)

  await click(hostElement.querySelector('.notif-item'))
  assert.equal(hostElement.querySelector('.notif-center'), null)
  assert.deepEqual(fake.calls.read, ['n1'])
  assert.ok(hostElement.querySelector('.orch-card-drawer'))

  await click(hostElement.querySelector('.drawer-close'))
  await click(bell)
  assert.equal(bell.querySelector('.app-bell-count').textContent, '1')

  await click(hostElement.querySelector('.notif-readall'))
  assert.equal(fake.calls.readAll, 1)
  assert.equal(bell.querySelector('.app-bell-count'), null)
})

test('колокол: открытие перечитывает список, onOpenCard отдаёт карточку каркасу, ссылка ведёт на экран', async () => {
  const fake = fakeTransport()
  const opened = []
  let all = 0
  const hostElement = await mount(React.createElement(NotificationBell, {
    transport: fake.transport,
    onOpenCard: (id) => opened.push(id),
    onOpenAll: () => { all += 1 },
  }))

  assert.equal(fake.calls.list, 1)
  const bell = hostElement.querySelector('.app-bell')
  await click(bell)
  assert.equal(fake.calls.list, 2, 'открытие колокола перечитывает непрочитанные')

  await click(hostElement.querySelector('.notif-item'))
  assert.deepEqual(opened, ['k4687'])
  assert.equal(hostElement.querySelector('.orch-card-drawer'), null, 'drawer рисует каркас, а не колокол')

  await click(bell)
  const allLink = hostElement.querySelector('.notif-all')
  assert.equal(allLink.getAttribute('href'), '#/notifications')
  await click(allLink)
  assert.equal(all, 1)
})

test('центр: фильтр непрочитанных скрывает прочитанные и пустеет после отметки', async () => {
  const fake = fakeTransport()
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))
  const filterButton = (label) => [...hostElement.querySelectorAll('.notif-filter-btn')]
    .find((button) => button.textContent.startsWith(label))

  assert.equal(hostElement.querySelectorAll('.notif-item').length, 3)
  await click(filterButton('Непрочитанные'))
  assert.equal(hostElement.querySelectorAll('.notif-item').length, 2)
  assert.ok(hostElement.querySelector('.notif-filter-btn.is-active').textContent.startsWith('Непрочитанные'))

  await click(hostElement.querySelector('.notif-readall'))
  assert.equal(hostElement.querySelectorAll('.notif-item').length, 0)
  assert.ok([...hostElement.querySelectorAll('.notif-hint')].some((node) => node.textContent.includes('Непрочитанных нет')))

  await click(filterButton('Все'))
  assert.equal(hostElement.querySelectorAll('.notif-item').length, 3)
})

test('тосты: стек, до 2 действий, ×, автоскрытие', async () => {
  const toasts = [
    {
      id: 1,
      kind: 'danger',
      title: 'CI на ПР красный',
      text: 'k4687 - открой карточку',
      at: 1000,
      actions: [{ label: 'Открыть', cardId: 'k4687' }, { label: 'Скрыть' }, { label: 'Третье' }],
    },
    { id: 2, kind: 'success', title: 'Карточка завершена', at: 1000 },
  ]
  let opened = null
  const dismissed = []
  const hostElement = await mount(React.createElement(ToastStack, {
    toasts,
    hideMs: 20,
    onDismiss: (id) => dismissed.push(id),
    onOpenCard: (id) => { opened = id },
  }))

  const items = hostElement.querySelectorAll('.toast')
  assert.equal(items.length, 2)
  assert.ok(items[0].classList.contains('toast--danger'))
  assert.equal(items[0].querySelector('.toast-title').textContent, 'CI на ПР красный')
  assert.equal(items[0].querySelector('.toast-text').textContent, 'k4687 - открой карточку')
  assert.equal(items[0].querySelectorAll('.toast-actions .btn').length, 2)

  await click(items[0].querySelector('.toast-actions .btn-accent'))
  assert.equal(opened, 'k4687')

  await wait(40)
  assert.deepEqual(dismissed.sort(), [1, 2])
})

test('слой тостов: плавающий контейнер для каркаса', async () => {
  const hostElement = await mount(React.createElement(ToastLayer, {
    toasts: [{ id: 9, kind: 'accent', title: 'Слой', at: 1 }],
    onDismiss: () => {},
    hideMs: 1000,
  }))
  assert.ok(hostElement.querySelector('.toast-layer .toast-stack .toast'))
})

test('тосты: повтор в окне дедупа схлопывается со счётчиком, после окна - новый', () => {
  const now = 10_000
  const groups = dedupeToasts([
    { id: 1, kind: 'danger', title: 'CI', text: 'k1', at: 0 },
    { id: 2, kind: 'danger', title: 'CI', text: 'k1', at: 1 },
  ], now)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].count, 2)
  assert.deepEqual(groups[0].ids, [1, 2])
  assert.equal(groups[0].toast.id, 2)

  const later = dedupeToasts([
    { id: 1, kind: 'danger', title: 'CI', text: 'k1', at: 0 },
    { id: 2, kind: 'danger', title: 'CI', text: 'k1', at: 11 * 60_000 },
  ], 11 * 60_000)
  assert.equal(later.length, 2)
})

test('предпочтения: матрица, звук и громкость переживают запись/чтение; битый JSON не роняет', () => {
  const memory = new Map()
  const storage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => { memory.set(key, value) },
  }
  const prefs = {
    ...DEFAULT_PREFS,
    sound: 'uwu',
    volume: 0.3,
    matrix: { ...DEFAULT_MATRIX, ci_red: { chat: false, toast: true, sound: false } },
  }
  writePrefs(prefs, storage)
  assert.deepEqual(readPrefs(storage), prefs)

  memory.set(NOTIF_STORAGE_KEY, '{oops')
  assert.deepEqual(readPrefs(storage).matrix, DEFAULT_MATRIX)
  assert.equal(readPrefs(storage).sound, 'click')
})

test('звук: канал решает, можно ли играть; без WebAudio - тихий отказ', () => {
  const channels = { chat: true, toast: true, sound: true }
  assert.equal(shouldPlaySound(false, channels, 'click'), false)
  assert.equal(shouldPlaySound(true, { ...channels, sound: false }, 'click'), false)
  assert.equal(shouldPlaySound(true, channels, 'none'), false)
  assert.equal(shouldPlaySound(true, channels, 'click'), true)
  assert.equal(playNotificationSound('none', 0.5), false)
  assert.equal(playNotificationSound('click', 0.5), false)
})

test('звук: первый жест разблокирует', async () => {
  function Probe() {
    const { unlocked, unlock } = useAudioUnlock()
    return React.createElement('button', { type: 'button', onClick: unlock }, unlocked ? 'разрешён' : 'ждёт жеста')
  }
  const hostElement = await mount(React.createElement(Probe))
  assert.equal(hostElement.textContent, 'ждёт жеста')

  await act(async () => { document.dispatchEvent(new window.Event('pointerdown', { bubbles: true })) })
  assert.equal(hostElement.textContent, 'разрешён')
})

test('доставка: матрица решает каналы события', () => {
  const calls = { notify: [], toast: [], play: [] }
  const prefs = {
    ...DEFAULT_PREFS,
    matrix: { ...DEFAULT_MATRIX, ci_red: { chat: true, toast: true, sound: true }, card_done: { chat: false, toast: false, sound: false } },
  }
  const deps = {
    notify: (item) => calls.notify.push(item),
    toast: (...args) => calls.toast.push(args),
    play: () => { calls.play.push(1); return true },
    unlocked: true,
  }
  assert.deepEqual(deliverNotification('ci_red', prefs, deps), { chat: true, toast: true, sound: true })
  assert.equal(calls.notify.length, 1)
  assert.equal(calls.toast.length, 1)
  assert.equal(calls.play.length, 1)

  assert.deepEqual(deliverNotification('card_done', prefs, deps), { chat: false, toast: false, sound: false })
  assert.equal(calls.notify.length, 1)
  assert.throws(() => deliverNotification('нет-такого', prefs, deps), /неизвестное событие/)
})

test('страница предпочтений: чекбокс матрицы и звук пишутся в localStorage', async () => {
  const fake = fakeTransport()
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  const ci = NOTIF_EVENTS.find((event) => event.id === 'ci_red')
  const checkbox = hostElement.querySelector('input[aria-label="' + ci.label + ': чат"]')
  assert.equal(checkbox.checked, true)
  await click(checkbox)
  assert.equal(JSON.parse(window.localStorage.getItem(NOTIF_STORAGE_KEY)).matrix.ci_red.chat, false)

  await setValue(hostElement.querySelector('#sound-id'), 'uwu')
  assert.equal(JSON.parse(window.localStorage.getItem(NOTIF_STORAGE_KEY)).sound, 'uwu')
})

test('страница: «Показать» доставляет событие в тост и чат по матрице', async () => {
  const fake = fakeTransport()
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  const row = [...hostElement.querySelectorAll('.notif-matrix tbody tr')]
    .find((tr) => tr.textContent.includes('CI красный'))
  const show = [...row.querySelectorAll('button')].find((button) => button.textContent === 'Показать')
  await click(show)

  assert.equal(hostElement.querySelectorAll('.toast').length, 1)
  assert.ok(hostElement.querySelector('.toast').textContent.includes('CI на ПР красный'))
  assert.ok([...hostElement.querySelectorAll('.chat-line')].some((line) => line.textContent.includes('CI на ПР красный')))
  assert.ok(hostElement.textContent.includes('последняя доставка: чат да · тост да · звук нет'))
})

test('пусто: роут вернул пустой список - пустое состояние S10', async () => {
  const fake = fakeTransport({ notifications: [] })
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  assert.ok(hostElement.querySelector('.state-body.is-center'))
  assert.equal(hostElement.querySelector('.state-title').textContent, 'Уведомлений нет')
})

test('ошибка: сбой списка - ошибка с причиной и повтором', async () => {
  const fake = fakeTransport()
  fake.fail.list = Object.assign(new Error('store недоступен'), { code: 'HTTP_500' })
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  assert.equal(hostElement.querySelector('.state-title').textContent, 'Не удалось загрузить уведомления')
  assert.ok(hostElement.textContent.includes('store недоступен'))

  fake.fail.list = null
  const retry = [...hostElement.querySelectorAll('button')].find((button) => button.textContent.includes('Повторить'))
  await click(retry)
  assert.equal(hostElement.querySelectorAll('.notif-item').length, 3)
})

test('offline: сбой сети показывает полосу «нет связи»', async () => {
  const fake = fakeTransport()
  fake.fail.list = Object.assign(new Error('нет сети'), { code: 'OFFLINE' })
  const hostElement = await mount(React.createElement(NotificationsPage, { transport: fake.transport }))

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
})

test('чат-строка: тон и иконка', async () => {
  const hostElement = await mount(React.createElement(ChatLine, { kind: 'success', text: 'k4694 завершена · 43 мин' }))

  const line = hostElement.querySelector('.chat-line')
  assert.ok(line.classList.contains('is-success'))
  assert.ok(line.querySelector('.i-check'))
  assert.equal(line.textContent, 'k4694 завершена · 43 мин')
})
