/**
 * 5A.8 · search.jsx: разметка, выдача, клавиатура, дебаунс и состояния
 * (загрузка, пусто, ошибка, офлайн, «не подключено») на happy-dom.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import test, { afterEach } from 'node:test'

import { transformSync } from 'esbuild'
import { Window } from 'happy-dom'
import React from 'react'

registerHooks({
  load(url, context, nextLoad) {
    if (!new URL(url).pathname.endsWith('.jsx')) return nextLoad(url, context)
    const source = fs.readFileSync(new URL(url), 'utf8')
    const { code } = transformSync(source, { loader: 'jsx', jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', format: 'esm' })
    return { format: 'module', source: code, shortCircuit: true }
  },
})

const window = new Window()
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
afterEach(() => { window.document.body.innerHTML = '' })

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { ToolError } = await import('../transport.js')
const { GlobalSearch } = await import('./search.jsx')

/** Транспорт-фейк: конверт поиска, отказ или зависший ответ; вызовы видны тесту. */
function fakeTransport({ cards = [], fail = null, slow = false } = {}) {
  const calls = []
  const pending = []
  return {
    calls,
    release() { for (const resolve of pending.splice(0)) resolve({ ok: true, cards }) },
    call(tool, args) {
      calls.push({ tool, args })
      if (fail) return Promise.reject(fail)
      if (slow) return new Promise((resolve) => pending.push(resolve))
      return Promise.resolve({ ok: true, cards })
    },
  }
}

async function mount(transport, props = {}) {
  const host = window.document.createElement('div')
  window.document.body.append(host)
  const root = createRoot(host)
  const picked = []
  const navigated = []
  await act(async () => {
    root.render(React.createElement(GlobalSearch, {
      transport, debounceMs: 0,
      onSearch: (id) => picked.push(id),
      navigate: (path) => navigated.push(path),
      ...props,
    }))
  })
  return { host, picked, navigated, async unmount() { await act(async () => { root.unmount() }); host.remove() } }
}

const input = () => window.document.querySelector('input[role="combobox"]')
const options = () => [...window.document.querySelectorAll('[role="option"]')]
const listbox = () => window.document.querySelector('[role="listbox"]')

function type(value) {
  const node = input()
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  act(() => { setter.call(node, value); node.dispatchEvent(new window.Event('input', { bubbles: true })) })
}

const key = (name) => act(() => { input().dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })

/** Проскроллить дебаунс и микрозадачи: реальные таймеры, задержки в тестах короткие. */
const settle = (ms = 20) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })

/**
 * Двигает подменённые таймеры шагами по 1 мс, пока условие не станет истинным.
 * Возвращает число прошедших миллисекунд или null, если за потолок условие не наступило.
 */
async function advanceUntil(timers, condition, limitMs) {
  let elapsed = 0
  while (elapsed < limitMs && !condition()) {
    await act(async () => { timers.tick(1) })
    elapsed += 1
  }
  return condition() ? elapsed : null
}

test('разметка: combobox, иконка; очистка и список появляются с вводом', async () => {
  const view = await mount(fakeTransport())
  assert.equal(input().getAttribute('aria-label'), 'Глобальный поиск карточек')
  assert.equal(input().getAttribute('placeholder'), 'Поиск: k-id или текст')
  assert.equal(input().getAttribute('aria-expanded'), 'false')
  assert.ok(view.host.querySelector('.i-search'))
  assert.equal(view.host.querySelector('.search-clear'), null)
  type('k4')
  await settle()
  assert.ok(view.host.querySelector('.search-clear'))
  assert.equal(input().getAttribute('aria-expanded'), 'true')
  assert.ok(listbox())
  await view.unmount()
})

test('выдача: подсветка совпадения, подпись колонки и потолок 8 строк', async () => {
  const cards = Array.from({ length: 10 }, (_, index) => ({ cardId: 'k10' + index, title: 'Поиск ' + index, column: index ? 'todo' : 'triage', matchType: index ? 'title' : 'id' }))
  const view = await mount(fakeTransport({ cards }))
  type('k100')
  await settle()
  assert.equal(options().length, 8)
  assert.equal(options()[0].querySelector('mark')?.textContent, 'k100')
  assert.match(options()[0].textContent, /id · Triage/)
  type('Поиск')
  await settle()
  assert.equal(options()[1].querySelector('mark')?.textContent, 'Поиск')
  assert.match(options()[1].textContent, /текст · Todo/)
  await view.unmount()
})

test('клавиатура: ↓↑ двигают выбор, Enter отдаёт id и открывает карточку, Esc закрывает', async () => {
  const cards = ['k1', 'k2', 'k3'].map((cardId) => ({ cardId, title: cardId, column: 'todo', matchType: 'id' }))
  const view = await mount(fakeTransport({ cards }))
  type('k')
  await settle()
  key('ArrowDown')
  key('ArrowDown')
  assert.equal(options()[2].getAttribute('aria-selected'), 'true')
  key('ArrowUp')
  assert.equal(options()[1].getAttribute('aria-selected'), 'true')
  key('Enter')
  assert.deepEqual(view.picked, ['k2'])
  assert.deepEqual(view.navigated, ['/card/k2'])
  assert.equal(listbox(), null)
  assert.equal(input().value, '')
  type('k')
  await settle()
  key('Escape')
  assert.equal(listbox(), null)
  await view.unmount()
})

test('клавиатура: Ctrl/Cmd+K фокусирует поиск', async () => {
  const view = await mount(fakeTransport())
  const shortcut = (init) => act(() => {
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'k', bubbles: true, cancelable: true, ...init }))
  })
  shortcut({ ctrlKey: true })
  assert.equal(window.document.activeElement, input())
  input().blur()
  shortcut({ metaKey: true })
  assert.equal(window.document.activeElement, input())
  await view.unmount()
})

test('состояния списка: загрузка, пусто, ошибка и офлайн', async () => {
  const slow = fakeTransport({ slow: true })
  const view = await mount(slow)
  type('k')
  await settle()
  assert.match(listbox().textContent, /поиск…/)
  await act(async () => { slow.release() })
  assert.match(listbox().textContent, /ничего не найдено/)
  await view.unmount()

  const cases = [
    [fakeTransport({ fail: new ToolError('server', 'HTTP 500') }), /поиск недоступен/],
    [fakeTransport({ fail: new ToolError('OFFLINE', 'нет связи') }), /нет связи с панелью/],
  ]
  for (const [transport, text] of cases) {
    const failed = await mount(transport)
    type('k')
    await settle()
    assert.match(listbox().textContent, text)
    assert.equal(options().length, 0)
    await failed.unmount()
  }
})

test('дебаунс: один вызов через задержку после последнего символа', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const transport = fakeTransport()
  const view = await mount(transport, { debounceMs: 30 })
  t.after(() => view.unmount())
  type('k5')
  await act(async () => { t.mock.timers.tick(29) })
  type('k51')
  assert.deepEqual(transport.calls, [], 'ввод не вызывает поиск синхронно')
  const elapsed = await advanceUntil(t.mock.timers, () => transport.calls.length > 0, 100)
  assert.equal(elapsed, 30, 'вызов отложен ровно на debounceMs после последнего ввода')
  assert.deepEqual(transport.calls.map((call) => call.args.query), ['k51'])
  await act(async () => { t.mock.timers.tick(100) })
  assert.deepEqual(transport.calls.map((call) => call.args.query), ['k51'], 'после ответа повторных вызовов нет')
})
