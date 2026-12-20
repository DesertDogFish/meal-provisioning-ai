/**
 * k6012 · колокол шапки S1: реальные непрочитанные из роута уведомлений и отметка
 * всех; рядом экран /notifications живёт на тех же роутах. node:test + happy-dom +
 * react-dom/client; JSX модулей грузится esbuild-хуком, как в shell-warmup.test.mjs.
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

const window = new Window()
globalThis.window = window
globalThis.document = window.document
globalThis.localStorage = window.localStorage
Object.defineProperty(globalThis, 'location', { value: window.location, configurable: true })
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { AppShell } = await import('./shell.jsx')

/** Уведомления в контракте роута: одно непрочитанное и одно прочитанное. */
const NOTIFICATIONS = [
  { id: 'n1', kind: 'decision_needed', severity: 'warning', text: 'Нужно решение: k6012', createdAt: '2026-12-20T12:00:00Z', read: false, cardId: 'k6012' },
  { id: 'n2', kind: 'ci_red', severity: 'danger', text: 'CI на ПР красный', createdAt: '2026-12-20T11:00:00Z', read: true, cardId: null },
]

/** Транспорт только с роутами уведомлений: прочие ленты прогрева падают и глушатся allSettled. */
function fakeTransport() {
  const list = structuredClone(NOTIFICATIONS)
  const calls = { list: 0, ack: [], readAll: 0 }
  const transport = {
    async call(tool, args = {}) {
      if (tool === 'notifications') {
        calls.list += 1
        return { notifications: structuredClone(list), unackedCount: list.filter((item) => !item.read).length }
      }
      if (tool === 'notificationAck') {
        calls.ack.push(args.id)
        const item = list.find((notification) => notification.id === args.id)
        if (item) item.read = true
        return { ok: true }
      }
      if (tool === 'notificationsAck') {
        calls.readAll += 1
        list.forEach((item) => { item.read = true })
        return { ok: true, acked: [], unackedCount: 0 }
      }
      throw new Error('нет роута панели: ' + tool)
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

/** Дать отработать промисам загрузчиков и эффектам. */
async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}

async function click(element) {
  assert.ok(element, 'элемент для клика не найден')
  await act(async () => { element.click() })
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('k6012: колокол шапки показывает реальные непрочитанные и отмечает все', async () => {
  window.location.hash = '#/notifications'
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(AppShell, { transport }))
  await settle()

  const bell = hostElement.querySelector('.app-header .app-bell')
  assert.ok(bell, 'колокол в шапке есть')
  assert.equal(bell.getAttribute('aria-label'), 'Уведомления, 1 непрочитанных')
  assert.equal(bell.querySelector('.app-bell-count').textContent, '1')

  assert.ok(hostElement.querySelector('.notif-page'), 'экран /notifications открыт')
  assert.equal(hostElement.querySelectorAll('.notif-page .notif-item').length, 2)

  const before = calls.list
  await click(bell)
  assert.ok(hostElement.querySelector('.app-header .notif-center'), 'поповер колокола открыт')
  assert.equal(calls.list, before + 1, 'открытие перечитывает список')

  await click(hostElement.querySelector('.app-header .notif-readall'))
  assert.equal(calls.readAll, 1)
  assert.equal(bell.querySelector('.app-bell-count'), null, 'бейдж гаснет после отметки всех')
})
