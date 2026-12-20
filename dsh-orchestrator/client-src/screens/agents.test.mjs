/**
 * 5A.2 · agents.jsx: разбор строк пула и ответа списка, формат контакта,
 * счётчики фильтра, экран на фейковом транспорте агентских роутов и состояния
 * S10 (loading/empty/error/offline/не подключено), действия пинга и ретайра.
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
  AgentsScreen, AGENT_TOOLS, AGENT_STATUSES, AGENT_STATUS_LABELS,
  parseAgent, parseAgentsPage, dedupeById, formatContact, statusCounts,
  POOL_TOOLS, PoolDataError, parsePoolResponse, parsePoolModel, formatRemaining,
  formatUntil, formatProbeResult, describePoolError, AVAILABILITY_WINDOW_LABELS, POOL_STATE_LABELS,
} = await import('./agents.jsx')
const descriptor = (await import('./agents.jsx')).default
const { default: AGENTS_CSS } = await import('../styles/agents-css.js')

/* ---------- фикстуры контракта ---------- */

/** Снимок пула макета: по одному агенту на каждый статус. */
const AGENTS = [
  { id: 'lead', status: 'running', cardId: null, model: 'sub/subq-savant-1.4', lastContactAt: '2026-12-18T04:53:00Z', arm: null },
  { id: 'coder-3au', status: 'running', cardId: 'k5088', model: 'sub/subq-savant-1.4', lastContactAt: '2026-12-18T04:49:00Z', arm: 0 },
  { id: 'coder-2ag', status: 'idle', cardId: null, model: 'opencode-go/deepseek-v4.1-flash', lastContactAt: '2026-12-18T04:20:00Z', arm: 1 },
  { id: 'coder-1m', status: 'stale', cardId: 'k5076', model: 'opencode-go/deepseek-v4.1-flash', lastContactAt: '2026-12-18T03:40:00Z', arm: null },
  { id: 'reviewer-1m', status: 'dead', cardId: 'k5076', model: 'sub/subq-savant-1.4', lastContactAt: '2026-12-18T02:15:00Z', arm: 0 },
  { id: 'coder-0x', status: 'retired', cardId: null, model: 'opencode-go/deepseek-v4.1-flash', lastContactAt: '2026-12-17T18:20:00Z', arm: null },
]

const CURSOR = 7

/**
 * Фейковый транспорт панели: call(tool) отвечает по агентскому контракту,
 * handlers переопределяют отдельный инструмент (Error - отказ, как у транспорта).
 */
function fakeTransport(options = {}) {
  const calls = []
  const agents = options.agents ?? AGENTS
  const transport = {
    call: async (tool, args = {}) => {
      calls.push({ tool, args })
      const handler = options.handlers?.[tool]
      if (handler) {
        const answer = handler(args, calls.filter((call) => call.tool === tool).length)
        if (answer instanceof Error) throw answer
        return structuredClone(await answer)
      }
      if (tool === AGENT_TOOLS.list) return { agents: structuredClone(agents), cursor: CURSOR }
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

async function wait(ms) {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })
}

async function click(element) {
  assert.ok(element, 'элемент для клика не найден')
  await act(async () => { element.click() })
}

async function type(element, value) {
  const proto = element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

async function pressEscape() {
  await act(async () => {
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
}

const byText = (nodes, text) => [...nodes].find((node) => node.textContent.trim() === text)
const buttonByText = (container, text) => byText(container.querySelectorAll('button'), text)
const filterButton = (hostElement, text) => [...hostElement.querySelectorAll('.seg[aria-label="Фильтр по статусу"] button')]
  .find((button) => button.textContent.trim().startsWith(text))

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

/* ---------- контракт и правила ---------- */

test('экран: дескриптор маршрута /agents', () => {
  assert.equal(descriptor.path, '/agents')
  assert.equal(descriptor.label, 'Агенты')
  assert.equal(descriptor.Component, AgentsScreen)
  assert.deepEqual(Object.keys(descriptor).sort(), ['Component', 'label', 'path'])
})

test('статусы пула: словарь, подписи и агентские роуты', () => {
  assert.deepEqual([...AGENT_STATUSES], ['running', 'idle', 'stale', 'dead', 'retired'])
  assert.equal(AGENT_STATUS_LABELS.stale, 'висит')
  assert.equal(AGENT_STATUS_LABELS.retired, 'выведен')
  assert.deepEqual(AGENT_TOOLS, { list: 'agentStatus', ping: 'agentPing', stop: 'agentStop', handover: 'agentHandover', retire: 'agentRetire' })
})

test('формат контакта: минуты, часы, дни и прочерк вместо мусора', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  assert.equal(formatContact('2026-12-18T11:59:40Z', now), 'только что')
  assert.equal(formatContact('2026-12-18T11:48:00Z', now), '12 мин назад')
  assert.equal(formatContact('2026-12-18T09:00:00Z', now), '3 ч назад')
  assert.equal(formatContact('2026-12-16T12:00:00Z', now), '2 дн назад')
  assert.equal(formatContact(null, now), '—')
  assert.equal(formatContact('не дата', now), '—')
})

test('разбор агента: строка макета и строка agent_status, необязательное - null', () => {
  const parsed = parseAgent(AGENTS[1])
  assert.deepEqual(parsed, AGENTS[1])

  const live = parseAgent({
    name: 'coder-1m', status: 'stale', model: 'sub/subq-savant-1.4',
    lastSeenAt: '2026-12-18T03:40:00Z', lastActionAt: '2026-12-18T03:50:00Z', cardId: 'k5076',
  })
  assert.deepEqual(
    [live.id, live.status, live.cardId, live.model, live.lastContactAt, live.arm],
    ['coder-1m', 'stale', 'k5076', 'sub/subq-savant-1.4', '2026-12-18T03:40:00Z', null],
  )
  assert.equal(parseAgent({ id: 'x', status: 'idle', arm: 1 }).arm, 1)
  assert.equal(parseAgent({ id: 'x', status: 'idle', arm: 0 }).arm, 0)
  assert.equal(parseAgent({ id: 'x', status: 'idle', arm: 2 }).arm, null)

  assert.throws(() => parseAgent(null), /не объект/)
  assert.throws(() => parseAgent({ status: 'idle' }), /нет id/)
  const remote = parseAgent({
    id: 'coder-2s', status: 'running', owner: 'lead-2s', ownerLabel: 'lead-2s',
    sessionId: 's-2s', remote: true,
  })
  assert.deepEqual(
    [remote.owner, remote.ownerLabel, remote.sessionId, remote.remote, remote.live],
    ['lead-2s', 'lead-2s', 's-2s', true, undefined],
  )
  assert.throws(() => parseAgent({ id: 'x', status: 'sleeping' }), /неизвестный статус/)
})

test('ответ списка: конверт agents + необязательный курсор', () => {
  const page = parseAgentsPage({ agents: AGENTS, cursor: CURSOR })
  assert.equal(page.agents.length, AGENTS.length)
  assert.equal(page.cursor, CURSOR)
  assert.equal(parseAgentsPage({ agents: [] }).cursor, null)
  assert.throws(() => parseAgentsPage({}), /без списка агентов/)
  assert.throws(() => parseAgentsPage(null), /не объект/)
})

test('строки без дублей по id: остаётся последняя версия', () => {
  const list = dedupeById([
    { id: 'a', status: 'running' },
    { id: 'b', status: 'idle' },
    { id: 'a', status: 'dead' },
  ])
  assert.deepEqual(list.map((item) => [item.id, item.status]), [['a', 'dead'], ['b', 'idle']])
})

test('счётчики фильтра: каждый статус, нули остаются', () => {
  assert.deepEqual(statusCounts(AGENTS), { running: 2, idle: 1, stale: 1, dead: 1, retired: 1 })
  assert.deepEqual(statusCounts([]), { running: 0, idle: 0, stale: 0, dead: 0, retired: 0 })
})

/* ---------- экран и состояния ---------- */

test('экран: агентских роутов нет - «Агенты не подключены», без таблицы', async () => {
  const { transport } = fakeTransport({
    handlers: { [AGENT_TOOLS.list]: () => notConnected(AGENT_TOOLS.list) },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  assert.ok(hostElement.textContent.includes('Агенты не подключены'))
  assert.ok(hostElement.textContent.includes('не подключён к панели'))
  assert.ok(hostElement.querySelector('.dash-sub').textContent.includes('не подключено'))
  assert.equal(hostElement.querySelector('.agents-table'), null)
})

test('loading: скелетон таблицы до ответа транспорта', async () => {
  const transport = { call: () => new Promise(() => {}) }
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  const skeleton = hostElement.querySelector('.agents-state [role="status"]')
  assert.ok(skeleton)
  assert.equal(skeleton.getAttribute('aria-busy'), 'true')
  assert.equal(hostElement.querySelector('.agents-table'), null)
})

test('фильтры: подпись и счётчик не слипаются - у кнопок .seg есть зазор', () => {
  const clean = AGENTS_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
  const rule = clean.match(/\.seg button\s*\{([^}]*)\}/)
  assert.ok(rule, 'правило .seg button в AGENTS_CSS')
  const gap = rule[1].match(/(?:^|;)\s*gap:\s*([^;]+)/)
  assert.ok(gap, '.seg button без gap')
  assert.ok(parseInt(gap[1], 10) > 0, 'gap должен быть положительным: ' + gap[1])
})

test('пусто: «Агентов нет», без таблицы и фильтра', async () => {
  const { transport } = fakeTransport({ agents: [] })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  assert.ok(hostElement.textContent.includes('Агентов нет'))
  assert.equal(hostElement.querySelector('.agents-table'), null)
  assert.equal(hostElement.querySelector('.seg'), null)
})

test('таблица: колонки, статусы, рука, карточка, модель и счётчик', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  const table = hostElement.querySelector('table[aria-label="Агенты"]')
  assert.ok(table)
  assert.deepEqual(
    [...table.querySelectorAll('th')].map((th) => th.textContent),
    ['агент', 'статус', 'сессия / лид', 'карточка', 'модель', 'последний контакт', 'действия'],
  )
  assert.equal(table.querySelectorAll('tbody tr').length, AGENTS.length)
  for (const agent of AGENTS) {
    const row = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(agent.id))
    assert.ok(row, 'нет строки ' + agent.id)
    assert.ok(row.querySelector('.agent-status.is-' + agent.status))
    assert.ok(row.textContent.includes(AGENT_STATUS_LABELS[agent.status]))
    if (agent.cardId) assert.ok(row.textContent.includes(agent.cardId))
    if (agent.model) assert.ok(row.textContent.includes(agent.model))
  }
  assert.equal(table.querySelectorAll('.agents-arm').length, 3)
  assert.ok(hostElement.querySelector('.dash-sub').textContent.includes('6 агентов'))
  assert.ok(hostElement.querySelector('.dash-sub').textContent.includes('курсор 7'))
  assert.equal(hostElement.querySelector('.agents-toolbar [role="status"]').textContent, 'канал выкл')
})

test('фильтр по статусу сужает таблицу, «все» возвращает', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(filterButton(hostElement, 'упал'))
  assert.equal(hostElement.querySelectorAll('.agents-table tbody tr').length, 1)
  assert.ok(hostElement.textContent.includes('reviewer-1m'))

  await click(filterButton(hostElement, 'все'))
  assert.equal(hostElement.querySelectorAll('.agents-table tbody tr').length, AGENTS.length)
})

test('выбранный статус-фильтр переживает уход с экрана и повторный монтаж', async () => {
  const storage = window.localStorage
  const previous = globalThis.localStorage
  globalThis.localStorage = storage
  storage.clear()
  try {
    const first = await mount(React.createElement(AgentsScreen, { transport: fakeTransport().transport, refreshMs: 0 }))
    await click(filterButton(first, 'упал'))
    assert.equal(JSON.parse(storage.getItem('panel.ui')).agentsStatus, 'dead')
    assert.equal(first.querySelectorAll('.agents-table tbody tr').length, 1)
    await act(async () => { root.unmount() })
    root = null
    first.remove()

    const second = await mount(React.createElement(AgentsScreen, { transport: fakeTransport().transport, refreshMs: 0 }))
    assert.equal(filterButton(second, 'упал').getAttribute('aria-pressed'), 'true')
    assert.equal(second.querySelectorAll('.agents-table tbody tr').length, 1)
    assert.ok(second.textContent.includes('reviewer-1m'))

    await click(filterButton(second, 'все'))
    assert.equal(JSON.parse(storage.getItem('panel.ui')).agentsStatus, 'all')
    assert.equal(second.querySelectorAll('.agents-table tbody tr').length, AGENTS.length)
  } finally {
    storage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('битый или неизвестный статус-фильтр в localStorage даёт дефолт «все»', async () => {
  const storage = window.localStorage
  const previous = globalThis.localStorage
  globalThis.localStorage = storage
  storage.clear()
  try {
    for (const raw of [JSON.stringify({ version: 1, agentsStatus: 'bogus' }), '{битый json']) {
      storage.setItem('panel.ui', raw)
      const hostElement = await mount(React.createElement(AgentsScreen, { transport: fakeTransport().transport, refreshMs: 0 }))
      assert.equal(filterButton(hostElement, 'все').getAttribute('aria-pressed'), 'true')
      assert.equal(hostElement.querySelectorAll('.agents-table tbody tr').length, AGENTS.length)
      await act(async () => { root.unmount() })
      root = null
      hostElement.remove()
    }
  } finally {
    storage.clear()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('пустой результат фильтра честно говорит об этом и сбрасывается', async () => {
  const { transport } = fakeTransport({ agents: [AGENTS[0]] })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(filterButton(hostElement, 'упал'))
  assert.ok(hostElement.textContent.includes('Нет агентов со статусом «упал»'))
  assert.equal(hostElement.querySelector('.agents-table'), null)

  await click(buttonByText(hostElement, 'Сбросить фильтр'))
  assert.ok(hostElement.querySelector('.agents-table'))
})

test('автообновление продолжает с курсора прошлого ответа', async () => {
  const { transport, calls } = fakeTransport()
  await mount(React.createElement(AgentsScreen, { transport, refreshMs: 20 }))
  await wait(60)
  const lists = calls.filter((call) => call.tool === AGENT_TOOLS.list)
  assert.ok(lists.length >= 2, 'ожидалось автообновление, вызовов: ' + lists.length)
  assert.deepEqual(lists[0].args, {})
  assert.deepEqual(lists[1].args, { cursor: CURSOR })
})

test('ошибка офлайн: полоса «Нет связи», последняя таблица остаётся', async () => {
  const { transport } = fakeTransport({
    handlers: {
      [AGENT_TOOLS.list]: (args, n) => {
        if (n === 1) return { agents: AGENTS, cursor: CURSOR }
        throw new ToolError('OFFLINE', 'Нет связи с панелью оркестратора')
      },
    },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  await click(buttonByText(hostElement, 'Обновить'))
  await flush()

  const bar = hostElement.querySelector('.offline-bar')
  assert.ok(bar)
  assert.ok(bar.textContent.includes('Нет связи с плагином'))
  assert.equal(hostElement.querySelectorAll('.agents-table tbody tr').length, AGENTS.length)
})

test('обновление: ручной reload с таблицей не гасит снимок скелетоном, кнопка занята', async () => {
  let release
  const gate = new Promise((resolve) => { release = () => resolve({ agents: AGENTS, cursor: CURSOR }) })
  const { transport } = fakeTransport({
    handlers: { [AGENT_TOOLS.list]: (args, n) => (n === 1 ? { agents: AGENTS, cursor: CURSOR } : gate) },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  assert.equal(hostElement.querySelectorAll('.agents-table tbody tr').length, AGENTS.length)

  await click(buttonByText(hostElement, 'Обновить'))
  const busy = buttonByText(hostElement, 'Обновить')
  assert.equal(busy.disabled, true, 'кнопка показывает занятость')
  assert.equal(busy.getAttribute('aria-busy'), 'true')
  assert.equal(hostElement.querySelector('.agents-state .state-skeleton'), null, 'скелетон не должен гасить таблицу')
  assert.equal(hostElement.querySelectorAll('.agents-table tbody tr').length, AGENTS.length, 'прежний снимок на экране')

  await act(async () => { release(); await gate })
  await flush()
  assert.equal(buttonByText(hostElement, 'Обновить').disabled, false)
  assert.equal(hostElement.querySelectorAll('.agents-table tbody tr').length, AGENTS.length)
})

test('ошибка загрузки: причина и «Повторить» до данных', async () => {
  const { transport } = fakeTransport({
    handlers: {
      [AGENT_TOOLS.list]: (args, n) => {
        if (n === 1) throw new ToolError('SERVER', 'store недоступен')
        return { agents: AGENTS, cursor: CURSOR }
      },
    },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  assert.ok(hostElement.textContent.includes('Не удалось загрузить данные'))
  assert.ok(hostElement.textContent.includes('store недоступен'))

  await click(buttonByText(hostElement, 'Повторить'))
  await flush()
  assert.ok(hostElement.querySelector('.agents-table'))
})

test('пинг: занятость строки, вызов agentPing и тихое обновление списка', async () => {
  let releasePing
  const gate = new Promise((resolve) => {
    releasePing = () => resolve({ agent: { ...AGENTS[0], lastContactAt: '2026-12-18T05:00:00Z' } })
  })
  const { transport, calls } = fakeTransport({ handlers: { [AGENT_TOOLS.ping]: () => gate } })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(buttonByText(hostElement.querySelector('.agents-table tbody tr'), 'Пинг'))
  const button = buttonByText(hostElement.querySelector('.agents-table tbody tr'), 'Пинг…')
  assert.ok(button)
  assert.equal(button.disabled, true)
  assert.equal(button.getAttribute('aria-busy'), 'true')
  assert.ok(hostElement.textContent.includes('пинг…'))

  await act(async () => { releasePing(); await gate })
  await flush()

  const pingCall = calls.find((call) => call.tool === AGENT_TOOLS.ping)
  assert.deepEqual(pingCall.args, { agent: 'lead' })
  assert.equal(calls.filter((call) => call.tool === AGENT_TOOLS.list).length, 2)
  assert.equal(hostElement.querySelector('.agents-pending'), null)
})

test('отказ пинга: полоса ошибки с причиной и «Понятно»', async () => {
  const { transport } = fakeTransport({
    handlers: { [AGENT_TOOLS.ping]: () => new ToolError('CONFLICT', 'Агент вышел: пинг невозможен') },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(buttonByText(hostElement.querySelector('.agents-table tbody tr'), 'Пинг'))
  await flush()
  const bar = hostElement.querySelector('.agents-action-error')
  assert.ok(bar)
  assert.ok(bar.textContent.includes('Агент вышел: пинг невозможен'))

  await click(buttonByText(bar, 'Понятно'))
  assert.equal(hostElement.querySelector('.agents-action-error'), null)
})

test('ретайр: причина обязательна, успех закрывает модалку и обновляет пул', async () => {
  const { transport, calls } = fakeTransport({
    handlers: { [AGENT_TOOLS.retire]: () => ({ agent: { ...AGENTS[0], status: 'retired', cardId: null } }) },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(buttonByText(hostElement.querySelector('.agents-table tbody tr'), 'Ретайр'))
  const modal = hostElement.querySelector('.agents-modal')
  assert.ok(modal)
  assert.equal(modal.getAttribute('role'), 'alertdialog')

  await click(buttonByText(modal, 'Ретайр'))
  assert.ok(modal.textContent.includes('Причина обязательна'))

  await type(modal.querySelector('#agents-retire-reason'), 'слот освобождён')
  await click(buttonByText(modal, 'Ретайр'))
  await flush()

  const retireCall = calls.find((call) => call.tool === AGENT_TOOLS.retire)
  assert.deepEqual(retireCall.args, { agent: 'lead', reason: 'слот освобождён' })
  assert.equal(hostElement.querySelector('.agents-modal'), null)
  assert.equal(calls.filter((call) => call.tool === AGENT_TOOLS.list).length, 2)
})

test('отказ ретайра: модалка остаётся с причиной отказа', async () => {
  const { transport } = fakeTransport({
    handlers: { [AGENT_TOOLS.retire]: () => new ToolError('CONFLICT', 'Агент уже выведен') },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(buttonByText(hostElement.querySelector('.agents-table tbody tr'), 'Ретайр'))
  const modal = hostElement.querySelector('.agents-modal')
  await type(modal.querySelector('#agents-retire-reason'), 'по TTL')
  await click(buttonByText(modal, 'Ретайр'))
  await flush()

  assert.ok(hostElement.querySelector('.agents-modal'))
  assert.ok(hostElement.querySelector('.agents-retire-error').textContent.includes('Агент уже выведен'))
})

test('модалка ретайра закрывается Escape', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(buttonByText(hostElement.querySelector('.agents-table tbody tr'), 'Ретайр'))
  assert.ok(hostElement.querySelector('.agents-modal'))
  await pressEscape()
  assert.equal(hostElement.querySelector('.agents-modal'), null)
})

/* ---------- k5931: зависший агент, стоп и перехват ---------- */

test('признак «завис»: parseAgent сохраняет stalled и экран показывает бейдж', async () => {
  const parsed = parseAgent({ id: 'coder-hang', status: 'running', cardId: 'k5931', stalled: true, stallMinutes: 32 })
  assert.equal(parsed.stalled, true)
  assert.equal(parsed.stallMinutes, 32)
  assert.equal(parseAgent(AGENTS[0]).stalled, undefined)

  const { transport } = fakeTransport({ agents: [{ ...AGENTS[0], stalled: true, stallMinutes: 32 }] })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  const badge = hostElement.querySelector('.agent-stall')
  assert.ok(badge)
  assert.equal(badge.textContent, 'завис 32 мин')
})

test('кнопка Стоп вызывает agentStop и тихо обновляет список', async () => {
  const { transport, calls } = fakeTransport({
    handlers: { [AGENT_TOOLS.stop]: () => ({ ok: true, agent: 'lead', stopped: true, accepted: true, sessionId: 's-1' }) },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  await click(buttonByText(hostElement.querySelector('.agents-table tbody tr'), 'Стоп'))
  await flush()

  const stopCall = calls.find((call) => call.tool === AGENT_TOOLS.stop)
  assert.deepEqual(stopCall.args, { agent: 'lead' })
  assert.equal(calls.filter((call) => call.tool === AGENT_TOOLS.list).length, 2)
})

test('перехват: причина обязательна, модалка шлёт agentHandover и закрывается', async () => {
  const { transport, calls } = fakeTransport({
    handlers: { [AGENT_TOOLS.handover]: () => ({ ok: true, fromAgent: 'coder-3au', toAgent: 'coder-3au-2' }) },
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))

  const row = [...hostElement.querySelectorAll('.agents-table tbody tr')].find((tr) => tr.textContent.includes('coder-3au'))
  await click(buttonByText(row, 'Перехват'))
  const modal = hostElement.querySelector('.agents-modal')
  assert.ok(modal)
  await click(buttonByText(modal, 'Перехватить'))
  assert.ok(modal.textContent.includes('Причина обязательна'))

  await type(modal.querySelector('#agents-handover-reason'), 'нет файлов 30 минут')
  await type(modal.querySelector('#agents-handover-name'), 'coder-new')
  await click(buttonByText(modal, 'Перехватить'))
  await flush()

  const handoverCall = calls.find((call) => call.tool === AGENT_TOOLS.handover)
  assert.deepEqual(handoverCall.args, { card: 'k5088', reason: 'нет файлов 30 минут', agent: 'coder-new' })
  assert.equal(hostElement.querySelector('.agents-modal'), null)
  assert.equal(calls.filter((call) => call.tool === AGENT_TOOLS.list).length, 2)
})


/* ---------- k5935: подвкладка «Пул» ---------- */

test('пул: словари, разбор ответа и форматирование остатка/until/пробы', () => {
  assert.deepEqual(POOL_TOOLS, { list: 'pool', probe: 'poolProbe' })
  assert.equal(AVAILABILITY_WINDOW_LABELS['5hour'], '5 часов')
  assert.equal(POOL_STATE_LABELS.cooldown, 'cooldown')
  assert.equal(formatRemaining(45), '45 с')
  assert.equal(formatRemaining(90), '1 мин 30 с')
  assert.equal(formatRemaining(3600), '1 ч')
  assert.equal(formatRemaining(3660), '1 ч 1 мин')
  assert.equal(formatRemaining(90000), '1 д 1 ч')
  assert.equal(formatRemaining(null), '—')
  assert.equal(formatProbeResult('ok'), 'ок')
  assert.equal(formatProbeResult('fail'), 'сбой')
  assert.equal(formatProbeResult('error'), 'ошибка')
  assert.equal(formatProbeResult(null), '—')
  const now = new Date(2026, 11, 19, 10, 0).getTime()
  assert.equal(formatUntil(new Date(2026, 11, 19, 10, 5).toISOString(), now), '10:05')
  assert.equal(formatUntil(new Date(2026, 11, 20, 9, 7).toISOString(), now), '20.12 09:07')
  assert.equal(formatUntil('мусор', now), '—')

  const parsed = parsePoolResponse({
    at: '2026-12-19T10:00:00Z',
    models: [{
      model: 'sub/alpha', count: 2, maxWorkers: 2, busy: 0, free: 0, status: 'active',
      availability: { available: false, state: 'cooldown', scope: 'model', until: '2026-12-19T10:02:00Z', remainingSec: 120, windowKind: '5min', reason: '429', detail: 'Too Many Requests', lastProbeAt: '2026-12-19T09:59:00Z', lastProbeResult: 'fail' },
    }],
  })
  assert.equal(parsed.models[0].model, 'sub/alpha')
  assert.equal(parsed.models[0].availability.available, false)
  assert.equal(parsed.models[0].availability.state, 'cooldown')
  assert.equal(parsed.models[0].availability.windowKind, '5min')
  assert.equal(parsed.models[0].availability.remainingSec, 120)
  assert.equal(parsed.models[0].availability.lastProbeResult, 'fail')
  assert.equal(parsePoolModel({ model: 'sub/beta' }).availability.state, 'active')
  assert.throws(() => parsePoolResponse(null), (error) => error instanceof PoolDataError && error.code === 'MALFORMED')
  assert.throws(() => parsePoolResponse({ models: 'нет' }), /без списка моделей/)
  assert.equal(describePoolError(notConnected('pool')).notConnected, true)
  assert.equal(describePoolError(new PoolDataError('битый ответ')).title, 'Ответ пула не по контракту')
})

/**
 * Фейковый транспорт пула: initial models, onProbe может подменить список после пробы,
 * onList - перехватить ответ списка (n-й вызов, можно вернуть ожидающий promise).
 */
function poolTransport({ initial, onProbe, onList } = {}) {
  const calls = []
  let models = initial ?? []
  let listCalls = 0
  const transport = {
    call: async (tool, args = {}) => {
      calls.push({ tool, args })
      if (tool === AGENT_TOOLS.list) return { agents: [], cursor: null }
      if (tool === POOL_TOOLS.list) {
        listCalls += 1
        const answer = onList?.({ args, n: listCalls })
        if (answer) return answer
        return { ok: true, at: new Date().toISOString(), models: structuredClone(models) }
      }
      if (tool === POOL_TOOLS.probe) {
        const answer = onProbe ? onProbe(args) : null
        if (answer?.models) models = answer.models
        return { ok: true, count: 1, results: [{ model: args.model ?? 'all', ok: true }] }
      }
      throw notConnected(tool)
    },
  }
  return { transport, calls }
}

const poolRow = (overrides = {}) => ({
  model: 'sub/alpha', count: 2, maxWorkers: 2, supportsImages: false, status: 'active', busy: 0, free: 0,
  availability: {
    available: false, state: 'cooldown', scope: 'model',
    until: new Date(Date.now() + 120_000).toISOString(), remainingSec: 120,
    windowKind: '5min', reason: '429', detail: 'Too Many Requests', source: 'auto', streak: 1,
    lastProbeAt: new Date(Date.now() - 60_000).toISOString(), lastProbeResult: 'fail', lastProbeDetail: '429',
  },
  ...overrides,
})

test('пул: вкладка показывает модели, cooldown, окно, причину, последнюю пробу', async () => {
  const models = [
    poolRow(),
    poolRow({
      model: 'tokenrouter/beta', count: 1, maxWorkers: 1, free: 1,
      availability: { available: true, state: 'active', scope: null, until: null, remainingSec: null, windowKind: null, reason: '', detail: '', source: null, streak: 0, lastProbeAt: null, lastProbeResult: null, lastProbeDetail: null },
    }),
    poolRow({
      model: 'sub/gamma', count: 0, maxWorkers: 0, free: 0,
      availability: { available: true, state: 'active', scope: null, until: null, remainingSec: null, windowKind: null, reason: '', detail: '', source: null, streak: 0, lastProbeAt: null, lastProbeResult: null, lastProbeDetail: null },
    }),
  ]
  const { transport } = poolTransport({ initial: models })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  await click(buttonByText(hostElement, 'Пул'))
  await wait(20)
  const table = hostElement.querySelector('table[aria-label="Пул"]')
  assert.ok(table, 'таблица пула отрисована')
  assert.deepEqual([...table.querySelectorAll('th')].map((th) => th.textContent),
    ['модель', 'слоты', 'статус', 'окно / до', 'причина', 'последняя проба', 'действия'])
  const alpha = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('sub/alpha'))
  assert.ok(alpha.textContent.includes('cooldown'))
  assert.ok(alpha.textContent.includes('5 минут'))
  assert.ok(alpha.textContent.includes('осталось 2 мин'))
  assert.ok(alpha.textContent.includes('429'))
  assert.ok(alpha.textContent.includes('сбой'))
  assert.ok(alpha.textContent.includes('Проверить сейчас'))
  const beta = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('tokenrouter/beta'))
  assert.ok(beta.textContent.includes('активна'))
  const gamma = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('sub/gamma'))
  assert.ok(gamma.textContent.includes('0/0'))
  assert.ok(gamma.textContent.includes('выключена'))
  assert.ok(hostElement.textContent.includes('в cooldown 1'))
})

test('пул: «Проверить сейчас» в строке шлёт poolProbe с моделью и обновляет статус после пробы', async () => {
  const active = {
    model: 'sub/alpha', count: 2, maxWorkers: 2, supportsImages: false, status: 'active', busy: 0, free: 2,
    availability: {
      available: true, state: 'active', scope: null, until: null, remainingSec: null, windowKind: null,
      reason: '', detail: '', source: null, streak: 0,
      lastProbeAt: new Date().toISOString(), lastProbeResult: 'ok', lastProbeDetail: null,
    },
  }
  const { transport, calls } = poolTransport({
    initial: [poolRow()],
    onProbe: () => ({ models: [active] }),
  })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  await click(buttonByText(hostElement, 'Пул'))
  await wait(20)
  const row = [...hostElement.querySelectorAll('table[aria-label="Пул"] tbody tr')]
    .find((tr) => tr.textContent.includes('sub/alpha'))
  await click(buttonByText(row, 'Проверить сейчас'))
  await wait(30)
  assert.ok(calls.some((entry) => entry.tool === POOL_TOOLS.probe && entry.args.model === 'sub/alpha'))
  const updated = [...hostElement.querySelectorAll('table[aria-label="Пул"] tbody tr')]
    .find((tr) => tr.textContent.includes('sub/alpha'))
  assert.ok(updated.textContent.includes('активна'), 'после успешной пробы строка активна')
  assert.ok(updated.textContent.includes('ок'), 'последняя проба ok')
})

test('пул: ручной reload с таблицей не гасит снимок скелетоном, кнопка занята', async () => {
  let release
  const gate = new Promise((resolve) => {
    release = () => resolve({ ok: true, at: new Date().toISOString(), models: [poolRow({ model: 'sub/gamma' })] })
  })
  const { transport } = poolTransport({ initial: [poolRow()], onList: ({ n }) => (n > 1 ? gate : null) })
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  await click(buttonByText(hostElement, 'Пул'))
  await wait(20)
  assert.ok(hostElement.querySelector('table[aria-label="Пул"]'))

  await click(buttonByText(hostElement, 'Обновить'))
  const busy = buttonByText(hostElement, 'Обновить')
  assert.equal(busy.disabled, true, 'кнопка показывает занятость')
  assert.equal(busy.getAttribute('aria-busy'), 'true')
  assert.ok(hostElement.querySelector('table[aria-label="Пул"]'), 'таблица пула остаётся на экране')
  assert.equal(hostElement.querySelector('.pool-state .state-skeleton'), null)

  await act(async () => { release(); await gate })
  await flush()
  assert.ok(hostElement.textContent.includes('sub/gamma'), 'после ответа таблица заменяется новыми данными')
  assert.equal(buttonByText(hostElement, 'Обновить').disabled, false)
})

test('пул: роут не подключён - честное состояние «Пул не подключён»', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  await click(buttonByText(hostElement, 'Пул'))
  await wait(20)
  assert.ok(hostElement.textContent.includes('Пул не подключён'))
  assert.equal(hostElement.querySelector('table[aria-label="Пул"]'), null)
})

test('k5974: скрытая вкладка останавливает автообновление, возврат догоняет', async (t) => {
  t.after(() => { delete document.hidden })
  const { transport, calls } = fakeTransport()
  await mount(React.createElement(AgentsScreen, { transport, refreshMs: 20 }))
  await wait(60)
  const lists = () => calls.filter((call) => call.tool === AGENT_TOOLS.list).length
  assert.ok(lists() >= 2, 'до скрытия автообновление идёт')

  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
  await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')) })
  await wait(5)
  const before = lists()
  await wait(70)
  assert.equal(lists(), before, 'в скрытой вкладке тиков нет')

  delete document.hidden
  await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')) })
  await wait(30)
  assert.ok(lists() > before, 'возврат догнал ленту')
})

test('k5974: повторный монтаж показывает кеш без скелетона и тихо обновляет', async () => {
  const { transport, calls } = fakeTransport()
  const first = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  assert.ok(first.querySelector('.agents-table'))
  await act(async () => { root.unmount() })
  host.remove()
  root = null
  host = null

  const second = await mount(React.createElement(AgentsScreen, { transport, refreshMs: 0 }))
  assert.ok(second.querySelector('.agents-table'), 'кеш отдаёт таблицу сразу')
  assert.equal(second.querySelector('.agents-state .state-skeleton'), null, 'скелетон не мигает')
  await flush()
  assert.ok(calls.filter((call) => call.tool === AGENT_TOOLS.list).length >= 2, 'тихое обновление прошло')
})
