/**
 * S4 · metrics.jsx: чистые расчёты окна и агрегатов, экран /metrics на фикстуре
 * ответа metric_show и состояния S10 (loading/empty/error/offline/не подключено).
 * node:test + happy-dom + react-dom/client; JSX модуля грузится esbuild-хуком.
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

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { notConnected, ToolError } = await import('../transport.js')
const {
  MetricsScreen, PERIOD_DAYS, periodWindow, parseMetrics, distributionEntries,
  isEmptyMetrics, averageMeasurement, formatNumber, formatWindow,
  parseDerivedMetrics, formatDerivedValue,
} = await import('./metrics.jsx')
const descriptor = (await import('./metrics.jsx')).default

const WINDOW = { from: '2026-12-18T00:00:00.000Z', to: '2026-12-19T00:00:00.000Z' }

/** Ответ metric_show: агрегаты окна в конверте роута /metrics. */
const METRICS = {
  ok: true,
  window: WINDOW,
  metrics: {
    cards: { byColumn: { done: 1, todo: 1 }, byStatus: { done: 1, waiting: 1 } },
    events: { byKind: { done: 1, stage: 1, tick: 1 } },
    measurements: { count: 2, totalMin: 40 },
  },
}

/** Пустое окно: роут ответил, но за период ничего не попало. */
const EMPTY_METRICS = { ok: true, window: WINDOW, metrics: { measurements: { count: 0, totalMin: 0 } } }

/**
 * Фейковый транспорт панели: metrics пишет окно запроса и отдаёт фикстуру.
 * fail(callNumber) -> Error | null управляет сбоями без сети и HTTP.
 */
function fakeTransport({ fail, response = METRICS } = {}) {
  const calls = []
  const transport = {
    metrics: async (params) => {
      calls.push(params)
      const failure = fail ? fail(calls.length) : null
      if (failure) throw failure
      return structuredClone(response)
    },
  }
  return { transport, calls }
}

let root = null
let host = null

/** Монтирование с ожиданием эффектов: act дожидает ответ транспорта. */
async function mount(element) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root.render(element) })
  return host
}

/** Пустой act: дожимает микротаски (запрос -> состояние). */
async function flush() {
  await act(async () => {})
}

async function click(element) {
  await act(async () => { element.click() })
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('экран: дескриптор маршрута /metrics', () => {
  assert.equal(descriptor.path, '/metrics')
  assert.equal(descriptor.label, 'Метрики')
  assert.equal(descriptor.Component, MetricsScreen)
  assert.deepEqual(Object.keys(descriptor).sort(), ['Component', 'label', 'path'])
})

test('окно периода: 7 дней до now, границы ISO', () => {
  const now = Date.parse('2026-12-18T12:00:00.000Z')
  const window = periodWindow(7, now)
  assert.equal(window.to, '2026-12-18T12:00:00.000Z')
  assert.equal(window.from, '2026-12-11T12:00:00.000Z')
  assert.equal(Date.parse(window.to) - Date.parse(window.from), 7 * 86_400_000)
  assert.deepEqual([...PERIOD_DAYS], [7, 30, 90])
})

test('разбор ответа: окно, распределения и замеры; битый конверт - ошибка', () => {
  const data = parseMetrics(METRICS)
  assert.deepEqual(data.window, WINDOW)
  assert.deepEqual(data.cardsByColumn, [['done', 1], ['todo', 1]])
  assert.deepEqual(data.cardsByStatus, [['done', 1], ['waiting', 1]])
  assert.deepEqual(data.eventsByKind, [['done', 1], ['stage', 1], ['tick', 1]])
  assert.deepEqual(data.measurements, { count: 2, totalMin: 40 })

  assert.throws(() => parseMetrics(null), /не объект/)
  assert.throws(() => parseMetrics({ ok: true }), /нет объекта metrics/)
  assert.throws(
    () => parseMetrics({ metrics: [] }),
    (error) => error instanceof ToolError && error.code === 'MALFORMED',
  )
})

test('распределение: нули и мусор не рисуются, порядок ответа сохраняется', () => {
  assert.deepEqual(distributionEntries({ b: 2, a: 0, c: '3', d: 1 }), [['b', 2], ['d', 1]])
  assert.deepEqual(distributionEntries(null), [])
  assert.deepEqual(distributionEntries([1, 2]), [])
})

test('пустое окно и средний замер: отсутствие не превращается в ноль', () => {
  assert.equal(isEmptyMetrics(parseMetrics(EMPTY_METRICS)), true)
  assert.equal(isEmptyMetrics(parseMetrics(METRICS)), false)
  assert.equal(averageMeasurement({ count: 2, totalMin: 40 }), 20)
  assert.equal(averageMeasurement({ count: 3, totalMin: 10 }), 3.3)
  assert.equal(averageMeasurement({ count: 0, totalMin: 0 }), null)
  assert.equal(averageMeasurement({ count: 2, totalMin: null }), null)
})

test('формат чисел и окна не зависит от локали', () => {
  assert.equal(formatNumber(null), '—')
  assert.equal(formatNumber(2), '2')
  assert.equal(formatNumber(3.26), '3.3')
  assert.equal(formatWindow(WINDOW), '2026-12-18 00:00 – 2026-12-19 00:00 UTC')
  assert.equal(formatWindow({ from: null, to: null }), 'окно не указано')
})

test('экран: агрегаты metric_show живут в отчёте, остальные блоки честно не подключены', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))

  const live = hostElement.querySelector('.live-metrics')
  assert.ok(live)
  const values = [...live.querySelectorAll('.live-kpi .kpi-value')]
    .map((node) => node.textContent.replace(/\s+/g, ' ').trim())
  assert.deepEqual(values, ['2', '40 мин', '20 мин', '2', '3'])
  assert.ok(live.textContent.includes('Окно: 2026-12-18 00:00 – 2026-12-19 00:00 UTC'))

  const tables = [...live.querySelectorAll('table')]
  assert.deepEqual(
    tables.map((table) => table.getAttribute('aria-label')),
    ['Карточки по колонкам', 'Карточки по статусам', 'События по видам'],
  )
  assert.deepEqual(
    [...tables[0].querySelectorAll('tbody tr')].map((row) => row.textContent),
    ['done1', 'todo1'],
  )

  // KPI макета без строк итераций: прочерк и пробел в подписи, а не выдуманные числа.
  assert.equal(hostElement.querySelectorAll('.kpi-grid:not(.live-kpi) .kpi').length, 6)
  assert.deepEqual(
    [...hostElement.querySelectorAll('.kpi-grid:not(.live-kpi) .kpi-value')].map((node) => node.textContent.trim()),
    ['— мин', '— мин', '—', '—', '—', '— /день'],
  )
  assert.ok(hostElement.textContent.includes('не подключено: нет длительностей этапов'))
  assert.ok(hostElement.textContent.includes('не подключено: нет калибровки в /metrics'))

  // Эксперименты и графики остаются блоками макета с честной подписью.
  assert.ok(hostElement.querySelector('.exp-section').textContent.includes('не подключено'))
  assert.equal(hostElement.querySelectorAll('.charts-row .metric-card').length, 2)
  assert.ok(hostElement.querySelector('.charts-row').textContent.includes('нет строк итераций для графика'))
})

test('период: сегмент меняет окно запроса и перезапрашивает метрики', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))
  assert.equal(calls.length, 1)
  assert.equal(Date.parse(calls[0].to) - Date.parse(calls[0].from), 7 * 86_400_000)

  const button = [...hostElement.querySelectorAll('.seg button')].find((node) => node.textContent === '30 дней')
  await click(button)
  assert.equal(calls.length, 2)
  assert.equal(Date.parse(calls[1].to) - Date.parse(calls[1].from), 30 * 86_400_000)
  assert.equal(button.getAttribute('aria-pressed'), 'true')
})

test('производные §14.2: разбор derived, формат составных значений и таблица на экране', async () => {
  const derived = {
    window: WINDOW,
    metrics: {
      flowEfficiency: { id: 'flowEfficiency', title: 'Flow efficiency', status: 'ok', value: 25, unit: '%', n: 2, reason: null, detail: {} },
      leadTime: { id: 'leadTime', title: 'Lead time', status: 'ok', value: 180, unit: 'min', n: 3, reason: null, detail: { p50: 180, p85: 264, p95: 288 } },
      changeFailureRate: { id: 'changeFailureRate', title: 'Change failure rate', status: 'no-data', value: null, unit: 'ratio', n: 0, reason: 'нет событий push в окне', detail: {} },
      contextGrowth: { id: 'contextGrowth', title: 'Context growth', status: 'not-applicable', value: null, unit: 'tokens', n: 0, reason: 'runtime не отдаёт usage', detail: {} },
    },
  }
  const parsed = parseDerivedMetrics(derived.metrics)
  assert.equal(parsed.length, 4)
  assert.equal(parsed[0].value, 25)
  assert.equal(parsed[2].status, 'no-data')
  assert.equal(parsed[3].status, 'not-applicable')
  assert.equal(formatDerivedValue(parsed[0]), '25 %')
  assert.equal(formatDerivedValue(parsed[1]), 'p50 180 · p85 264 · p95 288 мин')
  assert.equal(formatDerivedValue(parsed[2]), '—')
  assert.deepEqual(parseDerivedMetrics(null), [])

  const response = { ...METRICS, derived }
  const { transport } = fakeTransport({ response })
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))
  const section = hostElement.querySelector('.derived-metrics')
  assert.ok(section)
  const rows = [...section.querySelectorAll('tbody tr')].map((row) => row.textContent)
  assert.equal(rows.length, 4)
  assert.ok(rows[0].includes('Flow efficiency') && rows[0].includes('25 %'))
  assert.ok(rows[2].includes('нет событий push в окне'))
  assert.ok(rows[3].includes('runtime не отдаёт usage'))
})

test('loading: скелетон таблицы до ответа транспорта', async () => {
  const transport = { metrics: () => new Promise(() => {}) }
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))
  const skeleton = hostElement.querySelector('.metrics-state [role="status"]')
  assert.ok(skeleton)
  assert.equal(skeleton.getAttribute('aria-busy'), 'true')
  assert.equal(hostElement.querySelector('.live-table'), null)
})

test('empty: пустые агрегаты - сообщение вместо таблиц', async () => {
  const { transport } = fakeTransport({ response: EMPTY_METRICS })
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))
  assert.ok(hostElement.textContent.includes('Данных за окно нет'))
  assert.equal(hostElement.querySelector('.live-table'), null)
})

test('error: причина и «Повторить», повтор загружает данные', async () => {
  const { transport } = fakeTransport({
    fail: (call) => (call === 1 ? new ToolError('INTERNAL', 'store метрик недоступен') : null),
  })
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))
  assert.ok(hostElement.querySelector('.error-icon'))
  assert.ok(hostElement.textContent.includes('store метрик недоступен'))

  const retry = [...hostElement.querySelectorAll('button')].find((button) => button.textContent.includes('Повторить'))
  await click(retry)
  await flush()
  assert.ok(hostElement.querySelector('.live-table'))
})

test('offline: сбой сети после загрузки оставляет последний снимок под полосой', async () => {
  let offline = false
  const transport = {
    metrics: async () => {
      if (offline) throw new ToolError('OFFLINE', 'Нет связи с панелью оркестратора')
      return structuredClone(METRICS)
    },
  }
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))
  offline = true
  await click([...hostElement.querySelectorAll('button')].find((button) => button.textContent.includes('Обновить')))
  await flush()

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
  assert.ok(hostElement.querySelector('.live-kpi'))
})

test('не подключено: отсутствие роута - состояние ошибки с подсказкой, а не пустой экран', async () => {
  const transport = { metrics: async () => { throw notConnected('metrics') } }
  const hostElement = await mount(React.createElement(MetricsScreen, { transport }))
  assert.ok(hostElement.textContent.includes('Инструмент «metrics» не подключён к панели'))
  assert.ok(hostElement.textContent.includes('У инструмента metrics нет роута панели'))
})
