/**
 * Общие компоненты: контракт, клавиатура и фокус-ловушка drawer на happy-dom.
 * node:test + react-dom/client; JSX модуля грузится esbuild-хуком.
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
    if (!new URL(url).pathname.endsWith('.jsx')) return nextLoad(url, context)
    const { code } = transformSync(fs.readFileSync(new URL(url), 'utf8'), {
      loader: 'jsx', jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', format: 'esm',
    })
    return { format: 'module', source: code, shortCircuit: true }
  },
})

const window = new Window()
for (const name of ['document', 'HTMLElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent']) globalThis[name] = window[name]
globalThis.window = window
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })

const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const ui = await import('./components.jsx')
const states = await import('./states.jsx')
const notifications = await import('./notifications.jsx')

async function mount(element) {
  const host = window.document.createElement('div')
  window.document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(element) })
  return {
    host,
    async click(node) { await act(async () => { node.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) }) },
    async key(node, key, init = {}) { await act(async () => { node.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })) }) },
    async unmount() { await act(async () => { root.unmount() }); host.remove() },
  }
}
test('StateView и ToastStack - одна реализация: переэкспорт, а не копия', () => {
  assert.equal(ui.StateView, states.StateView)
  assert.equal(ui.StateSkeleton, states.StateSkeleton)
  assert.equal(ui.ToastStack, notifications.ToastStack)
})
test('EventCardLink: чип-кнопка, клик не всплывает и отдаёт карточку с триггером', async () => {
  const opened = []
  let bubbled = 0
  const view = await mount(React.createElement('div', { onClick: () => { bubbled += 1 } },
    React.createElement(ui.EventCardLink, { cardId: 'k4687', onOpen: (id, trigger) => opened.push([id, trigger]) })))
  const chip = view.host.querySelector('button.orch-ui-event-link')
  assert.equal(chip.getAttribute('type'), 'button')
  assert.equal(chip.textContent, 'k4687')
  assert.equal(chip.getAttribute('aria-label'), 'Открыть карточку k4687')
  await view.click(chip)
  assert.equal(bubbled, 0)
  assert.deepEqual(opened.map(([id]) => id), ['k4687'])
  assert.equal(opened[0][1], chip)
  await view.unmount()
})
test('Tooltip: пузырь role=tooltip связан с триггером через aria-describedby', async () => {
  const view = await mount(React.createElement(ui.Tooltip, { label: 'Подсказка' },
    React.createElement('button', { type: 'button' }, '?')))
  const button = view.host.querySelector('button')
  const bubble = view.host.querySelector('[role="tooltip"]')
  assert.equal(bubble.textContent, 'Подсказка')
  assert.equal(button.getAttribute('aria-describedby'), bubble.id)
  await view.unmount()
})
test('DrawerOverlay: диалог, фокус внутрь, Tab по кругу, Esc, подложка и возврат фокуса', async () => {
  const trigger = window.document.createElement('button')
  window.document.body.append(trigger)
  trigger.focus()
  const closed = []
  const view = await mount(React.createElement(ui.DrawerOverlay, { label: 'Карточка', onClose: () => closed.push('x') },
    React.createElement('button', { type: 'button', className: 'first' }, 'первый'),
    React.createElement('button', { type: 'button', className: 'last' }, 'последний')))
  const dialog = view.host.querySelector('[role="dialog"]')
  const first = view.host.querySelector('.first')
  const last = view.host.querySelector('.last')
  assert.equal(dialog.getAttribute('aria-modal'), 'true')
  assert.equal(dialog.getAttribute('aria-label'), 'Карточка')
  assert.equal(window.document.activeElement, first, 'фокус входит в drawer')

  last.focus()
  await view.key(last, 'Tab')
  assert.equal(window.document.activeElement, first, 'Tab с последнего - на первый')
  first.focus()
  await view.key(first, 'Tab', { shiftKey: true })
  assert.equal(window.document.activeElement, last, 'Shift+Tab с первого - на последний')

  await view.key(last, 'Escape')
  await view.click(view.host.querySelector('.orch-ui-backdrop'))
  assert.deepEqual(closed, ['x', 'x'])
  await view.unmount()
  assert.equal(window.document.activeElement, trigger, 'фокус вернулся на триггер')
  trigger.remove()
})
test('TriageFlyout: левый drawer с шапкой, счётчиком, телом и низом', async () => {
  const closed = []
  const view = await mount(React.createElement(ui.TriageFlyout, {
    count: 3,
    onClose: () => closed.push('x'),
    footer: React.createElement('button', { type: 'button' }, 'Применить'),
  }, React.createElement('p', { className: 'body-note' }, 'форма')))
  const dialog = view.host.querySelector('[role="dialog"]')
  assert.equal(dialog.getAttribute('aria-label'), 'Разбор карточки в Triage')
  assert.ok(view.host.querySelector('.orch-ui-drawer-layer').classList.contains('is-left'))
  assert.equal(view.host.querySelector('.orch-ui-drawer-title').textContent, 'Разбор Triage3')
  assert.equal(view.host.querySelector('.body-note').textContent, 'форма')
  assert.equal(view.host.querySelector('.orch-ui-drawer-foot button').textContent, 'Применить')
  await view.click(view.host.querySelector('[aria-label="Свернуть Triage"]'))
  assert.deepEqual(closed, ['x'])
  await view.unmount()
})
test('ReleaseDrawer: мета, карточки, переход и пустое состояние', async () => {
  const opened = []
  const view = await mount(React.createElement(ui.ReleaseDrawer, {
    release: { id: 'rel-1', version: '1.2', status: 'running', statusLabel: 'идёт', meta: [{ label: 'Карточек', value: 2 }] },
    cards: [{ cardId: 'k1', title: 'Первая', column: 'Done' }, { cardId: 'k2', column: 'Todo' }],
    onClose: () => {},
    onOpenCard: (id) => opened.push(id),
  }))
  assert.equal(view.host.querySelector('.orch-ui-drawer-title').textContent, 'Релиз 1.2')
  assert.equal(view.host.querySelector('.orch-ui-status').textContent, 'идёт')
  assert.equal(view.host.querySelector('.orch-ui-meta').textContent, 'Карточек2')
  const cards = [...view.host.querySelectorAll('.orch-ui-card')]
  assert.deepEqual(cards.map((node) => node.textContent), ['k1ПерваяDone', 'k2Без названияTodo'])
  await view.click(cards[1])
  assert.deepEqual(opened, ['k2'])
  await view.unmount()

  const empty = await mount(React.createElement(ui.ReleaseDrawer, {
    release: { id: 'rel-1', version: '1.0', status: 'done', statusLabel: 'готов' },
    onClose: () => {},
  }))
  assert.equal(empty.host.querySelector('.orch-ui-card-list'), null)
  assert.equal(empty.host.querySelector('.orch-ui-empty').textContent, 'В релизе нет карточек.')
  await empty.unmount()
})