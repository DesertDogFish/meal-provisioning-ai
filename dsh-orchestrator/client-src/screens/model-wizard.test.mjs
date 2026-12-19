/**
 * Мастер добавления модели model-wizard.jsx: разбор состава пула из реестра
 * настроек и экран /model-wizard на состояниях S10 (loading/empty/error/offline/
 * не подключено). node:test + happy-dom; JSX модуля грузится esbuild-хуком.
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
    const source = fs.readFileSync(new URL(url), 'utf8')
    const { code } = transformSync(source, { loader: 'jsx', jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', format: 'esm' })
    return { format: 'module', source: code, shortCircuit: true }
  },
})

// Документ нужен react-dom/client до его импорта, поэтому импорты ниже - динамические.
const window = new Window()
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { notConnected, ToolError } = await import('../transport.js')
const screen = await import('./model-wizard.jsx')
const { ModelWizardScreen, parsePoolUnit, poolSummary, default: descriptor } = screen

/** Реестр GET /settings: строки пула в формате collectSettings (process.pool.*). */
const REGISTRY = [
  { key: 'process.pool.size', value: 3 },
  { key: 'process.pool.models:deepseek-v4.1-flash', value: '×2 · картинки' },
  { key: 'process.pool.models:savant-1.4', value: '×1 · maxWorkers 2 · без картинок' },
]

/** Фейковый транспорт панели: settings отвечает по счёту вызова; иных роутов у экрана нет. */
function fakeTransport({ settings } = {}) {
  const calls = []
  const api = {
    settings: async () => {
      calls.push('settings')
      if (settings) return settings(calls.length)
      return { settings: {}, registry: REGISTRY }
    },
  }
  return { transport: api, calls }
}

let root = null
let host = null
async function mount(element) {
  host = document.createElement('div'); document.body.append(host)
  root = createRoot(host)
  await act(async () => { root.render(element) })
  return host
}
const flush = () => act(async () => {})
const textsOf = (view, selector) => [...view.querySelectorAll(selector)].map((node) => node.textContent)

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null; host = null; document.body.innerHTML = ''
})

test('разбор пула: строка реестра, агрегаты и отсутствие данных', () => {
  assert.deepEqual(parsePoolUnit('×2 · картинки'), { count: 2, maxWorkers: 2 })
  assert.deepEqual(parsePoolUnit('×1 · maxWorkers 3 · без картинок'), { count: 1, maxWorkers: 3 })
  assert.equal(parsePoolUnit('не формат'), null)
  assert.equal(parsePoolUnit(undefined), null)

  const pool = poolSummary({ registry: REGISTRY })
  assert.deepEqual(pool.models.map((item) => item.model), ['deepseek-v4.1-flash', 'savant-1.4'])
  assert.deepEqual([pool.size, pool.slots, pool.sumWip], [3, 3, 4])

  assert.deepEqual(poolSummary(null), { models: [], size: null, slots: null, sumWip: null })
  assert.deepEqual(poolSummary({ registry: 'нет' }).models, [])
})

test('экран: разметка 13-model-wizard и три шага', async () => {
  const { transport, calls } = fakeTransport()
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  assert.deepEqual([descriptor.path, descriptor.label], ['/model-wizard', 'Мастер модели'])
  assert.deepEqual(calls, ['settings'])
  assert.ok(view.querySelector('.modal.mzw-modal[role="dialog"][aria-modal="true"][aria-labelledby="mzw-title"]'))
  assert.equal(view.querySelector('.modal-title').textContent, 'Добавить модель в пул')
  assert.equal(view.querySelector('.orch-mzw').getAttribute('data-state'), 'model')
  assert.deepEqual(textsOf(view, '.mzw-step'), ['1Модель', '2Проверка', '3Слоты'])
  assert.deepEqual([...view.querySelectorAll('.mzw-step')].map((node) => node.getAttribute('data-step')), ['model', 'check', 'slots'])
  assert.deepEqual([...view.querySelectorAll('.mzw-content')].map((node) => node.getAttribute('data-step')), ['model', 'check', 'slots'])
  assert.deepEqual([...view.querySelectorAll('.mzw-foot')].map((node) => node.getAttribute('data-foot')), ['model', 'check', 'slots'])
  assert.ok(view.querySelector('.modal-head .btn-icon .i-x'))
  assert.equal(view.querySelectorAll('.select-wrap .i-chev-down').length, 2)
  assert.ok(view.querySelector('.mzw-banner .i-alert'))
  assert.ok(view.querySelector('.mzw-code-actions .i-copy'))
  assert.ok(view.querySelector('.mzw-code-actions .i-expand'))
  // Подложка и iframe макета в плагин не переносятся: экран живёт в слоте main.
  assert.equal(view.querySelector('.page-under, .modal-backdrop, iframe'), null)
})

test('экран: контролы без роута отключены и подписаны «Не подключено»', async () => {
  const { transport } = fakeTransport()
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  for (const id of ['#mzw-provider', '#mzw-model']) {
    const select = view.querySelector(id)
    assert.equal(select.disabled, true)
    assert.deepEqual([...select.options].map((option) => option.textContent), ['Не подключено'])
  }
  for (const id of ['#mzw-count', '#mzw-maxworkers']) assert.equal(view.querySelector(id).disabled, true)
  assert.equal(view.querySelector('.mzw-check input').disabled, true)
  assert.deepEqual(textsOf(view, '.mzw-code-actions .btn'), ['Скопировать сниппет', 'Открыть файл профиля'])
  assert.ok([...view.querySelectorAll('.mzw-code-actions .btn')].every((button) => button.disabled))
})

test('экран: пул из настроек в шаге «Слоты» и предупреждение о пороге', async () => {
  const { transport } = fakeTransport()
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  assert.deepEqual(textsOf(view, '.mzw-preview-row'), ['deepseek-v4.1-flash× 2 · 2', 'savant-1.4× 1 · 2'])
  assert.deepEqual(textsOf(view, '.mzw-preview-total span'), ['Слотов 3 · сумма WIP 4', 'порог 3'])
  const notice = view.querySelector('.notice')
  assert.ok(notice.classList.contains('notice--warning'))
  assert.ok(notice.textContent.includes('Сумма WIP 4 выше порога 3'))
})

test('шаги: клик по шагу и по кнопкам футера меняет data-state', async () => {
  const { transport } = fakeTransport()
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  const section = view.querySelector('.orch-mzw')
  const click = async (selector) => { await act(async () => { view.querySelector(selector).click() }) }

  await click('.mzw-step[data-step="check"]')
  assert.equal(section.getAttribute('data-state'), 'check')
  assert.equal(view.querySelector('.mzw-step[data-step="check"]').getAttribute('aria-current'), 'step')

  await click('.mzw-foot[data-foot="check"] .btn-primary')
  assert.equal(section.getAttribute('data-state'), 'slots')

  await click('.mzw-foot[data-foot="slots"] .btn-secondary')
  assert.equal(section.getAttribute('data-state'), 'check')
})

test('loading: скелетон до ответа транспорта', async () => {
  const view = await mount(React.createElement(ModelWizardScreen, { transport: { settings: () => new Promise(() => {}) } }))
  assert.ok(view.querySelector('[role="status"][aria-busy="true"]'))
  assert.equal(view.querySelector('.mzw-steps'), null)
})

test('empty: пул не объявлен - прочерки вместо строк пула', async () => {
  const { transport } = fakeTransport({ settings: async () => ({ settings: {}, registry: [] }) })
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  assert.deepEqual(textsOf(view, '.mzw-preview-row'), ['не подключено—'])
  assert.deepEqual(textsOf(view, '.mzw-preview-total span'), ['Слотов — · сумма WIP —', 'порог —'])
  assert.ok(view.textContent.includes('Не подключено: состав пула и порог WIP не пришли от панели.'))
  assert.equal(view.querySelector('.notice--warning'), null)
})

test('error: причина и «Повторить», повтор загружает пул', async () => {
  const { transport } = fakeTransport({
    settings: async (call) => {
      if (call === 1) throw new ToolError('INTERNAL', 'store настроек недоступен')
      return { settings: {}, registry: REGISTRY }
    },
  })
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  assert.ok(view.querySelector('.error-icon'))
  assert.ok(view.textContent.includes('store настроек недоступен'))
  const retry = [...view.querySelectorAll('button')].find((button) => button.textContent.includes('Повторить'))
  await act(async () => { retry.click() })
  await flush()
  assert.ok(view.querySelector('.mzw-steps'))
  assert.deepEqual(textsOf(view, '.mzw-preview-row'), ['deepseek-v4.1-flash× 2 · 2', 'savant-1.4× 1 · 2'])
})

test('offline: полоса «нет связи» на месте тела мастера', async () => {
  const transport = { settings: async () => { throw new ToolError('OFFLINE', 'Нет связи с панелью оркестратора') } }
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  assert.ok(view.querySelector('.offline-bar[role="status"]'))
  assert.ok(view.textContent.includes('Нет связи с плагином'))
  assert.ok(view.querySelector('.modal.mzw-modal'))
})

test('не подключено: нет роута настроек - ошибка с причиной и подсказкой, без мока', async () => {
  const transport = { settings: async () => { throw notConnected('settings') } }
  const view = await mount(React.createElement(ModelWizardScreen, { transport }))
  assert.ok(view.querySelector('.modal.mzw-modal'))
  assert.ok(view.querySelector('.error-icon'))
  assert.ok(view.textContent.includes('Инструмент «settings» не подключён к панели'))
  assert.ok(view.textContent.includes('У настроек панели нет роута'))
  assert.equal(view.querySelector('.mzw-steps'), null)
})
