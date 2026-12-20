/**
 * 5A.11 · experiments.jsx: чистые расчёты петли, разбор ответов транспорта,
 * экран S4 и форма S6 на фикстурах; состояния S10 - loading/empty/error/offline
 * и честное «не подключено». node:test + happy-dom + react-dom/client;
 * JSX модуля грузится esbuild-хуком (как metrics.test.mjs).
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
const experimentsModule = await import('./experiments.jsx')
const {
  EXPERIMENT_LEVERS,
  DEFAULT_EXPERIMENTS_SETTINGS,
  ExperimentsScreen,
  ExperimentsSettingsScreen,
  leverOf,
  experimentProgress,
  errorBudgetShare,
  errorBudgetExceeded,
  formatPct,
  formatCi,
  formatDay,
  validateExperimentsSettings,
  hasSettingsErrors,
  settingsEqual,
  summarizeDecisions,
  parseOverview,
  parseReport,
  parseSettings,
  settingsChanges,
  dedupeById,
  actionErrorText,
  routes,
} = experimentsModule
const descriptor = experimentsModule.default

/* ---------- фикстуры контрактов ---------- */

const RUNNING = {
  id: 'exp17',
  ruleId: 'agents.maxSessionMinutes',
  flagKey: 'agents.maxSessionMinutes',
  status: 'running',
  startedAt: '2026-12-12T09:00:00Z',
  endedAt: null,
  decisionRule: {
    metric: 'total_min, падения', direction: 'down', thresholdPct: 10,
    nStopCards: 15, nStopEvents: 50, armValues: { A: '60', B: '45' }, owner: 'lead',
  },
  evaluation: { effectPct: -24, ciPct: [-41, -6], pPositive: 0.97, nA: 6, nB: 7, eventsA: 22, eventsB: 24 },
  decision: null,
  decisionReason: null,
  stopReason: null,
}

const RUNNING_2 = {
  ...RUNNING,
  id: 'exp18',
  ruleId: 'review.wipLimit',
  evaluation: { effectPct: -8, ciPct: [-19, 4], pPositive: 0.71, nA: 5, nB: 6, eventsA: 19, eventsB: 21 },
}

const ADOPTED = {
  ...RUNNING,
  id: 'exp15',
  ruleId: 'brief.injectLimit',
  status: 'adopted',
  decision: 'adopt',
  decisionReason: 'CI не пересекает 0',
  evaluation: { effectPct: -6, ciPct: [-12, -1], pPositive: 0.99, nA: 15, nB: 16, eventsA: 51, eventsB: 52 },
}

const REVERTED = {
  ...RUNNING,
  id: 'exp12',
  ruleId: 'review.wipLimit',
  status: 'reverted',
  decision: 'revert',
  decisionReason: 'CI пересекает 0',
}

const HISTORY = [
  { id: 2, at: '2026-12-15T10:00:00Z', expId: 'exp18', kind: 'start', actor: 'lead', text: 'Эксперимент exp18 запущен' },
  { id: 1, at: '2026-12-12T09:00:00Z', expId: 'exp17', kind: 'start', actor: 'lead', text: 'Эксперимент exp17 запущен' },
]

const OVERVIEW = {
  ok: true,
  experiments: [RUNNING, RUNNING_2, ADOPTED, REVERTED],
  history: HISTORY,
  errorBudget: { red: 5, windowCards: 20, thresholdPct: 20 },
}

const EMPTY_OVERVIEW = { ok: true, experiments: [], history: [], errorBudget: { red: 0, windowCards: 0, thresholdPct: 20 } }

const REPORT = {
  ok: true,
  records: [
    { id: 'exp21', ruleId: 'done.limit', decision: 'set_aside', effectPct: -2, ci: [-7, 4], nCards: 20, stoppedAt: '2026-12-17T09:00:00Z' },
    { id: 'exp20', ruleId: 'pool.maxWorkers', decision: 'adopt', effectPct: 4, ci: [-2, 9], nCards: 18, stoppedAt: '2026-12-16T11:00:00Z' },
    { id: 'exp15', ruleId: 'brief.injectLimit', decision: 'adopt', effectPct: -6, ci: [-12, -1], nCards: 15, stoppedAt: '2026-12-14T18:00:00Z' },
    { id: 'exp22', ruleId: 'integrate.preCheck', decision: 'extend', effectPct: 1, ci: [-3, 5], nCards: 10, stoppedAt: '2026-12-13T12:00:00Z' },
    { id: 'exp12', ruleId: 'review.wipLimit', decision: 'revert', effectPct: 3, ci: [-4, 10], nCards: 15, stoppedAt: '2026-12-12T15:00:00Z' },
    { id: 'exp18', ruleId: 'review.wipLimit', decision: 'extend', effectPct: -8, ci: [-19, 4], nCards: 12, stoppedAt: null },
  ],
}

const SETTINGS = {
  ok: true,
  settings: {
    experiments: {
      painWeights: { t_code: 1, t_review: 0.5, error: 0.9, flow_efficiency: 0.3 },
      maxConcurrent: 3,
      nStopCards: 20,
      nStopEvents: 60,
      killCriterion: 0.35,
      calibrationWindow: 25,
    },
    automation: { errorBudgetMaxRedPct: 25 },
  },
}

/* ---------- фейковый транспорт ---------- */

/**
 * Транспорт панели без сети: call отвечает фикстурами по имени роута.
 * fail(tool, callNumber) -> Error | null решает, какой вызов упадёт.
 */
function fakeTransport({ overview = OVERVIEW, report = REPORT, settings = SETTINGS, fail = () => null, onChange } = {}) {
  const calls = []
  const counts = new Map()
  const transport = {
    call: async (tool, args) => {
      calls.push({ tool, args })
      const count = (counts.get(tool) ?? 0) + 1
      counts.set(tool, count)
      const failure = fail(tool, count)
      if (failure) throw failure
      if (tool === 'experimentList') return structuredClone(overview)
      if (tool === 'experimentReport') return structuredClone(report)
      if (tool === 'settings') return structuredClone(settings)
      if (tool === 'settingsChange') {
        onChange?.(args)
        return { ok: true }
      }
      if (tool === 'experimentStart' || tool === 'experimentStop') return structuredClone(overview.experiments[0])
      throw notConnected(tool)
    },
  }
  return { transport, calls }
}

/* ---------- монтирование ---------- */

let root = null
let host = null

async function mount(element) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => { root.render(element) })
  return host
}

async function flush() {
  await act(async () => {})
}

async function click(element) {
  await act(async () => { element.click() })
}

/** Значение поля как у пользователя: нативный сеттер плюс input/change - React это видит. */
async function changeValue(element, value) {
  const view = element.ownerDocument.defaultView
  const proto = element.tagName === 'SELECT' ? view.HTMLSelectElement.prototype : view.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value)
  await act(async () => {
    element.dispatchEvent(new view.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

function buttonByText(hostElement, text) {
  return [...hostElement.querySelectorAll('button')].find((button) => button.textContent.includes(text))
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

/* ---------- дескрипторы ---------- */

test('дескрипторы: подраздел метрик и подраздел настроек в routes', () => {
  assert.equal(descriptor.path, '/metrics/experiments')
  assert.equal(descriptor.label, 'Эксперименты')
  assert.equal(descriptor.Component, ExperimentsScreen)
  assert.deepEqual(routes.map((route) => route.path), ['/metrics/experiments', '/settings/experiments'])
  assert.equal(routes[1].Component, ExperimentsSettingsScreen)
  assert.deepEqual(Object.keys(descriptor).sort(), ['Component', 'label', 'path', 'routes'])
})

/* ---------- формат ---------- */

test('формат: проценты со знаком, CI и короткая дата; отсутствие - прочерк', () => {
  assert.equal(formatPct(-24), '−24%')
  assert.equal(formatPct(4), '+4%')
  assert.equal(formatPct(0), '0%')
  assert.equal(formatPct(null), '—')
  assert.equal(formatPct(Number.NaN), '—')
  assert.equal(formatCi([-41, -6]), 'CI [−41%, −6%]')
  assert.equal(formatCi([null, 3]), 'CI [—, +3%]')
  assert.equal(formatCi(null), 'CI [—, —]')
  assert.equal(formatDay('2026-12-12T09:00:00Z'), '12.12')
  assert.equal(formatDay(''), '—')
})

/* ---------- расчёты ---------- */

test('прогресс рук: минимум из двух рук, проценты в 0..100, n_stop по любому счётчику', () => {
  const progress = experimentProgress(RUNNING)
  assert.deepEqual(progress, { cards: 6, events: 22, cardsPct: 40, eventsPct: 44, reached: false })

  const reached = experimentProgress({
    ...RUNNING,
    evaluation: { ...RUNNING.evaluation, nA: 20, nB: 15, eventsA: 10, eventsB: 12 },
  })
  assert.equal(reached.cards, 15)
  assert.equal(reached.cardsPct, 100)
  assert.equal(reached.reached, true)

  const noEvaluation = experimentProgress({ ...RUNNING, evaluation: null })
  assert.deepEqual(noEvaluation, { cards: 0, events: 0, cardsPct: 0, eventsPct: 0, reached: false })

  const zeroStop = experimentProgress({
    ...RUNNING,
    decisionRule: { ...RUNNING.decisionRule, nStopCards: 0, nStopEvents: 0 },
  })
  assert.equal(zeroStop.cardsPct, 100)
  assert.equal(zeroStop.reached, false)
})

test('бюджет ошибок: доля красных и превышение порога; пустое окно - 0%', () => {
  assert.equal(errorBudgetShare({ red: 5, windowCards: 20, thresholdPct: 20 }), 25)
  assert.equal(errorBudgetExceeded({ red: 5, windowCards: 20, thresholdPct: 20 }), true)
  assert.equal(errorBudgetExceeded({ red: 5, windowCards: 20, thresholdPct: 30 }), false)
  assert.equal(errorBudgetShare({ red: 3, windowCards: 0, thresholdPct: 20 }), 0)
  assert.equal(errorBudgetExceeded({ red: 3, windowCards: 0, thresholdPct: 0 }), false)
})

test('сводка решений: продление считается только завершённым, средний эффект - по принятым', () => {
  const rows = parseReport(REPORT).records
  assert.deepEqual(summarizeDecisions(rows), { adopted: 2, reverted: 1, extended: 1, avgEffect: -1 })
  // инструмент прислал свою сводку - она главнее пересчёта
  assert.deepEqual(parseReport({ ...REPORT, summary: { adopted: 9, reverted: 0, extended: 0, avgEffect: 2.5 } }).summary, {
    adopted: 9, reverted: 0, extended: 0, avgEffect: 2.5,
  })
})

/* ---------- разбор ответов ---------- */

test('обзор: эксперименты, журнал и бюджет; битый конверт - MALFORMED, а не пустой экран', () => {
  const overview = parseOverview(OVERVIEW)
  assert.equal(overview.experiments.length, 4)
  assert.equal(overview.experiments[0].id, 'exp17')
  assert.deepEqual(overview.errorBudget, { red: 5, windowCards: 20, thresholdPct: 20 })
  assert.deepEqual(overview.history.map((entry) => entry.kind), ['start', 'start'])

  const minimal = parseOverview({ experiments: [] })
  assert.deepEqual(minimal.history, [])
  assert.deepEqual(minimal.errorBudget, { red: 0, windowCards: 0, thresholdPct: 20 })

  assert.throws(() => parseOverview(null), (error) => error instanceof ToolError && error.code === 'MALFORMED')
  assert.throws(() => parseOverview({}), /без списка экспериментов/)
  assert.throws(() => parseOverview({ experiments: [{ id: 'exp1' }] }), /нет ruleId/)
  assert.throws(() => parseOverview({ experiments: [{ id: 'exp1', ruleId: 'x', status: 'unknown' }] }), /неизвестный статус/)
})

test('журнал решений: битый ci или решение - MALFORMED', () => {
  assert.throws(() => parseReport({ records: [{ id: 'e', ruleId: 'r', decision: 'adopt', ci: [1] }] }), /ci строки/)
  assert.throws(() => parseReport({ records: [{ id: 'e', ruleId: 'r', decision: 'nope' }] }), /неизвестное решение/)
  assert.throws(() => parseReport({}), /без строк журнала/)
})

/* ---------- настройки ---------- */

test('настройки: реестр -> модель формы (kill-критерий доля -> процент), пропуски - по умолчанию', () => {
  const model = parseSettings(SETTINGS)
  assert.equal(model.maxConcurrent, 3)
  assert.equal(model.nStopCards, 20)
  assert.equal(model.nStopEvents, 60)
  assert.equal(model.killCriterionPct, 35)
  assert.equal(model.calibrationWindowCards, 25)
  assert.equal(model.errorBudgetThresholdPct, 25)
  assert.deepEqual(model.painWeights, { t_code: 1, t_review: 0.5, error: 0.9, flow_efficiency: 0.3 })

  const defaults = parseSettings({ settings: {} })
  assert.deepEqual(defaults, { ...DEFAULT_EXPERIMENTS_SETTINGS, painWeights: { ...DEFAULT_EXPERIMENTS_SETTINGS.painWeights } })
  assert.throws(() => parseSettings({}), /нет дерева settings/)
  assert.throws(() => parseSettings(null), /не объект/)
})

test('запись настроек: только изменённые поля, по одному ключу, с обратным масштабом', () => {
  const baseline = parseSettings(SETTINGS)
  assert.deepEqual(settingsChanges(baseline, baseline), [])

  const model = {
    ...baseline,
    maxConcurrent: 4,
    killCriterionPct: 50,
    painWeights: { ...baseline.painWeights, error: 1 },
  }
  assert.deepEqual(settingsChanges(model, baseline), [
    { key: 'experiments.painWeights', value: { t_code: 1, t_review: 0.5, error: 1, flow_efficiency: 0.3 } },
    { key: 'experiments.maxConcurrent', value: 4 },
    { key: 'experiments.killCriterion', value: 0.5 },
  ])
})

test('валидация S6: n_stop §15.3, границы чисел, веса; равенство полей', () => {
  const valid = parseSettings(SETTINGS)
  assert.equal(hasSettingsErrors(validateExperimentsSettings(valid)), false)

  const smallStop = validateExperimentsSettings({ ...valid, nStopCards: 5, nStopEvents: 10 })
  assert.match(smallStop.nStopCards, /§15.3: не меньше 15 карточек или 50 событий/)

  const bad = validateExperimentsSettings({ ...valid, maxConcurrent: 0, killCriterionPct: 120, calibrationWindowCards: -1 })
  assert.equal(bad.maxConcurrent, 'Целое от 1 до 10')
  assert.equal(bad.killCriterionPct, 'Процент от 0 до 100')
  assert.equal(bad.calibrationWindowCards, 'Целое ≥ 0 (0 — вся история)')

  // k5924: 0 - штатное «вся история», не ошибка валидации и не подмена дефолтом 180.
  assert.equal(validateExperimentsSettings({ ...valid, calibrationWindowCards: 0 }).calibrationWindowCards, undefined)
  const allHistory = parseSettings({ ok: true, settings: { experiments: { calibrationWindow: 0 } } })
  assert.equal(allHistory.calibrationWindowCards, 0)
  assert.deepEqual(settingsChanges({ ...valid, calibrationWindowCards: 0 }, { ...valid, calibrationWindowCards: 180 }), [
    { key: 'experiments.calibrationWindow', value: 0 },
  ])

  const noWeight = validateExperimentsSettings({ ...valid, painWeights: { t_code: 0, t_review: 0, error: 0, flow_efficiency: 0 } })
  assert.equal(noWeight['painWeights.t_code'], 'Хотя бы один вес больше нуля')

  assert.equal(settingsEqual(valid, parseSettings(SETTINGS)), true)
  assert.equal(settingsEqual(valid, { ...valid, nStopCards: 21 }), false)
})

/* ---------- экран S4 ---------- */

test('экран: шапка, идущие карточки с прогрессом, бюджет ошибок и последние решения', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))

  assert.equal(hostElement.querySelector('.exp-head h2').textContent, 'Эксперименты')
  assert.equal(hostElement.querySelector('.exp-count').textContent, '2 идут')

  const cards = [...hostElement.querySelectorAll('.exp-grid .exp-card')]
  assert.equal(cards.length, 3)
  assert.equal(cards[0].getAttribute('aria-label'), 'Эксперимент exp17: agents.maxSessionMinutes')
  assert.equal(cards[0].querySelector('.exp-effect-value').textContent, '−24%')
  assert.equal(cards[0].querySelector('.exp-ci').textContent, 'CI [−41%, −6%]')
  assert.deepEqual(
    [...cards[0].querySelectorAll('[role="progressbar"]')].map((bar) => bar.getAttribute('aria-valuenow')),
    ['40', '44'],
  )

  const budget = cards[2]
  assert.equal(budget.querySelector('.exp-budget').textContent, '5/ 20 · 25% при пороге 20%')
  assert.ok(budget.textContent.includes('порог превышен'))

  const decisions = [...hostElement.querySelectorAll('.exp-decision')]
  assert.equal(decisions.length, 2)
  assert.ok(decisions[0].textContent.includes('brief.injectLimit - принят −6% CI [−12%, −1%] · решение adopt'))
  assert.ok(decisions[1].classList.contains('is-reverted'))

  // история экспериментов спрятана до кнопки
  assert.equal(hostElement.querySelector('.exp-history'), null)
})

test('история экспериментов: кнопка раскрывает журнал обзора', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))

  await click(buttonByText(hostElement, 'Посмотреть историю'))
  const items = [...hostElement.querySelectorAll('.exp-history li')]
  assert.equal(items.length, 2)
  assert.ok(items[0].textContent.includes('15.12'))
  assert.ok(items[0].textContent.includes('start'))
})

test('форма запуска: рычаг по умолчанию уходит в experimentStart, успех закрывает форму', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))

  await click(buttonByText(hostElement, 'Запустить эксперимент'))
  const form = hostElement.querySelector('form.exp-start')
  assert.ok(form)
  assert.equal(form.getAttribute('aria-label'), 'Запустить эксперимент')
  assert.ok(form.textContent.includes('правило: ' + leverOf(EXPERIMENT_LEVERS[0].key).rule))

  await click(buttonByText(form, 'Запустить'))
  const startCall = calls.find((call) => call.tool === 'experimentStart')
  assert.deepEqual(startCall.args, { ruleId: 'agents.maxSessionMinutes' })
  assert.equal(hostElement.querySelector('form.exp-start'), null)
})

test('форма остановки: причина обязательна, затем experimentStop с id и причиной', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))

  await click(buttonByText(hostElement.querySelector('.exp-card'), 'Остановить'))
  const form = hostElement.querySelector('form.exp-stop')
  assert.ok(form)
  const submit = [...form.querySelectorAll('button')].find((button) => button.textContent.includes('Остановить эксперимент'))
  assert.equal(submit.disabled, true)

  await changeValue(form.querySelector('input'), 'провайдер деградировал')
  assert.equal(submit.disabled, false)
  await click(submit)

  const stopCall = calls.find((call) => call.tool === 'experimentStop')
  assert.deepEqual(stopCall.args, { id: 'exp17', reason: 'провайдер деградировал' })
})

test('история решений: таблица, сводка, фильтр по решению', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))

  const card = hostElement.querySelector('.exp-history-card')
  assert.equal(card.getAttribute('aria-label'), 'История решений')
  assert.ok(card.textContent.includes('средний эффект принятых'))
  assert.equal(card.querySelector('.exp-history-kpi strong').textContent, '−1%')
  assert.equal(card.querySelectorAll('tbody tr').length, 6)
  assert.equal(card.querySelector('.exp-history-count').textContent, '6 из 6')

  await changeValue(card.querySelector('select'), 'revert')
  assert.equal(card.querySelectorAll('tbody tr').length, 1)
  assert.equal(card.querySelector('.exp-history-count').textContent, '1 из 6')
  assert.equal(card.querySelector('tbody tr .exp-history-chip').textContent, 'откачен')
})

test('дубли по id: повтор ответа сервера не размножает карточки', () => {
  const deduped = dedupeById([{ id: 'a', n: 1 }, { id: 'b', n: 2 }, { id: 'a', n: 3 }])
  assert.deepEqual(deduped, [{ id: 'a', n: 3 }, { id: 'b', n: 2 }])
})

/* ---------- состояния S10 экрана S4 ---------- */

test('loading: скелетон списка до ответа транспорта', async () => {
  const transport = { call: () => new Promise(() => {}) }
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))
  const skeleton = hostElement.querySelector('.exp-states [role="status"][aria-busy="true"]')
  assert.ok(skeleton)
  assert.equal(hostElement.querySelector('.exp-card'), null)
})

test('empty: пустой обзор - сообщение вместо сетки', async () => {
  const { transport } = fakeTransport({ overview: EMPTY_OVERVIEW })
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))
  assert.ok(hostElement.textContent.includes('Экспериментов нет'))
  assert.equal(hostElement.querySelector('.exp-card'), null)
  assert.equal(hostElement.querySelector('.exp-count').textContent, '0 идут')
})

test('error: причина и «Повторить», повтор загружает данные', async () => {
  const { transport } = fakeTransport({
    fail: (tool, call) => (tool === 'experimentList' && call === 1 ? new ToolError('INTERNAL', 'store экспериментов недоступен') : null),
  })
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))
  assert.ok(hostElement.textContent.includes('store экспериментов недоступен'))

  await click(buttonByText(hostElement, 'Повторить'))
  await flush()
  assert.ok(hostElement.querySelector('.exp-card'))
})

test('offline: сбой после загрузки оставляет последний снимок под полосой', async () => {
  const { transport } = fakeTransport({
    fail: (tool, call) => (tool === 'experimentList' && call > 1 ? new ToolError('OFFLINE', 'Нет связи с панелью оркестратора') : null),
  })
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))
  assert.ok(hostElement.querySelector('.exp-card'))

  await click(buttonByText(hostElement, 'Запустить эксперимент'))
  await click(buttonByText(hostElement.querySelector('form.exp-start'), 'Запустить'))
  await flush()

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
  assert.ok(hostElement.querySelector('.exp-card'))
})

test('не подключено: отсутствие роута - состояние ошибки с подсказкой, а не пустой экран', async () => {
  const transport = { call: async (tool) => { throw notConnected(tool) } }
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))
  assert.ok(hostElement.textContent.includes('Инструмент «experimentList» не подключён к панели'))
  assert.ok(hostElement.textContent.includes('У experiment-инструмента нет роута панели'))
  assert.ok(hostElement.querySelector('.exp-history-card').textContent.includes('Инструмент «experimentReport» не подключён'))
})

test('ошибка действия: NOT_CONNECTED подписан «не подключено», а не общим отказом', async () => {
  const { transport } = fakeTransport({
    fail: (tool) => (tool === 'experimentStart' ? notConnected('experimentStart') : null),
  })
  const hostElement = await mount(React.createElement(ExperimentsScreen, { transport }))
  await click(buttonByText(hostElement, 'Запустить эксперимент'))
  await click(buttonByText(hostElement.querySelector('form.exp-start'), 'Запустить'))

  const alert = hostElement.querySelector('.calib-error[role="alert"]')
  assert.ok(alert)
  assert.ok(alert.textContent.includes('Действие не выполнено'))
  assert.ok(alert.textContent.includes('не подключено: Инструмент «experimentStart»'))
  assert.equal(actionErrorText(new Error('boom')), 'boom')
})

/* ---------- экран S6 ---------- */

test('настройки: поля формы из GET /settings, сохранение изменённого ключа и перечитывание', async () => {
  const changes = []
  const { transport, calls } = fakeTransport({ onChange: (args) => changes.push(args) })
  const hostElement = await mount(React.createElement(ExperimentsSettingsScreen, { transport }))

  assert.equal(hostElement.querySelector('.set-head h2').textContent, 'Эксперименты')
  assert.equal(hostElement.querySelectorAll('.exp-weights .field').length, 4)
  assert.equal(hostElement.querySelectorAll('.exp-fields .field').length, 6)
  assert.equal(hostElement.querySelector('#exp-concurrent').value, '3')
  assert.equal(hostElement.querySelector('#exp-kill').value, '35')

  const input = hostElement.querySelector('#exp-concurrent')
  await changeValue(input, '4')
  assert.ok(hostElement.textContent.includes('Есть несохранённые изменения'))

  const save = buttonByText(hostElement, 'Сохранить')
  assert.equal(save.disabled, false)
  await click(save)

  assert.deepEqual(changes, [{ key: 'experiments.maxConcurrent', value: 4 }])
  assert.equal(calls.filter((call) => call.tool === 'settings').length, 2)
  assert.ok(hostElement.textContent.includes('Сохранено'))
})

test('настройки: ошибка валидации блокирует Save и называет поле', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ExperimentsSettingsScreen, { transport }))

  await changeValue(hostElement.querySelector('#exp-concurrent'), '11')
  assert.ok(hostElement.querySelector('#exp-concurrent-error').textContent.includes('Целое от 1 до 10'))
  assert.equal(buttonByText(hostElement, 'Сохранить').disabled, true)
  assert.ok(hostElement.textContent.includes('Есть ошибки - Save заблокирован'))
})

test('настройки: запись без роута показывает «не подключено» и не теряет форму', async () => {
  const { transport } = fakeTransport({
    fail: (tool) => (tool === 'settingsChange' ? notConnected('settingsChange') : null),
  })
  const hostElement = await mount(React.createElement(ExperimentsSettingsScreen, { transport }))

  await changeValue(hostElement.querySelector('#exp-concurrent'), '4')
  await click(buttonByText(hostElement, 'Сохранить'))

  const alert = hostElement.querySelector('.exp-save-error[role="alert"]')
  assert.ok(alert)
  assert.ok(alert.textContent.includes('Не сохранено'))
  assert.ok(alert.textContent.includes('не подключено: Инструмент «settingsChange»'))
  assert.equal(hostElement.querySelector('#exp-concurrent').value, '4')
})
