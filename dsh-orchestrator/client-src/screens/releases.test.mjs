/**
 * 5A.4 · releases.jsx: чистые правила (разбор ответов, выбор релиза, KPI,
 * предупреждения, итоги действий), экран на фейковом транспорте release-роутов
 * и состояния S10 (loading/empty/error/offline/не подключено).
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
const { ToolError, notConnected } = await import('../transport.js')
const {
  ReleasesScreen, RELEASE_TOOLS, RELEASE_STATUSES, RELEASE_STATUS_LABELS,
  parseRelease, parseReleaseList, parseReleaseDetail, parseScopeResult, parseChecksResult,
  parsePushResult, parseReleaseResult, activeRelease, selectedRelease, releaseKpi,
  checksSummary, releaseWarnings, scopeCandidates, formatReleaseDate, plural,
  scopeNotice, checksNotice, pushNotice,
} = await import('./releases.jsx')
const descriptor = (await import('./releases.jsx')).default

/* ---------- фикстуры контракта ---------- */

function release(overrides = {}) {
  return {
    id: 'rel-18.12',
    name: '1.5.0',
    sourceBranch: 'dev',
    releaseBranch: 'release/rel-18.12',
    targetBranch: 'main',
    status: 'running',
    blocked: false,
    blockReason: null,
    scopeLockedAt: null,
    prUrl: null,
    createdAt: '2026-12-18T06:00:00Z',
    pushedAt: null,
    ...overrides,
  }
}

const RELEASES = [
  release(),
  release({
    id: 'rel-17.12', name: '1.4.0', status: 'done', scopeLockedAt: '2026-12-17T12:00:00Z',
    prUrl: 'https://example.test/pr/17', pushedAt: '2026-12-17T15:10:00Z',
  }),
  release({ id: 'rel-19.12', name: '1.6.0', status: 'preparing', releaseBranch: 'release/rel-19.12' }),
]

const CARDS = [
  { id: 'k5159', title: 'Панель: экран «Релизы»', columnId: 'in_progress', status: 'running' },
  { id: 'k5148', title: 'Панель: KPI релизов', columnId: 'review', status: 'waiting' },
]

const CHECKS = [
  { id: 1, name: 'vitest', ok: true, numbers: { passed: 2493, failed: 0 }, durationSec: 42, ts: '2026-12-18T07:00:00Z' },
  { id: 2, name: 'guard', ok: false, numbers: { problems: 2 }, durationSec: 7, ts: '2026-12-18T07:02:00Z' },
]

const BOARD = {
  columns: [
    { id: 'triage', title: 'Triage', position: 0 },
    { id: 'todo', title: 'Todo', position: 1 },
    { id: 'in_progress', title: 'In Progress', position: 2 },
  ],
  cards: [
    { id: 'k6001', title: 'Новая в Triage', columnId: 'triage' },
    { id: 'k6002', title: 'Готова в Todo', columnId: 'todo' },
    { id: 'k6003', title: 'Занята релизом', columnId: 'todo', release: 'rel-17.12' },
    { id: 'k6004', title: 'Уже в работе', columnId: 'in_progress' },
  ],
}

/**
 * Фейковый транспорт панели: call(tool) отвечает по release-контракту,
 * handlers переопределяют отдельный инструмент (Error - отказ, как у транспорта).
 */
function fakeTransport(options = {}) {
  const calls = []
  const releases = options.releases ?? RELEASES
  const transport = {
    board: async () => structuredClone(options.board ?? BOARD),
    call: async (tool, args = {}) => {
      calls.push({ tool, args })
      const handler = options.handlers?.[tool]
      if (handler) {
        const answer = handler(args, calls.filter((call) => call.tool === tool).length)
        if (answer instanceof Error) throw answer
        return structuredClone(answer)
      }
      if (tool === RELEASE_TOOLS.list) return { releases: structuredClone(releases) }
      if (tool === RELEASE_TOOLS.show) {
        const found = releases.find((item) => item.id === args.release) ?? releases[0]
        return {
          ...structuredClone(found),
          cards: structuredClone(options.cards ?? CARDS),
          checks: structuredClone(options.checks ?? CHECKS),
          scopeLocked: options.scopeLocked === undefined ? false : options.scopeLocked,
          scopeReason: options.scopeReason === undefined ? 'карточки ещё в работе' : options.scopeReason,
          active: options.active === undefined ? false : options.active,
        }
      }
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
  assert.ok(element, 'элемент для клика не найден')
  await act(async () => { element.click() })
}

async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

async function pressEscape() {
  await act(async () => {
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
}

const byText = (nodes, text) => [...nodes].find((node) => node.textContent.trim() === text)
const buttonByText = (container, text) => byText(container.querySelectorAll('button'), text)

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

/* ---------- контракт и правила ---------- */

test('экран: дескриптор маршрута /releases', () => {
  assert.equal(descriptor.path, '/releases')
  assert.equal(descriptor.label, 'Релизы')
  assert.equal(descriptor.Component, ReleasesScreen)
  assert.deepEqual(Object.keys(descriptor).sort(), ['Component', 'label', 'path'])
})

test('статусы релиза: словарь store и подписи', () => {
  assert.deepEqual([...RELEASE_STATUSES], ['preparing', 'running', 'blocked', 'pushing', 'done', 'cancelled'])
  assert.equal(RELEASE_STATUS_LABELS.pushing, 'пуш и ПР')
  assert.deepEqual(RELEASE_TOOLS, {
    list: 'releaseList', show: 'releaseShow', scope: 'releaseScope', checks: 'releaseChecks',
    push: 'releasePush', block: 'releaseBlock', unblock: 'releaseUnblock', cancel: 'releaseCancel',
  })
})

test('разбор релиза: поля store, неизвестный статус и мусор - MALFORMED', () => {
  const parsed = parseRelease(release({ blocked: true, blockReason: 'стабилизация' }))
  assert.deepEqual(
    [parsed.id, parsed.name, parsed.sourceBranch, parsed.releaseBranch, parsed.targetBranch, parsed.blocked, parsed.blockReason],
    ['rel-18.12', '1.5.0', 'dev', 'release/rel-18.12', 'main', true, 'стабилизация'],
  )
  assert.equal(parseRelease(release({ name: undefined })).name, 'rel-18.12')
  assert.throws(() => parseRelease({ ...release(), status: 'draft' }), /неизвестный статус/)
  assert.throws(() => parseRelease({ status: 'running' }), /нет id/)
  assert.throws(() => parseRelease(null), /не объект/)
  assert.throws(() => parseRelease({ ...release(), blocked: 'да' }), /blocked/)
})

test('список релизов: конверт и голый массив, повтор id - MALFORMED', () => {
  assert.deepEqual(parseReleaseList({ releases: RELEASES }).map((item) => item.id), ['rel-18.12', 'rel-17.12', 'rel-19.12'])
  assert.equal(parseReleaseList(RELEASES).length, 3)
  assert.throws(() => parseReleaseList({}), /без списка релизов/)
  assert.throws(() => parseReleaseList([release(), release()]), /повторяется/)
})

test('карточка релиза: ветки, проверки, скоуп и active; отсутствие - честный null', () => {
  const detail = parseReleaseDetail({
    ...release(), cards: CARDS, checks: CHECKS, scopeLocked: true, scopeReason: null, active: true,
  })
  assert.equal(detail.release.id, 'rel-18.12')
  assert.deepEqual(detail.cards.map((card) => card.id), ['k5159', 'k5148'])
  assert.deepEqual(detail.checks.map((check) => [check.name, check.ok]), [['vitest', true], ['guard', false]])
  assert.equal(detail.scopeLocked, true)
  assert.equal(detail.active, true)

  const bare = parseReleaseDetail(release())
  assert.deepEqual([bare.cards, bare.checks, bare.scopeLocked, bare.active], [null, null, null, null])
  assert.throws(() => parseReleaseDetail({ ...release(), cards: 'нет' }), /массив обязателен/)
  assert.throws(() => parseReleaseDetail({ ...release(), cards: [CARDS[0], CARDS[0]] }), /повторяется/)
  assert.throws(() => parseReleaseDetail({ ...release(), checks: [{ name: 'x' }] }), /ok - не boolean/)
})

test('ответы действий: скоуп, проверки, пуш и релиз', () => {
  assert.deepEqual(parseScopeResult({ added: ['k1', { id: 'k2' }], skipped: [{ id: 'k3' }] }), {
    added: ['k1', 'k2'], skipped: ['k3'], release: null,
  })
  assert.throws(() => parseScopeResult({}), /added/)

  const checks = parseChecksResult({ ok: true, checks: CHECKS, passed: 1, failed: 1, failedRequired: ['guard'] })
  assert.deepEqual([checks.passed, checks.failed, checks.failedRequired], [1, 1, ['guard']])

  const red = parsePushResult({ ok: false, code: 'CI_RED', message: 'CI красный', ci: { status: 'red' } })
  assert.deepEqual([red.ok, red.code, red.ci.status], [false, 'CI_RED', 'red'])
  const merged = parsePushResult({ ok: true, pushed: true, prUrl: 'https://example.test/pr/1', merged: true, release: release() })
  assert.deepEqual([merged.merged, merged.release.id], [true, 'rel-18.12'])

  assert.equal(parseReleaseResult(release({ blocked: true })).blocked, true)
  assert.equal(parseReleaseResult({ release: release({ status: 'cancelled' }) }).status, 'cancelled')
})

test('правила: активный, текущий, KPI, сводка проверок', () => {
  const pushing = release({ id: 'rel-20.12', status: 'pushing' })
  const blockedActive = release({ id: 'rel-21.12', status: 'pushing', blocked: true })
  assert.equal(activeRelease([...RELEASES, pushing, blockedActive])?.id, 'rel-20.12')
  assert.equal(activeRelease(RELEASES), null)
  assert.equal(selectedRelease(RELEASES, null)?.id, 'rel-18.12')
  assert.equal(selectedRelease(RELEASES, 'rel-19.12')?.id, 'rel-19.12')
  assert.equal(selectedRelease([...RELEASES, pushing], 'rel-gone')?.id, 'rel-20.12')
  assert.equal(selectedRelease([], 'x'), null)

  const detail = { release: RELEASES[0], cards: CARDS }
  assert.deepEqual(releaseKpi([...RELEASES, pushing], detail), {
    total: 4, active: 1, activeId: 'rel-20.12', cards: 2, cardsFoot: '1.5.0 · rel-18.12',
  })
  assert.equal(releaseKpi(RELEASES, { release: RELEASES[0], cards: null }).cards, null)
  assert.deepEqual(checksSummary(CHECKS), { total: 2, passed: 1, failed: 1 })
})

test('предупреждения: блокировка, скоуп, проверки, чужой активный и терминальный', () => {
  const warnings = releaseWarnings(RELEASES[0], {
    scopeLocked: false, scopeReason: 'карточки в работе', checks: CHECKS,
    failedRequired: ['guard'], activeOther: { id: 'rel-20.12' },
  })
  assert.deepEqual(warnings.map((warning) => warning.tone), ['warning', 'danger', 'warning'])
  assert.match(warnings[0].text, /Скоуп не закреплён/)
  assert.match(warnings[1].text, /guard/)
  assert.match(warnings[2].text, /rel-20.12/)

  const blocked = releaseWarnings(release({ blocked: true, blockReason: 'стабилизация' }), {})
  assert.deepEqual(blocked.map((warning) => warning.tone), ['danger'])
  assert.match(blocked[0].text, /стабилизация/)
  assert.deepEqual(releaseWarnings(release({ status: 'done' }), {}).map((warning) => warning.tone), ['info'])
  assert.deepEqual(releaseWarnings(null), [])
})

test('кандидаты в скоуп: Triage/Todo без релиза, подписи колонок', () => {
  assert.deepEqual(scopeCandidates(BOARD).map((card) => card.id), ['k6001', 'k6002'])
  assert.deepEqual(scopeCandidates(BOARD).map((card) => card.columnLabel), ['Triage', 'Todo'])
  assert.deepEqual(scopeCandidates({ cards: [] }), [])
})

test('даты и число: формат макета и русские формы', () => {
  assert.equal(formatReleaseDate('2026-12-18T00:00:00'), '18.12.2026')
  assert.equal(formatReleaseDate(null), '—')
  assert.equal(formatReleaseDate('не дата'), '—')
  assert.deepEqual(
    [1, 2, 5, 11, 21].map((count) => plural(count, ['релиз', 'релиза', 'релизов'])),
    ['релиз', 'релиза', 'релизов', 'релизов', 'релиз'],
  )
})

test('итоги действий: тексты успехов и отказов', () => {
  assert.deepEqual(scopeNotice({ added: ['k1', 'k2'], skipped: ['k3'] }), {
    tone: 'success', title: 'Скоуп пополнен', text: 'добавлено 2, пропущено 1: k3',
  })
  assert.equal(checksNotice({ failedRequired: ['guard'] }).tone, 'danger')
  assert.equal(checksNotice({ failed: 0, passed: 3 }).tone, 'success')
  const red = pushNotice({ ok: false, code: 'CI_RED', message: 'CI красный', ci: { status: 'red' } })
  assert.equal(red.tone, 'danger')
  assert.match(red.text, /CI: red/)
  const merged = pushNotice({ ok: true, prUrl: 'https://example.test/pr/1', merged: true, message: null })
  assert.equal(merged.tone, 'success')
  assert.match(merged.text, /ПР смержен/)
})

/* ---------- экран ---------- */

test('экран: release-роутов нет - «Релизы не подключены», без таблицы', async () => {
  const { transport } = fakeTransport({
    handlers: { [RELEASE_TOOLS.list]: () => notConnected(RELEASE_TOOLS.list) },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  assert.ok(hostElement.textContent.includes('Релизы не подключены'))
  assert.ok(hostElement.textContent.includes('не подключён к панели'))
  assert.ok(hostElement.querySelector('.dash-sub').textContent.includes('не подключено'))
  assert.equal(hostElement.querySelector('.release-table'), null)
})

test('loading: скелетон таблицы до ответа транспорта', async () => {
  const transport = { call: () => new Promise(() => {}), board: () => new Promise(() => {}) }
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  const skeleton = hostElement.querySelector('.releases-state [role="status"]')
  assert.ok(skeleton)
  assert.equal(skeleton.getAttribute('aria-busy'), 'true')
  assert.equal(hostElement.querySelector('.release-table'), null)
})

test('пусто: «Релизов нет», без таблицы', async () => {
  const { transport } = fakeTransport({ releases: [] })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  assert.ok(hostElement.textContent.includes('Релизов нет'))
  assert.equal(hostElement.querySelector('.release-table'), null)
})

test('экран: KPI, таблица и карточка первого релиза с ветками и проверками', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  const table = hostElement.querySelector('table[aria-label="Релизы"]')
  assert.equal(table.querySelectorAll('tbody tr').length, 3)
  const kpi = hostElement.querySelector('[role="group"][aria-label="Сводка релизов"]')
  assert.deepEqual([...kpi.querySelectorAll('.kpi-value')].map((node) => node.textContent), ['3', '0', '2'])

  const panel = hostElement.querySelector('[aria-label="Карточка релиза"]')
  assert.ok(panel.textContent.includes('Релиз 1.5.0'))
  assert.ok(panel.textContent.includes('release/rel-18.12'))
  assert.ok(panel.textContent.includes('vitest'))
  assert.ok(panel.textContent.includes('guard'))
  assert.deepEqual(calls.filter((call) => call.tool === RELEASE_TOOLS.show).map((call) => call.args), [
    { release: 'rel-18.12' },
  ])
  assert.equal(table.querySelector('tbody tr .release-row').getAttribute('aria-pressed'), 'true')
})

test('выбор по умолчанию: активный релиз важнее первого', async () => {
  const releases = [release(), release({ id: 'rel-20.12', name: '1.7.0', status: 'pushing' })]
  const { transport, calls } = fakeTransport({ releases })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  const selected = hostElement.querySelector('.release-table tbody tr.is-selected')
  assert.ok(selected.querySelector('.release-row').textContent.includes('rel-20.12'))
  assert.deepEqual(calls.filter((call) => call.tool === RELEASE_TOOLS.show).map((call) => call.args.release), ['rel-20.12'])
})

test('выбор строки: карточка перезагружается для другого релиза', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  await click(hostElement.querySelectorAll('.release-table .release-row')[2])
  await flush()

  const pressed = hostElement.querySelectorAll('.release-table .release-row')[2]
  assert.equal(pressed.getAttribute('aria-pressed'), 'true')
  assert.ok(hostElement.querySelector('[aria-label="Карточка релиза"]').textContent.includes('Релиз 1.6.0'))
  assert.deepEqual(calls.filter((call) => call.tool === RELEASE_TOOLS.show).map((call) => call.args.release), [
    'rel-18.12', 'rel-19.12',
  ])
})

test('карточка релиза: releaseShow без роута - «не подключено», список остаётся', async () => {
  const { transport } = fakeTransport({
    handlers: { [RELEASE_TOOLS.show]: () => notConnected(RELEASE_TOOLS.show) },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  const panel = hostElement.querySelector('[aria-label="Карточка релиза"]')
  assert.ok(panel.textContent.includes('не подключено'))
  assert.ok(panel.textContent.includes('release/rel-18.12'))
  assert.ok(hostElement.querySelector('.release-table'))
})

test('скоуп: кандидаты с доски, выбор и releaseScope с ids', async () => {
  const { transport, calls } = fakeTransport({
    handlers: {
      [RELEASE_TOOLS.scope]: (args) => ({ release: RELEASES[0], added: args.cards, skipped: [] }),
    },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  const panel = hostElement.querySelector('[aria-label="Карточка релиза"]')

  await click(buttonByText(panel, 'Добавить карточки'))
  const candidates = panel.querySelectorAll('.release-candidate input')
  assert.equal(candidates.length, 2)
  await click(candidates[0])
  await click(candidates[1])
  await click(buttonByText(panel, 'Добавить в релиз'))

  const scopeCall = calls.find((call) => call.tool === RELEASE_TOOLS.scope)
  assert.deepEqual(scopeCall.args, { release: 'rel-18.12', cards: ['k6001', 'k6002'] })
  assert.ok(panel.textContent.includes('Скоуп пополнен'))
})

test('проверки: «Прогнать» зовёт releaseChecks и показывает итог', async () => {
  const { transport, calls } = fakeTransport({
    handlers: {
      [RELEASE_TOOLS.checks]: () => ({ ok: true, checks: CHECKS, passed: 1, failed: 1, failedRequired: [] }),
    },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  const panel = hostElement.querySelector('[aria-label="Карточка релиза"]')

  await click(buttonByText(panel, 'Прогнать'))
  assert.deepEqual(calls.find((call) => call.tool === RELEASE_TOOLS.checks).args, { release: 'rel-18.12' })
  assert.ok(panel.textContent.includes('Проверки с замечаниями'))
})

test('блокировка и разблокировка: причина уходит в releaseBlock, снятие - в releaseUnblock', async () => {
  let blockedNow = false
  const { transport, calls } = fakeTransport({
    handlers: {
      [RELEASE_TOOLS.block]: (args) => {
        blockedNow = true
        return release({ blocked: true, blockReason: args.reason })
      },
      [RELEASE_TOOLS.unblock]: () => {
        blockedNow = false
        return release({ blocked: false })
      },
      [RELEASE_TOOLS.show]: () => ({
        ...(blockedNow ? release({ blocked: true, blockReason: 'стабилизация' }) : RELEASES[0]),
        cards: CARDS, checks: CHECKS, scopeLocked: false, scopeReason: 'x', active: false,
      }),
    },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  const panel = hostElement.querySelector('[aria-label="Карточка релиза"]')

  await type(panel.querySelector('input[aria-label="Причина блокировки"]'), 'стабилизация')
  await click(buttonByText(panel, 'Заблокировать мержи'))

  assert.deepEqual(calls.find((call) => call.tool === RELEASE_TOOLS.block).args, {
    release: 'rel-18.12', reason: 'стабилизация',
  })
  assert.ok(panel.textContent.includes('Мержи заблокированы'))

  await click(buttonByText(panel, 'Разблокировать мержи'))

  assert.deepEqual(calls.find((call) => call.tool === RELEASE_TOOLS.unblock).args, { release: 'rel-18.12' })
  assert.ok(panel.textContent.includes('Мержи разблокированы'))
})

test('пуш: подтверждение показывает предупреждения и шлёт confirm:true', async () => {
  const { transport, calls } = fakeTransport({
    handlers: {
      [RELEASE_TOOLS.push]: () => ({
        ok: true, pushed: true, prUrl: 'https://example.test/pr/18', merged: false,
        release: RELEASES[0], message: 'ПР создан',
      }),
    },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  await click(buttonByText(hostElement, 'Залить релиз'))
  const dialog = hostElement.querySelector('[role="dialog"]')
  assert.ok(dialog)
  assert.ok(dialog.textContent.includes('Залить релиз 1.5.0?'))
  assert.ok(dialog.querySelector('.release-warnings'))

  await click(buttonByText(dialog, 'Залить'))
  assert.deepEqual(calls.find((call) => call.tool === RELEASE_TOOLS.push).args, { release: 'rel-18.12', confirm: true })
  assert.equal(hostElement.querySelector('[role="dialog"]'), null)
  assert.ok(hostElement.textContent.includes('ПР: https://example.test/pr/18'))
})

test('отмена: подтверждение и releaseCancel', async () => {
  const { transport, calls } = fakeTransport({
    handlers: { [RELEASE_TOOLS.cancel]: () => release({ status: 'cancelled' }) },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  await click(buttonByText(hostElement, 'Отменить релиз'))
  const dialog = hostElement.querySelector('[role="dialog"]')
  assert.ok(dialog.textContent.includes('Отменить релиз 1.5.0?'))
  await click(buttonByText(dialog, 'Отменить релиз'))

  assert.deepEqual(calls.find((call) => call.tool === RELEASE_TOOLS.cancel).args, {
    release: 'rel-18.12', confirm: true,
  })
  assert.ok(hostElement.textContent.includes('Релиз отменён'))
})

test('подтверждение: Esc закрывает, пока действие не идёт', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  await click(buttonByText(hostElement, 'Залить релиз'))
  assert.ok(hostElement.querySelector('[role="dialog"]'))
  await pressEscape()
  assert.equal(hostElement.querySelector('[role="dialog"]'), null)
})

test('пуш: отказ инструмента (CI красный) - предупреждение, а не исключение', async () => {
  const { transport } = fakeTransport({
    handlers: {
      [RELEASE_TOOLS.push]: () => ({
        ok: false, code: 'CI_RED', message: 'CI релизной ветки красный', ci: { status: 'red' },
      }),
    },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  await click(buttonByText(hostElement, 'Залить релиз'))
  await click(buttonByText(hostElement.querySelector('[role="dialog"]'), 'Залить'))

  assert.ok(hostElement.textContent.includes('Пуш не выполнен: CI_RED'))
  assert.ok(hostElement.textContent.includes('CI: red'))
})

test('действие без роута: спокойное «Не подключено», а не ошибка', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  const panel = hostElement.querySelector('[aria-label="Карточка релиза"]')

  await click(buttonByText(panel, 'Прогнать'))
  assert.ok(panel.textContent.includes('Не подключено'))
  assert.ok(panel.textContent.includes('releaseChecks'))
  assert.equal(panel.querySelector('.notice--danger'), null)
})

test('error: причина и «Повторить», повтор загружает список', async () => {
  let attempts = 0
  const { transport } = fakeTransport({
    handlers: {
      [RELEASE_TOOLS.list]: () => {
        attempts += 1
        return attempts === 1 ? new ToolError('INTERNAL', 'store релизов недоступен') : { releases: RELEASES }
      },
    },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))

  assert.ok(hostElement.querySelector('.error-icon'))
  assert.ok(hostElement.textContent.includes('store релизов недоступен'))

  await click(byText(hostElement.querySelectorAll('button'), 'Повторить'))
  await flush()
  assert.ok(hostElement.querySelector('.release-table'))
})

test('offline: сбой связи после загрузки оставляет последний снимок', async () => {
  let offline = false
  const { transport } = fakeTransport({
    handlers: {
      [RELEASE_TOOLS.list]: () => (offline ? new ToolError('OFFLINE', 'нет связи') : { releases: RELEASES }),
    },
  })
  const hostElement = await mount(React.createElement(ReleasesScreen, { transport }))
  assert.ok(hostElement.querySelector('.release-table'))

  offline = true
  await click(buttonByText(hostElement, 'Обновить'))
  await flush()

  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
  assert.ok(hostElement.querySelector('.release-table'))
})
