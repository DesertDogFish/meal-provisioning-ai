/**
 * k5897 · improvements.jsx: разбор ответов четырёх роутов, формат чисел/эффекта,
 * четыре состояния S10 (loading/empty/error/data) и переходы экрана
 * «сигнал -> кандидаты -> инжект -> архив». node:test + happy-dom + react-dom/client;
 * JSX модуля грузится esbuild-хуком.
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
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { ToolError } = await import('../transport.js')
const {
  ImprovementsScreen, parseImprovementsSnapshot, parseCandidatesResponse, parseEffect,
  formatDate, formatNumber, formatSignalValue, formatCondition, formatEffect,
  summarize, isEmptyImprovements, tabCount, IMPROVEMENT_TABS,
} = await import('./improvements.jsx')
const descriptor = (await import('./improvements.jsx')).default

const NOW = '2026-12-19T10:00:00.000Z'
const EARLIER = '2026-12-18T10:00:00.000Z'

const SIGNAL_REWORK = {
  id: 'rework', title: 'Возвраты с ревью', unit: 'ratio', n: 4, value: 0.5, share: 0.5,
  trend: 'up', delta: 0.1, threshold: 0.2, minN: 2, repeatable: true, evidence: [1, 2],
}
const SIGNAL_IDLE = {
  id: 'spawn_idle', title: 'Простой слотов', unit: 'events', n: 0, value: null, share: null,
  trend: null, delta: null, threshold: 5, minN: 2, repeatable: false, evidence: [],
}

const SIGNALS = {
  ok: true,
  at: NOW,
  window: { since: '2026-12-12T10:00:00.000Z', until: NOW, previousSince: '2026-12-05T10:00:00.000Z' },
  signals: [SIGNAL_REWORK, SIGNAL_IDLE],
  suggested: [SIGNAL_REWORK],
  candidates: [{
    id: 11, signal: 'rework', observationId: 1, title: 'Возвраты с ревью',
    value: 0.5, n: 4, threshold: 0.2, status: 'open', evidence: [1, 2], createdAt: EARLIER, updatedAt: EARLIER,
  }],
  observations: [{
    id: 1, signal: 'rework', bucket: '2026-12-19T10',
    windowFrom: '2026-12-12T10:00:00.000Z', windowTo: NOW, n: 4, value: 0.5, share: 0.5,
    trend: 'up', unit: 'ratio', evidence: [1, 2], detail: {}, repeatable: true, createdAt: EARLIER,
  }],
}

const CONFIRMED = {
  id: 1, signal: 'rework', signalCandidateId: 11, title: 'Возвраты с ревью', metric: 'rework',
  direction: 'down', unit: 'ratio', baselineFrom: '2026-12-12T10:00:00.000Z', baselineTo: EARLIER,
  windowFrom: NOW, windowTo: '2026-12-26T10:00:00.000Z', path: 'inject', pathRef: 'inj-rework',
  status: 'confirmed', activatedAt: NOW, decidedAt: NOW, evidence: [1, 2],
  effect: {
    decision: 'confirmed', effect: 0.1, ci: [0.02, 0.2], relativePct: -12.5, pPositive: 0.97,
    nA: 4, nB: 5, reason: 'CI не пересекает 0 в пользу', at: NOW,
  },
  epitaph: null, archivedAt: null, createdAt: EARLIER, updatedAt: NOW,
}
const OPEN = {
  id: 2, signal: 'respawn', signalCandidateId: null, title: 'Переспавны агентов', metric: 'respawn',
  direction: 'down', unit: 'events', baselineFrom: null, baselineTo: null, windowFrom: null, windowTo: null,
  path: null, pathRef: null, status: 'open', activatedAt: null, decidedAt: null, evidence: [3],
  effect: {}, epitaph: null, archivedAt: null, createdAt: EARLIER, updatedAt: EARLIER,
}
const ARCHIVED = {
  id: 3, signal: 'test_failure', signalCandidateId: null, title: 'Провалы тестов', metric: 'test_failure',
  direction: 'down', unit: 'ratio', baselineFrom: '2026-12-12T10:00:00.000Z', baselineTo: EARLIER,
  windowFrom: NOW, windowTo: '2026-12-26T10:00:00.000Z', path: 'card', pathRef: 'k1',
  status: 'archived', activatedAt: NOW, decidedAt: NOW, evidence: [4],
  effect: {
    decision: 'reverted', effect: -0.05, ci: [-0.2, 0.1], relativePct: -3.2, pPositive: 0.4,
    nA: 4, nB: 4, reason: 'эффект не подтверждён', at: NOW,
  },
  epitaph: 'эффект не подтверждён: -3.2% CI [-0.2, 0.1] - откатить card k1',
  archivedAt: NOW, createdAt: EARLIER, updatedAt: NOW,
}

const COUNTS = { open: 1, confirmed: 1, archived: 1 }
const CANDIDATES = {
  ok: true, candidates: [CONFIRMED, OPEN, ARCHIVED], counts: COUNTS,
  paths: ['inject', 'card', 'practice'], statuses: ['open', 'active', 'confirmed', 'reverted', 'archived'],
}

const RULE_ACTIVE = {
  id: 'inj-rework', text: 'Правило: проверять возвраты до ready_for_accept',
  condition: { role: ['coder'] }, status: 'active', evidence: 'rework n=4', score: 2.5, reason: '',
  core: false, includedAt: EARLIER, effectAt: null, createdAt: EARLIER, updatedAt: EARLIER,
}
const RULE_PAUSED = {
  id: 'inj-paused', text: 'Вытесненное правило', condition: { type: ['bug'] }, status: 'paused',
  evidence: 'x', score: 0.5, reason: 'вытеснено бюджетом', core: false,
  includedAt: null, effectAt: null, createdAt: EARLIER, updatedAt: EARLIER,
}
const RULE_ARCHIVED = {
  id: 'inj-old', text: 'Старое правило', condition: {}, status: 'archived', evidence: 'old',
  score: 0, reason: 'нет эффекта за окно', core: false,
  includedAt: null, effectAt: null, createdAt: EARLIER, updatedAt: EARLIER,
}

const INJECT = {
  ok: true, at: NOW,
  budget: {
    limitKb: 8, limitBlocks: 10, blocks: 3, usedKb: 2.5, pct: 31, warn: false,
    activeCount: 1, excludedCount: 1, pausedCount: 1, archivedCount: 1,
    excluded: [{ id: 'inj-old', score: 0.2, bytes: 40, reason: 'бюджет', replaceCandidate: false }],
    paused: [{ id: 'inj-paused', reason: 'вытеснено' }], candidates: [],
  },
  rules: [RULE_ACTIVE, RULE_PAUSED, RULE_ARCHIVED],
  injections: [CONFIRMED],
  counts: COUNTS,
}

const ARCHIVE = {
  ok: true, improvements: [ARCHIVED], injectRules: [RULE_ARCHIVED], counts: COUNTS,
}

const EMPTY = {
  signals: { ...SIGNALS, signals: [SIGNAL_IDLE], suggested: [], candidates: [], observations: [] },
  candidates: { ...CANDIDATES, candidates: [], counts: {} },
  inject: { ...INJECT, budget: { ...INJECT.budget, blocks: 0, activeCount: 0, excludedCount: 0, pausedCount: 0, archivedCount: 0, excluded: [], paused: [] }, rules: [], injections: [], counts: {} },
  archive: { ...ARCHIVE, improvements: [], injectRules: [], counts: {} },
}

/** Фейковый транспорт: фиксирует фильтры кандидатов, умеет падать и фильтровать ответ. */
function fakeTransport({ signals = SIGNALS, candidates = CANDIDATES, inject = INJECT, archive = ARCHIVE, fail = {}, filterCandidates = null } = {}) {
  const calls = { signals: 0, candidates: [], inject: 0, archive: 0 }
  const transport = {
    improvementSignals: async () => {
      calls.signals += 1
      if (fail.signals) throw fail.signals
      return structuredClone(signals)
    },
    improvementCandidates: async (params = {}) => {
      calls.candidates.push(params)
      if (fail.candidates) throw fail.candidates
      if (filterCandidates) return structuredClone(filterCandidates(params, candidates))
      return structuredClone(candidates)
    },
    improvementInject: async () => {
      calls.inject += 1
      if (fail.inject) throw fail.inject
      return structuredClone(inject)
    },
    improvementArchive: async () => {
      calls.archive += 1
      if (fail.archive) throw fail.archive
      return structuredClone(archive)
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

async function flush() {
  await act(async () => {})
}

async function click(element) {
  await act(async () => { element.click() })
}

/** Значение select как у пользователя: нативный сеттер + change. */
async function setValue(element, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

test('экран: дескриптор маршрута /improvements и вкладки', () => {
  assert.equal(descriptor.path, '/improvements')
  assert.equal(descriptor.label, 'Улучшения')
  assert.equal(descriptor.Component, ImprovementsScreen)
  assert.deepEqual(Object.keys(descriptor).sort(), ['Component', 'label', 'path'])
  assert.deepEqual(IMPROVEMENT_TABS.map((tab) => tab.id), ['signals', 'candidates', 'inject', 'archive'])
})

test('разбор ответов: битый конверт - MALFORMED, пустые списки не выдумывают данные', () => {
  const snapshot = parseImprovementsSnapshot({ signals: SIGNALS, candidates: CANDIDATES, inject: INJECT, archive: ARCHIVE })
  assert.equal(snapshot.signals.signals[0].value, 0.5)
  assert.equal(snapshot.signals.candidates[0].id, 11)
  assert.equal(snapshot.candidates.candidates[0].path, 'inject')
  assert.equal(snapshot.candidates.candidates[0].effect.decision, 'confirmed')
  assert.equal(snapshot.inject.budget.blocks, 3)
  assert.equal(snapshot.inject.rules[0].condition.role[0], 'coder')
  assert.equal(snapshot.archive.improvements[0].epitaph.includes('откатить card k1'), true)

  assert.throws(() => parseImprovementsSnapshot({ signals: null, candidates: CANDIDATES, inject: INJECT, archive: ARCHIVE }),
    (error) => error instanceof ToolError && error.code === 'MALFORMED')
  assert.throws(() => parseCandidatesResponse({ candidates: 'нет' }),
    (error) => error instanceof ToolError && error.code === 'MALFORMED')
  assert.equal(parseEffect(null), null)
  assert.equal(parseEffect({}), null)
  assert.equal(parseEffect({ decision: 'confirmed', effect: 'x' }).effect, null)
})

test('формат: числа, даты, условие и эффект не зависят от локали', () => {
  assert.equal(formatNumber(null), '—')
  assert.equal(formatNumber(2), '2')
  assert.equal(formatNumber(3.256), '3.26')
  assert.equal(formatDate(NOW), '2026-12-19 10:00 UTC')
  assert.equal(formatDate(null), '—')
  assert.equal(formatSignalValue(SIGNAL_REWORK), '0.5 ratio')
  assert.equal(formatSignalValue(SIGNAL_IDLE), 'нет данных')
  assert.equal(formatCondition({ role: ['coder'], tags: [] }), 'role=coder')
  assert.equal(formatCondition({}), 'все карточки')
  assert.equal(formatEffect(null), 'эффект не записан')
  assert.equal(formatEffect(CONFIRMED.effect), 'подтверждён · эффект 0.1 · CI [0.02; 0.2] · -12.5% · n 4/5')
  assert.equal(formatEffect({ decision: 'extend', effect: null, ci: null, relativePct: null, nA: 0, nB: 0 }), 'наблюдение')
})

test('сводка, пустота и счётчики вкладок считаются по данным', () => {
  const data = parseImprovementsSnapshot({ signals: SIGNALS, candidates: CANDIDATES, inject: INJECT, archive: ARCHIVE })
  assert.deepEqual(summarize(data), {
    live: 1, confirmed: 1, archived: 1, injectBlocks: 3, injectLimitBlocks: 10,
    injectWarn: false, repeatableSignals: 1,
  })
  assert.equal(isEmptyImprovements(data), false)
  const empty = parseImprovementsSnapshot(EMPTY)
  assert.equal(isEmptyImprovements(empty), true)
  assert.equal(isEmptyImprovements(null), true)
  assert.deepEqual(IMPROVEMENT_TABS.map((tab) => tabCount(data, tab.id)), [1, 3, 1, 2])
})

test('экран: загрузка показывает скелетон S10 до ответа транспорта', async () => {
  const pending = { improvementSignals: () => new Promise(() => {}), improvementCandidates: () => new Promise(() => {}), improvementInject: () => new Promise(() => {}), improvementArchive: () => new Promise(() => {}) }
  const hostElement = await mount(React.createElement(ImprovementsScreen, { transport: pending }))
  assert.ok(hostElement.querySelector('.imp-state .state-skeleton'))
  assert.equal(hostElement.querySelector('.imp-head h1').textContent, 'Улучшения')
})

test('экран: реальные данные, переходы сигнал→инжект и сигнал→кандидаты, фильтр статуса', async () => {
  const { transport, calls } = fakeTransport({
    filterCandidates: (params, base) => {
      const list = params.status ? base.candidates.filter((row) => row.status === params.status) : base.candidates
      return { ...base, candidates: list }
    },
  })
  const hostElement = await mount(React.createElement(ImprovementsScreen, { transport }))
  await flush()

  // Данные: сводка и таблица сигналов с числами store.
  assert.ok(hostElement.querySelector('.imp-summary').textContent.includes('в работе 1'))
  assert.ok(hostElement.querySelector('.imp-summary').textContent.includes('подтверждено 1'))
  assert.ok(hostElement.querySelector('.imp-summary').textContent.includes('в архиве 1'))
  assert.deepEqual(calls.candidates, [{}])
  const rows = [...hostElement.querySelectorAll('.imp-table tbody tr')]
  assert.equal(rows.length, 2)
  const reworkRow = hostElement.querySelector('tr[data-signal="rework"]')
  assert.ok(reworkRow.className.includes('is-repeatable'))
  assert.ok(reworkRow.textContent.includes('Возвраты с ревью'))
  assert.ok(reworkRow.textContent.includes('0.5 ratio'))
  assert.ok(reworkRow.textContent.includes('up (+0.1)'))
  assert.ok(reworkRow.textContent.includes('Кандидаты · #11'))
  assert.ok(hostElement.querySelector('tr[data-signal="spawn_idle"]').textContent.includes('нет данных'))

  // Переход из сигнала в инжект: вкладка inject, правило подсвечено, эффект и бюджет видны.
  await click(reworkRow.querySelector('[data-action="signal-inject"]'))
  assert.equal(hostElement.querySelector('.imp-tab.is-active').getAttribute('data-tab'), 'inject')
  const rule = hostElement.querySelector('[data-rule="inj-rework"]')
  assert.ok(rule)
  assert.equal(rule.getAttribute('data-highlighted'), 'true')
  assert.ok(rule.textContent.includes('Правило: проверять возвраты до ready_for_accept'))
  assert.ok(rule.textContent.includes('score 2.5'))
  assert.ok(hostElement.textContent.includes('2.5 / 8 КБ'))
  assert.ok(hostElement.textContent.includes('3 / 10 блоков'))
  assert.ok(hostElement.textContent.includes('Улучшения на пути «инжект» (1)'))
  assert.ok(hostElement.textContent.includes('подтверждён · эффект 0.1'))
  assert.ok(hostElement.querySelector('[data-rule="inj-paused"]'))

  // Сигнал -> кандидаты: фильтр по сигналу и одна карточка.
  await click(hostElement.querySelector('[data-tab="signals"]'))
  await click(hostElement.querySelector('tr[data-signal="rework"] [data-action="signal-candidates"]'))
  assert.equal(hostElement.querySelector('.imp-tab.is-active').getAttribute('data-tab'), 'candidates')
  assert.equal(hostElement.querySelector('.imp-chip[data-filter-signal="rework"]').textContent.includes('сигнал: rework'), true)
  assert.deepEqual([...hostElement.querySelectorAll('.imp-card[data-candidate]')].map((node) => node.getAttribute('data-candidate')), ['1'])

  // Снятие фильтра сигнала возвращает всех кандидатов.
  await click(hostElement.querySelector('.imp-chip-x'))
  assert.deepEqual([...hostElement.querySelectorAll('.imp-card[data-candidate]')].map((node) => node.getAttribute('data-candidate')), ['1', '2', '3'])
  const card1 = hostElement.querySelector('.imp-card[data-candidate="1"]')
  assert.ok(card1.textContent.includes('инжект: inj-rework'))
  assert.ok(card1.querySelector('[data-action="candidate-inject"]'))

  // Фильтр по статусу перезапрашивает только кандидатов и показывает архивную карточку.
  const before = { signals: calls.signals, inject: calls.inject, archive: calls.archive }
  await setValue(hostElement.querySelector('select[aria-label="Фильтр по статусу"]'), 'archived')
  await flush()
  assert.deepEqual(calls.candidates.at(-1), { status: 'archived' })
  assert.equal(calls.signals, before.signals)
  assert.equal(calls.inject, before.inject)
  assert.equal(calls.archive, before.archive)
  assert.deepEqual([...hostElement.querySelectorAll('.imp-card[data-candidate]')].map((node) => node.getAttribute('data-candidate')), ['3'])
  assert.ok(hostElement.textContent.includes('откатить card k1'))
  assert.ok(hostElement.querySelector('.imp-card[data-candidate="3"] a.imp-link').getAttribute('href') === '#/card/k1')

  // Вкладка архива: архивный кандидат и архивное правило инжекта.
  await click(hostElement.querySelector('[data-tab="archive"]'))
  assert.ok(hostElement.textContent.includes('Архивные улучшения (1)'))
  assert.ok(hostElement.textContent.includes('Эпитафия: эффект не подтверждён'))
  assert.ok(hostElement.querySelector('[data-rule="inj-old"]').textContent.includes('нет эффекта за окно'))
  assert.ok(hostElement.textContent.includes('Архивные правила инжекта (1)'))
})

test('экран: пустой store показывает пустое состояние S10, а не выдуманные строки', async () => {
  const { transport } = fakeTransport({
    signals: EMPTY.signals, candidates: EMPTY.candidates, inject: EMPTY.inject, archive: EMPTY.archive,
  })
  const hostElement = await mount(React.createElement(ImprovementsScreen, { transport }))
  await flush()
  assert.equal(hostElement.querySelector('.imp-table'), null)
  assert.ok(hostElement.querySelector('.imp-state .state-title').textContent.includes('Данных петли улучшения пока нет'))
  assert.ok(hostElement.textContent.includes('Сигналы появятся'))
})

test('экран: ошибка транспорта показывает причину и повтор возвращает данные', async () => {
  const fail = { signals: new ToolError('HTTP_500', 'Панель оркестратора ответила HTTP 500') }
  const { transport, calls } = fakeTransport({ fail })
  const hostElement = await mount(React.createElement(ImprovementsScreen, { transport }))
  await flush()
  assert.ok(hostElement.textContent.includes('Панель оркестратора ответила HTTP 500'))
  assert.ok(hostElement.querySelector('.state-body .btn-primary'))
  assert.equal(hostElement.querySelector('.imp-table'), null)

  fail.signals = null
  await click(hostElement.querySelector('.state-body .btn-primary'))
  await flush()
  assert.equal(calls.signals, 2)
  assert.ok(hostElement.querySelector('.imp-table'))
  assert.equal(hostElement.querySelectorAll('.imp-table tbody tr').length, 2)
})
