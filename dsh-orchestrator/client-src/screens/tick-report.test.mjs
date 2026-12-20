/**
 * Отчёт тика tick-report.jsx: разбор контракта TickReport, сводка и экран /tick-report
 * на фикстуре ответа и состояниях S10 (loading/empty/error/offline/не подключено).
 * node:test + happy-dom; JSX модуля грузится esbuild-хуком.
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
const screen = await import('./tick-report.jsx')
const { TickReportScreen, parseTickReport, isEmptyTickReport, formatDuration, timeRange, default: descriptor } = screen

/** Ответ tick_report: контракт TickReport (api/toolContract.ts макета). */
const TICK = {
  ok: true, at: '2026-12-19T08:20:00.000Z', durationMs: 100_000, pool: { busy: 2, total: 3 },
  spawnDecisions: 1, guardOk: true, errors: [],
  checks: [{ id: 'reconcile', ok: true }, { id: 'ci', ok: true, note: 'ветка dev зелёная' }],
}

/** Фейковый транспорт панели: call пишет вызовы и отдаёт фикстуру; fail(n) -> Error | null. */
function fakeTransport({ fail, response = TICK } = {}) {
  const calls = []
  const call = async (tool, args) => {
    calls.push({ tool, args })
    const failure = fail ? fail(calls.length) : null
    if (failure) throw failure
    return structuredClone(response)
  }
  return { transport: { call }, calls }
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

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null; host = null; document.body.innerHTML = ''
})

test('разбор TickReport и сводка: контракт, конверт tick, битый ответ, формат', () => {
  const data = parseTickReport(TICK)
  assert.equal(data.at, TICK.at)
  assert.equal(data.durationMs, 100_000)
  assert.deepEqual(data.pool, { busy: 2, total: 3 })
  assert.deepEqual(data.errors, [])
  assert.deepEqual(data.checks, [{ id: 'reconcile', ok: true, note: null }, { id: 'ci', ok: true, note: 'ветка dev зелёная' }])
  assert.equal(parseTickReport({ tick: TICK }).at, TICK.at)
  assert.equal(isEmptyTickReport(data), false)
  assert.equal(isEmptyTickReport(parseTickReport({ ok: true })), true)
  assert.throws(() => parseTickReport(null), (error) => error instanceof ToolError && error.code === 'MALFORMED')
  assert.equal(formatDuration(100_000), '1 мин 40 с')
  assert.equal(formatDuration(60_000), '1 мин')
  assert.equal(formatDuration(410), '<1 с')
  assert.equal(formatDuration(null), null)
  assert.equal(timeRange('2026-12-19T08:20:00.000Z', 100_000), '08:20–08:21')
  assert.equal(timeRange('2026-12-19T08:20:00.000Z', null), '08:20')
  assert.equal(timeRange(null, 1000), null)
})

test('экран: разметка 12-tick-report и значения из отчёта', async () => {
  const { transport, calls } = fakeTransport()
  const view = await mount(React.createElement(TickReportScreen, { transport }))
  assert.deepEqual([descriptor.path, descriptor.label], ['/tick-report', 'Отчёт тика'])
  assert.deepEqual(calls, [{ tool: 'tick_report', args: {} }])
  assert.ok(view.querySelector('.modal.tr-modal[role="dialog"][aria-labelledby="tr-title"]'))
  assert.equal(view.querySelector('.modal-title').textContent, 'Отчёт тика')
  assert.deepEqual([...view.querySelectorAll('.tr-fact')].map((node) => node.textContent), ['Тик2026-12-19', 'Время08:20–08:21', 'Длительность1 мин 40 с'])
  assert.deepEqual([...view.querySelectorAll('.tr-chip')].map((node) => node.textContent), ['guard ok', 'пул 2/3', 'ошибок 0'])
  assert.ok(view.querySelector('.tr-chip.is-ok'))
  assert.deepEqual([...view.querySelectorAll('.tr-check')].map((node) => node.textContent), ['reconcile', 'ci · ветка dev зелёная'])
  assert.equal(view.querySelectorAll('.tr-events .tr-event').length, 1)
  assert.ok(view.querySelector('.tr-next'))
  assert.deepEqual([...view.querySelectorAll('.modal-actions a')].map((link) => link.getAttribute('href')), ['#/board', '#/journal'])
})

test('loading: скелетон до ответа транспорта', async () => {
  const view = await mount(React.createElement(TickReportScreen, { transport: { call: () => new Promise(() => {}) } }))
  assert.ok(view.querySelector('[role="status"][aria-busy="true"]'))
  assert.equal(view.querySelector('.tr-summary'), null)
})

test('empty: пустой отчёт - сообщение вместо блоков', async () => {
  const { transport } = fakeTransport({ response: { ok: true } })
  const view = await mount(React.createElement(TickReportScreen, { transport }))
  assert.ok(view.textContent.includes('Отчёт пуст'))
  assert.equal(view.querySelector('.tr-summary'), null)
})

test('error: причина и «Повторить», повтор загружает отчёт', async () => {
  const { transport } = fakeTransport({ fail: (call) => (call === 1 ? new ToolError('INTERNAL', 'store отчёта недоступен') : null) })
  const view = await mount(React.createElement(TickReportScreen, { transport }))
  assert.ok(view.querySelector('.error-icon'))
  assert.ok(view.textContent.includes('store отчёта недоступен'))
  const retry = [...view.querySelectorAll('button')].find((button) => button.textContent.includes('Повторить'))
  await act(async () => { retry.click() })
  await flush()
  assert.ok(view.querySelector('.tr-summary'))
})

test('offline: полоса «нет связи» и честное «данных нет»', async () => {
  const transport = { call: async () => { throw new ToolError('OFFLINE', 'Нет связи с панелью оркестратора') } }
  const view = await mount(React.createElement(TickReportScreen, { transport }))
  assert.ok(view.querySelector('.offline-bar[role="status"]'))
  assert.ok(view.textContent.includes('Нет связи с плагином'))
})

test('не подключено: нет роута tick_report - рамка макета и прочерки, без мока', async () => {
  const transport = { call: async () => { throw notConnected('tick_report') } }
  const view = await mount(React.createElement(TickReportScreen, { transport }))
  assert.ok(view.querySelector('.modal.tr-modal'))
  assert.deepEqual([...view.querySelectorAll('.tr-fact strong')].map((node) => node.textContent), ['—', '—', '—'])
  assert.deepEqual([...view.querySelectorAll('.tr-chip')].map((node) => node.textContent), ['guard —', 'пул —/—', 'ошибок —'])
  assert.ok(view.textContent.includes('Инструмент «tick_report» не подключён к панели'))
  assert.equal(view.querySelector('.tr-event'), null)
})
