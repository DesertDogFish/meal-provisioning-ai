/**
 * 5A.13 · access.jsx: разметка, статус, показ и перевыпуск токена, тумблер,
 * копирование и состояния (загрузка, пусто, ошибка, офлайн, «не подключено»)
 * на happy-dom; адаптер проверяется на настоящем транспорте панели.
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
const { createTransport, ToolError } = await import('../transport.js')
const { SettingsAccess, createAccessTools } = await import('./access.jsx')

/** Инструменты доступа-фейк: каждая операция подменяется, вызовы видны тесту. */
function fakeTools(overrides = {}) {
  const calls = []
  const impl = {
    status: async () => ({ tokenSet: false, dataAuth: false }),
    showTokenOnce: async () => null,
    reissueToken: async () => 'fresh-token',
    setDataAuth: async (enabled) => ({ tokenSet: true, dataAuth: enabled }),
    ...overrides,
  }
  const tools = {}
  for (const [name, fn] of Object.entries(impl)) {
    tools[name] = (...args) => { calls.push({ name, args }); return fn(...args) }
  }
  return { tools, calls }
}

async function mount(tools) {
  const host = window.document.createElement('div')
  window.document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(SettingsAccess, { tools })) })
  return {
    host,
    async unmount() { await act(async () => { root.unmount() }); host.remove() },
  }
}

const text = (node) => node?.textContent ?? ''

function findButton(host, name) {
  const pattern = name instanceof RegExp ? name : new RegExp(name)
  return [...host.querySelectorAll('button')].find((node) => pattern.test(node.textContent) || pattern.test(node.getAttribute('aria-label') ?? ''))
}

const click = (node) => act(async () => { node.click() })

function stubClipboard(writeText) {
  const clipboard = { text: '', writeText }
  Object.defineProperty(globalThis.navigator, 'clipboard', { value: clipboard, configurable: true })
  return clipboard
}

/** Транспорт с одним ответом: конверт /settings или произвольное тело. */
function transportWith(body, { ok = true, status = 200 } = {}) {
  const fetchImpl = async () => ({
    ok,
    status,
    async text() { return JSON.stringify(body) },
  })
  return createTransport({ fetchImpl })
}

test('разметка: секция «Доступ», две карточки и контролы макета', async () => {
  const { tools } = fakeTools()
  const view = await mount(tools)
  const section = view.host.querySelector('section.set-pane')
  assert.equal(section?.getAttribute('data-pane'), 'access')
  assert.equal(section?.getAttribute('aria-label'), 'Доступ')
  assert.equal(section.querySelector('.set-head h2').textContent, 'Доступ')
  assert.equal(view.host.querySelectorAll('.access-card').length, 2)
  assert.match(text(view.host), /Data-интерфейс: токен не задан/)
  assert.match(text(view.host), /Токен ещё не создан\./)
  assert.equal(findButton(view.host, 'Показать один раз').disabled, false)
  assert.equal(findButton(view.host, 'Скопировать').disabled, true)
  assert.equal(view.host.querySelector('input[type="checkbox"]').disabled, true)
  assert.match(text(view.host), /Сначала задай токен/)
  await view.unmount()
})

test('загрузка: до ответа «проверяю токен…», действия заблокированы', async () => {
  let release
  const pending = new Promise((resolve) => { release = resolve })
  const { tools } = fakeTools({ status: () => pending })
  const view = await mount(tools)
  assert.match(text(view.host), /проверяю токен…/)
  assert.equal(findButton(view.host, 'Показать один раз').disabled, true)
  assert.equal(findButton(view.host, 'Перевыпустить').disabled, true)
  await act(async () => { release({ tokenSet: false, dataAuth: false }) })
  assert.match(text(view.host), /Data-интерфейс: токен не задан/)
  await view.unmount()
})

test('токен задан: показ заблокирован, подсказки ведут к перевыпуску', async () => {
  const { tools } = fakeTools({ status: async () => ({ tokenSet: true, dataAuth: false }) })
  const view = await mount(tools)
  assert.match(text(view.host), /Data-интерфейс: токен задан/)
  assert.equal(findButton(view.host, 'Показать один раз').disabled, true)
  assert.match(text(view.host), /Токен задан: значение не показывается/)
  assert.match(text(view.host), /Токен уже задан: показ погаснет/)
  assert.equal(view.host.querySelector('input[type="checkbox"]').disabled, false)
  await view.unmount()
})

test('ошибка: сообщение и «Повторить» перезапрашивает статус', async () => {
  let calls = 0
  const { tools } = fakeTools({
    status: async () => {
      calls += 1
      if (calls === 1) throw new Error('Стенд недоступен')
      return { tokenSet: false, dataAuth: false }
    },
  })
  const view = await mount(tools)
  assert.match(text(view.host.querySelector('[role="alert"]')), /Стенд недоступен/)
  assert.match(text(view.host), /статус не загружен/)
  await click(findButton(view.host, 'Повторить'))
  assert.equal(calls, 2)
  assert.equal(view.host.querySelector('[role="alert"]'), null)
  assert.match(text(view.host), /Data-интерфейс: токен не задан/)
  await view.unmount()
})

test('офлайн: отказ транспорта виден текстом, статус не выдумывается', async () => {
  const { tools } = fakeTools({ status: async () => { throw new ToolError('OFFLINE', 'Нет связи с панелью оркестратора: timeout') } })
  const view = await mount(tools)
  assert.match(text(view.host.querySelector('[role="alert"]')), /Нет связи с панелью/)
  assert.match(text(view.host), /статус не загружен/)
  await view.unmount()
})

test('показ токена один раз: поле password, затем честное скрытие', async () => {
  const { tools } = fakeTools({ showTokenOnce: async () => 'shown-token' })
  const view = await mount(tools)
  await click(findButton(view.host, 'Показать один раз'))
  const field = view.host.querySelector('#data-token')
  assert.equal(field.type, 'password')
  assert.equal(field.value, 'shown-token')
  assert.equal(field.readOnly, true)
  assert.match(text(view.host), /Data-интерфейс: токен задан/)
  assert.match(text(view.host), /Токен покажется один раз/)
  await click(findButton(view.host, 'Скрыть токен'))
  assert.equal(view.host.querySelector('#data-token'), null)
  assert.equal(findButton(view.host, 'Показать один раз').disabled, true)
  assert.match(text(view.host), /Токен скрыт/)
  await view.unmount()
})

test('показ вернул null: значение не восстанавливается, только перевыпуск', async () => {
  const { tools } = fakeTools({ showTokenOnce: async () => null })
  const view = await mount(tools)
  await click(findButton(view.host, 'Показать один раз'))
  assert.match(text(view.host), /Токен уже задан: значение не восстанавливается/)
  assert.equal(view.host.querySelector('#data-token'), null)
  await view.unmount()
})

test('перевыпуск: подтверждение спрашивается до вызова сервера', async () => {
  const { tools, calls } = fakeTools({
    status: async () => ({ tokenSet: true, dataAuth: false }),
    reissueToken: async () => 'new-token',
  })
  const view = await mount(tools)
  const reissueCalls = () => calls.filter((call) => call.name === 'reissueToken').length
  await click(findButton(view.host, 'Перевыпустить'))
  const dialog = view.host.querySelector('[role="alertdialog"]')
  assert.match(text(dialog), /Старый токен перестанет работать/)
  assert.equal(reissueCalls(), 0)
  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === 'Отмена'))
  assert.equal(view.host.querySelector('[role="alertdialog"]'), null)
  assert.equal(reissueCalls(), 0)
  await click(findButton(view.host, 'Перевыпустить'))
  const again = view.host.querySelector('[role="alertdialog"]')
  await click([...again.querySelectorAll('button')].find((node) => node.textContent === 'Перевыпустить'))
  assert.equal(reissueCalls(), 1)
  assert.equal(view.host.querySelector('#data-token').value, 'new-token')
  await view.unmount()
})

test('отказ перевыпуска: ошибка и никакого нового токена', async () => {
  const { tools } = fakeTools({
    status: async () => ({ tokenSet: true, dataAuth: false }),
    reissueToken: async () => { throw new ToolError('server', 'Сервис доступа не ответил') },
  })
  const view = await mount(tools)
  await click(findButton(view.host, 'Перевыпустить'))
  const dialog = view.host.querySelector('[role="alertdialog"]')
  await click([...dialog.querySelectorAll('button')].find((node) => node.textContent === 'Перевыпустить'))
  assert.match(text(view.host.querySelector('[role="alert"]')), /Сервис доступа не ответил/)
  assert.equal(view.host.querySelector('#data-token'), null)
  assert.equal(view.host.querySelector('[role="alertdialog"]'), null)
  await view.unmount()
})

test('тумблер dataAuth: вызов инструмента и новый статус', async () => {
  const { tools, calls } = fakeTools({
    status: async () => ({ tokenSet: true, dataAuth: false }),
    setDataAuth: async (enabled) => ({ tokenSet: true, dataAuth: enabled }),
  })
  const view = await mount(tools)
  const toggle = view.host.querySelector('input[type="checkbox"]')
  assert.equal(toggle.checked, false)
  await click(toggle)
  assert.deepEqual(calls.filter((call) => call.name === 'setDataAuth').map((call) => call.args), [[true]])
  assert.equal(view.host.querySelector('input[type="checkbox"]').checked, true)
  assert.match(text(view.host), /access.dataAuth включён/)
  await view.unmount()
})

test('копирование: буфер получает токен, отказ буфера не врёт «Скопировано»', async () => {
  const clipboard = stubClipboard(async (value) => { clipboard.text = value })
  const { tools } = fakeTools({ showTokenOnce: async () => 'copy-me' })
  const view = await mount(tools)
  await click(findButton(view.host, 'Показать один раз'))
  await click(findButton(view.host, 'Скопировать'))
  assert.equal(clipboard.text, 'copy-me')
  assert.ok(findButton(view.host, /Скопировано/))

  stubClipboard(async () => { throw new Error('denied') })
  await click(findButton(view.host, /Скопировано/))
  assert.match(text(view.host.querySelector('[role="alert"]')), /Не удалось скопировать/)
  assert.equal(findButton(view.host, /Скопировано/), undefined)
  await view.unmount()
})

test('адаптер: статус из GET /settings, показа и перевыпуска у панели нет', async () => {
  const tools = createAccessTools(transportWith({ settings: { access: { tokenHash: { set: true }, dataAuth: false } } }))
  assert.deepEqual(await tools.status(), { tokenSet: true, dataAuth: false })
  await assert.rejects(tools.showTokenOnce(), (error) => error instanceof ToolError && error.code === 'NOT_CONNECTED')
  await assert.rejects(tools.reissueToken(), (error) => error.code === 'NOT_CONNECTED')
  // тумблер теперь подключён: /settings/change есть в транспорте (раньше роута не было)
  await tools.setDataAuth(true).then(() => {}, (error) => assert.notEqual(error.code, 'NOT_CONNECTED'))
})

test('адаптер: ответ без дерева или без группы access - MALFORMED', async () => {
  await assert.rejects(createAccessTools(transportWith({})).status(), (error) => error.code === 'MALFORMED')
  await assert.rejects(createAccessTools(transportWith({ settings: {} })).status(), (error) => error.code === 'MALFORMED')
  await assert.rejects(createAccessTools(transportWith({ settings: { access: { tokenHash: { set: false } } } })).status(), (error) => error.code === 'MALFORMED')
})

test('не подключено: отказ инструмента виден на странице, токен не подставляется', async () => {
  const { tools } = fakeTools({
    showTokenOnce: async () => {
      throw new ToolError('NOT_CONNECTED', 'Инструмент «accessTokenShow» не подключён к панели: у него нет роута /api/orchestrator')
    },
  })
  const view = await mount(tools)
  await click(findButton(view.host, 'Показать один раз'))
  assert.match(text(view.host.querySelector('[role="alert"]')), /не подключён/)
  assert.equal(view.host.querySelector('#data-token'), null)
  await view.unmount()
})

/** CSS-классы таблицы стилей: комментарии стилем не считаются. */
function cssClasses(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return new Set([...withoutComments.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1]))
}

test('CSS: скоуп под .orch-panel-root, body/:root не перекрашены, классы разметки покрыты', async () => {
  const { default: ACCESS_CSS } = await import('../styles/access-css.js')
  const { default: SETTINGS_CSS } = await import('../styles/settings-css.js')
  const { PANEL_CSS } = await import('../shell.jsx')
  assert.match(ACCESS_CSS, /@scope \(\.orch-panel-root\)/)
  assert.doesNotMatch(ACCESS_CSS.replace(/\/\*[\s\S]*?\*\//g, ''), /(^|[\s,}])(body|:root|html)\s*\{/m)

  const { tools } = fakeTools({ status: async () => ({ tokenSet: true, dataAuth: false }) })
  const view = await mount(tools)
  await click(findButton(view.host, 'Перевыпустить'))
  const used = new Set()
  for (const node of view.host.querySelectorAll('[class]')) {
    for (const name of node.getAttribute('class').split(/\s+/)) if (name) used.add(name)
  }
  assert.ok(used.has('access-card') && used.has('confirm-modal'), 'разметка не собрала ожидаемые классы')
  const declared = new Set([...cssClasses(ACCESS_CSS), ...cssClasses(SETTINGS_CSS), ...cssClasses(PANEL_CSS)])
  const missing = [...used].filter((name) => !declared.has(name)).sort()
  assert.deepEqual(missing, [], 'классы без стиля: ' + missing.join(', '))
  await view.unmount()
})
