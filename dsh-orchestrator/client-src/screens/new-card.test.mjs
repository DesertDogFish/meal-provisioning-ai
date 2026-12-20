/** S11 · new-card.jsx: форма и состояния S10 на happy-dom с фейковым транспортом. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'

import { transformSync } from 'esbuild'
import { Window } from 'happy-dom'
import React from 'react'

registerHooks({
  load(url, context, nextLoad) {
    if (!new URL(url).pathname.endsWith('.jsx')) return nextLoad(url, context)
    const { code } = transformSync(fs.readFileSync(new URL(url), 'utf8'), { loader: 'jsx', jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', format: 'esm' })
    return { format: 'module', source: code, shortCircuit: true }
  },
})

const window = new Window()
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, MouseEvent: window.MouseEvent })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { ToolError } = await import('../transport.js')
const { NewCardScreen } = await import('./new-card.jsx')

const COLUMNS = [{ id: 'c1', title: 'Triage' }, { id: 'c2', title: 'Todo' }]
const CARDS = [{ id: 'k1', title: 'Эпик', parent: null }, { id: 'k2', title: 'Ребёнок', parent: 'k1' }]
const SETTINGS = { pool: { models: [{ model: 'sub/subq-savant-1.4', count: 1 }] } }

function fake({ columns = COLUMNS, fail } = {}) {
  return {
    board: async () => { if (fail) throw fail; return { columns, cards: CARDS } },
    settings: async () => ({ settings: SETTINGS }),
  }
}

async function mount(transport) {
  const host = window.document.createElement('div')
  window.document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(NewCardScreen, { transport })) })
  return { host, async unmount() { await act(async () => root.unmount()); host.remove() } }
}

const text = (host, selector) => host.querySelector(selector)?.textContent ?? ''
const pending = { board: () => new Promise(() => {}), settings: () => new Promise(() => {}) }

test('форма: разметка и данные макета', async () => {
  const view = await mount(fake())
  assert.ok(view.host.querySelector('.modal.nc-modal[aria-labelledby="nc-modal-title"]'))
  assert.equal(text(view.host, '.modal-title'), 'Новая карточка')
  assert.equal(view.host.querySelectorAll('.type-picker .type-chip').length, 6)
  assert.equal(view.host.querySelectorAll('.prio-picker .prio-chip').length, 4)
  assert.equal(view.host.querySelector('.seg button.is-active').textContent, 'C2')
  assert.deepEqual([...view.host.querySelectorAll('#new-card-column option')].map((node) => node.textContent), ['Triage', 'Todo'])
  assert.equal(view.host.querySelector('#new-card-agent').disabled, true)
  assert.deepEqual([...view.host.querySelectorAll('#new-card-model option')].map((node) => node.textContent), ['sub/subq-savant-1.4'])
  assert.deepEqual([...view.host.querySelectorAll('#new-card-epic option')].map((node) => node.textContent), ['Без эпика', 'k1 · Эпик'])
  assert.equal(view.host.querySelector('.btn-primary').disabled, true)
  assert.equal(view.host.querySelector('.btn-secondary').getAttribute('href'), '#/board')
  await view.unmount()
})

const STATES = [
  ['loading', pending, (host) => host.querySelector('.state-skeleton')],
  ['empty', fake({ columns: [] }), (host) => text(host, '.state-title') === 'Нет колонок'],
  ['error', fake({ fail: new ToolError('HTTP_500', 'Панель ответила HTTP 500') }), (host) => /HTTP 500/.test(text(host, '.state-text'))],
  ['offline', fake({ fail: new ToolError('OFFLINE', 'нет связи') }), (host) => /Нет связи с плагином/.test(text(host, '.offline-bar'))],
]

for (const [name, transport, check] of STATES) {
  test('состояние ' + name, async () => {
    const view = await mount(transport)
    assert.ok(check(view.host), name)
    await view.unmount()
  })
}
