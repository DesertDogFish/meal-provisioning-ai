/**
 * S6.8 · soul.jsx: роли, редактор Соула, вставки, бриф, история версий и S10-состояния.
 * node:test + happy-dom + react-dom/client; JSX модулей грузится esbuild-хуком.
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
const { createTransport } = await import('../transport.js')
const soul = await import('./soul.jsx')
const {
  SoulView, SoulHistoryView, Component, routes, path, label, historyPath,
  parseSoulRoute, parseRoleView, soulApi, plural, insertionCountLabel, actorLabel,
  formatStamp, relativeTime, inlineTokens, parseMarkdown, applyToolbar, briefBlocks,
} = soul

const NOW = Date.parse('2026-12-19T10:00:00Z')

/** Роли в памяти фейкового транспорта: Соул, вставки и снапшоты версий. */
const SEED = {
  coder: {
    soul: '## Роль\nТы — кодер оркестратора.',
    insertions: [
      { author: 'lead', text: 'Не трогай чужие миграции и `pom.xml` без явной задачи.', ts: '2026-12-19T09:48:00Z' },
      { author: 'lead', text: 'Два падения — вернуть карточку с логом.', ts: '2026-12-19T08:00:00Z' },
      { author: 'владелец', text: 'UI-карточки — только моделям с картинками.', ts: '2026-12-18T10:00:00Z' },
    ],
    snapshots: [
      { version: 3, soulText: '## Роль\nТы — кодер оркестратора.', changedBy: 'user', changedAt: '2026-12-18T11:20:00Z' },
      { version: 2, soulText: '## Роль\nТы кодер.', changedBy: 'lead', changedAt: '2026-12-17T19:20:00Z' },
      { version: 1, soulText: '', changedBy: 'user', changedAt: '2026-12-16T10:00:00Z' },
    ],
  },
  reviewer: {
    soul: 'Ты ревьюер: проверяй срез по карточке.',
    insertions: [{ author: 'lead', text: 'Не апрувь без прогона.', ts: '2026-12-18T12:00:00Z' }],
    snapshots: [{ version: 1, soulText: 'Ты ревьюер.', changedBy: 'user', changedAt: '2026-12-15T09:00:00Z' }],
  },
  tester: { soul: '', insertions: [], snapshots: [] },
  orchestrator: {
    soul: 'Ты оркестратор проекта.',
    insertions: [],
    snapshots: [{ version: 2, soulText: 'Ты оркестратор проекта.', changedBy: 'lead', changedAt: '2026-12-14T08:30:00Z' }],
  },
}

function clone(value) {
  return structuredClone(value)
}

/**
 * Фейковый панельный транспорт: держит Соул ролей в памяти и отвечает как хост
 * (soul/soulInsert/soulRemove/soulSet/soulRestore). failWith - отказ на следующий вызов или на все.
 */
function fakeTransport(seed = SEED) {
  const roles = clone(seed)
  const calls = []
  let failure = null
  let persistent = false

  const failIfNeeded = () => {
    if (!failure) return
    if (!persistent) {
      const error = failure
      failure = null
      throw error
    }
    throw failure
  }
  const versionsOf = (role) => roles[role].snapshots
    .slice()
    .sort((a, b) => b.version - a.version)
    .map(({ version, changedBy, changedAt }) => ({ version, changedBy, changedAt }))
  const nextVersion = (role) => roles[role].snapshots.reduce((max, item) => Math.max(max, item.version), 0) + 1

  const transport = {
    async call(name, args = {}) {
      calls.push({ name, args })
      failIfNeeded()
      const role = args.role
      switch (name) {
        case 'soul':
          return { ok: true, role, soul: roles[role].soul, insertions: clone(roles[role].insertions), versions: versionsOf(role) }
        case 'soulInsert': {
          const insertion = { author: 'lead', text: args.text, ts: '2026-12-19T09:59:00Z' }
          roles[role].insertions.push(insertion)
          return { ok: true, role, insertion: clone(insertion), insertions: clone(roles[role].insertions) }
        }
        case 'soulRemove': {
          const [removed] = roles[role].insertions.splice(args.index, 1)
          return { ok: true, role, removed: clone(removed), insertions: clone(roles[role].insertions) }
        }
        case 'soulSet': {
          roles[role].soul = args.text
          const version = nextVersion(role)
          roles[role].snapshots.push({ version, soulText: args.text, changedBy: 'user', changedAt: '2026-12-19T09:59:30Z' })
          return { ok: true, role, soul: args.text, version }
        }
        case 'soulRestore': {
          const snapshot = roles[role].snapshots.find((item) => item.version === args.version)
          if (!snapshot) throw Object.assign(new Error('версии нет'), { code: 'VERSION_NOT_FOUND' })
          roles[role].soul = snapshot.soulText
          const version = nextVersion(role)
          roles[role].snapshots.push({ version, soulText: snapshot.soulText, changedBy: 'user', changedAt: '2026-12-19T09:59:40Z' })
          return { ok: true, role, soul: snapshot.soulText, restoredFrom: args.version, version }
        }
        default:
          throw Object.assign(new Error('Инструмент «' + name + '» не подключён к панели'), { code: 'NOT_CONNECTED' })
      }
    },
  }

  return {
    transport,
    calls,
    roles,
    failWith(error, { persist = false } = {}) { failure = error; persistent = persist },
    recover() { failure = null; persistent = false },
  }
}

let root = null
let host = null

async function mount(element) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root.render(element)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return host
}

/** Клик с ожиданием асинхронного обработчика: мутация -> show -> setState. */
async function click(element) {
  await act(async () => {
    element.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function setValue(element, value) {
  const tag = element.tagName
  const proto = tag === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
    : tag === 'SELECT' ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new window.Event(tag === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

const texts = (hostElement, selector) => [...hostElement.querySelectorAll(selector)].map((node) => node.textContent)
const button = (hostElement, needle) => [...hostElement.querySelectorAll('button')].find((node) => node.textContent.includes(needle))
const roleButton = (hostElement, id) => hostElement.querySelector('.role-item[data-role="' + id + '"]')

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

/* ---------- чистые функции ---------- */

test('маршруты: дескрипторы /settings/soul и /settings/soul/history', () => {
  assert.equal(path, '/settings/soul')
  assert.equal(label, 'Роли и Соул')
  assert.equal(Component, SoulView)
  assert.equal(historyPath, '/settings/soul/history')
  assert.deepEqual(routes.map((item) => item.path), ['/settings/soul', '/settings/soul/history'])
  assert.equal(routes[1].Component, SoulHistoryView)
  assert.deepEqual(soul.default.routes.map((item) => item.path), ['/settings/soul', '/settings/soul/history'])
})

test('parseSoulRoute: роль и версия из hash, незнакомое - главный экран', () => {
  assert.deepEqual(parseSoulRoute(''), { name: 'soul', role: 'coder', version: null })
  assert.deepEqual(parseSoulRoute('#/settings/soul'), { name: 'soul', role: 'coder', version: null })
  assert.deepEqual(parseSoulRoute('#/settings/soul?role=tester'), { name: 'soul', role: 'tester', version: null })
  assert.deepEqual(parseSoulRoute('#/settings/soul/history?role=reviewer&version=7'), { name: 'history', role: 'reviewer', version: 7 })
  assert.deepEqual(parseSoulRoute('#/settings/soul/history?role=чужая&version=x'), { name: 'history', role: 'coder', version: null })
})

test('plural и подписи: 1 вставка, 3 вставки, 11 вставок', () => {
  const forms = ['вставка', 'вставки', 'вставок']
  assert.equal(plural(1, forms), 'вставка')
  assert.equal(plural(2, forms), 'вставки')
  assert.equal(plural(5, forms), 'вставок')
  assert.equal(plural(11, forms), 'вставок')
  assert.equal(plural(21, forms), 'вставка')
  assert.equal(insertionCountLabel(0), '0 вставок')
  assert.equal(insertionCountLabel(3), '3 вставки')
})

test('formatStamp и relativeTime: время из ISO в подписи', () => {
  assert.equal(formatStamp('2026-12-17T14:20:00.000Z'), '17.12.2026, 14:20')
  assert.equal(formatStamp(''), '—')
  assert.equal(relativeTime('2026-12-19T09:48:00Z', NOW), '12 мин назад')
  assert.equal(relativeTime('2026-12-18T11:00:00Z', NOW), '23 ч назад')
  assert.equal(relativeTime('2026-12-18T09:00:00Z', NOW), 'вчера')
  assert.equal(relativeTime('2026-12-16T10:00:00Z', NOW), '3 дн назад')
  assert.equal(relativeTime('2026-11-01T10:00:00Z', NOW), '01.11.2026, 10:00')
  assert.equal(relativeTime('не время', NOW), '')
  assert.equal(actorLabel('user'), 'владелец')
  assert.equal(actorLabel('lead'), 'оркестратор')
})

test('markdown: инлайн-токены и блоки заголовков, списков, кода', () => {
  assert.deepEqual(inlineTokens('a **b** `c` *d*').map((token) => token.type), ['text', 'strong', 'text', 'code', 'text', 'em'])
  const blocks = parseMarkdown('## Роль\nТы **кодер**.\n\n- раз\n- два\n\n```\ncode\n```')
  assert.deepEqual(blocks.map((block) => block.type), ['heading', 'paragraph', 'list', 'code'])
  assert.equal(blocks[0].level, 2)
  assert.deepEqual(blocks[2].items, ['раз', 'два'])
  assert.equal(blocks[3].text, 'code')
})

test('applyToolbar: жирный, код и список по выделению и без него', () => {
  assert.deepEqual(applyToolbar('bold', 'hello', 0, 5), { value: '**hello**', start: 2, end: 7 })
  assert.deepEqual(applyToolbar('bold', 'abc', 1, 1), { value: 'a**жирный текст**bc', start: 3, end: 15 })
  assert.deepEqual(applyToolbar('code', 'x', 0, 1), { value: '`x`', start: 1, end: 2 })
  assert.equal(applyToolbar('code', 'a\nb', 0, 3).value, '```\na\nb\n```')
  assert.equal(applyToolbar('list', 'one\ntwo', 0, 7).value, '- one\n- two')
  assert.equal(applyToolbar('list', '- one', 0, 5).value, 'one')
})

test('parseRoleView: нормализация ответа и MALFORMED на неверной форме', () => {
  const view = parseRoleView({
    role: 'coder',
    soul: 'Текст',
    insertions: [{ author: ' lead ', text: 'Правило', ts: '2026-12-19T09:00:00Z' }],
    versions: [{ version: 2, changedBy: 'user', changedAt: '2026-12-18T11:20:00Z' }],
  }, 'coder')
  assert.deepEqual(view.insertions, [{ author: 'lead', text: 'Правило', ts: '2026-12-19T09:00:00Z' }])
  assert.deepEqual(view.versions, [{ version: 2, changedBy: 'user', changedAt: '2026-12-18T11:20:00Z' }])
  assert.throws(() => parseRoleView({ soul: 'x', insertions: [] }, 'coder'), (error) => error.code === 'MALFORMED')
  assert.throws(() => parseRoleView({ soul: 1, insertions: [], versions: [] }, 'coder'), (error) => error.code === 'MALFORMED')
})

test('soulApi: роуты show/insert/remove/set/restore поверх transport.call', async () => {
  const feed = fakeTransport()
  const api = soulApi(feed.transport)
  await api.show('coder')
  await api.insert('coder', 'Правило')
  await api.remove('coder', 0)
  await api.save('coder', 'Новый')
  await api.restore('coder', 2)
  assert.deepEqual(feed.calls.map((call) => call.name), ['soul', 'soulInsert', 'soulRemove', 'soulSet', 'soulRestore'])
  assert.deepEqual(feed.calls[1].args, { role: 'coder', text: 'Правило' })
  assert.deepEqual(feed.calls[2].args, { role: 'coder', index: 0 })
  assert.deepEqual(feed.calls[4].args, { role: 'coder', version: 2 })
  assert.throws(() => soulApi({}), TypeError)
})

test('briefBlocks: Соул, вставки, инжект и задание', () => {
  const blocks = briefBlocks('Текст Соула', [{ text: 'A' }, { text: 'B' }])
  assert.deepEqual(blocks.map((block) => block.id), ['soul', 'insertions', 'inject', 'task'])
  assert.equal(blocks[0].text, 'Текст Соула')
  assert.equal(blocks[1].text, '2 вставки: A; B')
  const empty = briefBlocks('', [])
  assert.equal(empty[0].text, 'не задан')
  assert.equal(empty[1].text, '0 вставок')
})

/* ---------- экран ---------- */

test('экран: четыре роли с бейджами, активная роль и её редактор', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SoulView, { transport }))

  assert.equal(hostElement.querySelectorAll('.role-item').length, 4)
  assert.deepEqual(texts(hostElement, '.role-name'), ['Кодер', 'Ревьюер', 'Тестировщик', 'Оркестратор'])
  assert.deepEqual(texts(hostElement, '.role-badge'), ['Соул владельца', 'Соул владельца', 'Соул пуст', 'Соул владельца'])
  assert.deepEqual(texts(hostElement, '.role-count'), ['3 вставки', '1 вставка', '0 вставок', '0 вставок'])
  assert.equal(hostElement.querySelector('.role-item.is-active').dataset.role, 'coder')
  assert.equal(hostElement.querySelector('.rs-role-title').textContent, 'Кодер')
  assert.equal(hostElement.querySelector('.md-area').value, SEED.coder.soul)
  assert.equal(hostElement.querySelectorAll('.insert-card').length, 3)
  assert.equal(hostElement.querySelector('.insert-author').textContent, 'lead')
})

test('переключение роли: редактор и вставки меняются, пустая роль - свои пустые состояния', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SoulView, { transport }))

  await click(roleButton(hostElement, 'reviewer'))
  assert.equal(hostElement.querySelector('.rs-role-title').textContent, 'Ревьюер')
  assert.equal(hostElement.querySelector('.md-area').value, SEED.reviewer.soul)
  assert.equal(hostElement.querySelectorAll('.insert-card').length, 1)

  await click(roleButton(hostElement, 'tester'))
  assert.equal(hostElement.querySelector('.rs-role-title').textContent, 'Тестировщик')
  assert.equal(hostElement.querySelector('.md-area'), null)
  assert.ok(hostElement.querySelector('.soul-empty'))
  assert.ok(hostElement.querySelector('.insert-empty'))
  assert.equal(hostElement.querySelector('.insert-empty').textContent.includes('Вставок пока нет'), true)
})

test('тулбар: список правит текст, предпросмотр показывает markdown', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SoulView, { transport }))
  const area = hostElement.querySelector('.md-area')

  area.setSelectionRange(0, 0)
  await click(hostElement.querySelector('[aria-label="Список"]'))
  assert.ok(area.value.startsWith('- ## Роль'))

  await click(hostElement.querySelector('[aria-label="Предпросмотр"]'))
  assert.equal(hostElement.querySelector('.md-area'), null)
  assert.ok(hostElement.querySelector('.md-preview'))
  assert.ok(hostElement.querySelector('.md-preview ul li').textContent.includes('Роль'))

  await click(hostElement.querySelector('[aria-label="Предпросмотр"]'))
  assert.ok(hostElement.querySelector('.md-area'))
})

test('вставки: добавление через soulInsert и удаление через soulRemove', async () => {
  const feed = fakeTransport()
  const hostElement = await mount(React.createElement(SoulView, { transport: feed.transport }))

  await setValue(hostElement.querySelector('.insert-input'), 'Новое правило роли')
  await click(button(hostElement, 'Добавить'))
  assert.deepEqual(feed.calls.filter((call) => call.name === 'soulInsert').map((call) => call.args), [{ role: 'coder', text: 'Новое правило роли' }])
  assert.equal(hostElement.querySelectorAll('.insert-card').length, 4)
  assert.equal(hostElement.querySelector('.insert-input').value, '')
  assert.ok(texts(hostElement, '.insert-text').at(-1).includes('Новое правило роли'))

  await click(hostElement.querySelector('.insert-remove'))
  assert.deepEqual(feed.calls.filter((call) => call.name === 'soulRemove').map((call) => call.args), [{ role: 'coder', index: 0 }])
  assert.equal(hostElement.querySelectorAll('.insert-card').length, 3)
})

test('сохранение: soulSet, новая версия в истории, кнопка гаснет; отмена возвращает текст', async () => {
  const feed = fakeTransport()
  const hostElement = await mount(React.createElement(SoulView, { transport: feed.transport }))
  const area = hostElement.querySelector('.md-area')
  const save = button(hostElement, 'Сохранить')

  assert.equal(save.disabled, true)
  await setValue(area, 'Новый Соул кодера')
  assert.equal(save.disabled, false)

  await click(button(hostElement, 'Отмена'))
  assert.equal(hostElement.querySelector('.md-area').value, SEED.coder.soul)

  await setValue(hostElement.querySelector('.md-area'), 'Новый Соул кодера')
  await click(button(hostElement, 'Сохранить'))
  assert.deepEqual(feed.calls.filter((call) => call.name === 'soulSet').map((call) => call.args), [{ role: 'coder', text: 'Новый Соул кодера' }])
  assert.equal(hostElement.querySelector('.md-area').value, 'Новый Соул кодера')
  assert.equal(button(hostElement, 'Сохранить').disabled, true)
  assert.ok(hostElement.querySelector('.rs-status').textContent.includes('Сохранено · v4'))
  assert.ok(hostElement.querySelector('.rs-history-pop').textContent.includes('v4'))
})

test('предпросмотр брифа: блоки и число знаков обновляются с текстом', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SoulView, { transport }))

  assert.deepEqual(texts(hostElement, '.brief-label'), ['Соул', 'Вставки', 'Инжект', 'Задание'])
  const expected = briefBlocks(SEED.coder.soul, SEED.coder.insertions)
  const chars = expected.reduce((sum, block) => sum + block.text.length, 0)
  assert.equal(hostElement.querySelector('.brief-meta').textContent, '4 части · ' + chars + ' знаков')
  assert.ok(texts(hostElement, '.brief-text')[1].startsWith('3 вставки:'))

  await setValue(hostElement.querySelector('.md-area'), 'Коротко')
  assert.ok(hostElement.querySelector('.brief-meta').textContent.endsWith(shortChars() + ' знаков'))

  function shortChars() {
    return briefBlocks('Коротко', SEED.coder.insertions).reduce((sum, block) => sum + block.text.length, 0)
  }
})

test('загрузка: до ответа показывается скелетон S10', async () => {
  const transport = { call: () => new Promise(() => {}) }
  const hostElement = await mount(React.createElement(SoulView, { transport }))
  assert.ok(hostElement.querySelector('.state-skeleton'))
  assert.equal(hostElement.querySelector('.role-item'), null)
})

test('ошибка: причина и повтор перезагружают роли', async () => {
  const feed = fakeTransport()
  const failure = Object.assign(new Error('store недоступен'), { code: 'HTTP_500' })
  feed.failWith(failure, { persist: true })
  const hostElement = await mount(React.createElement(SoulView, { transport: feed.transport }))

  assert.ok(hostElement.querySelector('.error-icon'))
  assert.equal(hostElement.querySelector('.state-title').textContent, 'Не удалось загрузить Соул')
  assert.ok(hostElement.textContent.includes('store недоступен'))

  feed.recover()
  await click(button(hostElement, 'Повторить'))
  assert.equal(hostElement.querySelectorAll('.role-item').length, 4)
})

test('не подключено: NOT_CONNECTED - честный заголовок, а не ошибка связи', async () => {
  const feed = fakeTransport()
  feed.failWith(Object.assign(new Error('Инструмент «soul» не подключён к панели'), { code: 'NOT_CONNECTED' }), { persist: true })
  const hostElement = await mount(React.createElement(SoulView, { transport: feed.transport }))

  assert.equal(hostElement.querySelector('.state-title').textContent, 'Соул не подключён')
  assert.ok(hostElement.textContent.includes('нет роута панели'))
  assert.equal(hostElement.querySelector('.offline-bar'), null)
})

test('offline: сбой сети показывает полосу «нет связи»', async () => {
  const feed = fakeTransport()
  feed.failWith(Object.assign(new Error('нет сети'), { code: 'OFFLINE' }), { persist: true })
  const hostElement = await mount(React.createElement(SoulView, { transport: feed.transport }))

  assert.ok(hostElement.querySelector('.offline-bar[role="status"]'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
})

test('реальный транспорт: показ ролей идёт GET /api/orchestrator/soul?role=…', async () => {
  const requests = []
  const fetchImpl = async (url, init) => {
    requests.push({ url, init })
    return new Response(JSON.stringify({ ok: true, role: 'coder', soul: 'Ты кодер.', insertions: [], versions: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  const transport = createTransport({ fetchImpl, location: { search: '' } })
  const hostElement = await mount(React.createElement(SoulView, { transport }))

  assert.equal(requests.length, 4)
  assert.deepEqual(requests.map((request) => request.url), [
    '/api/orchestrator/soul?role=coder',
    '/api/orchestrator/soul?role=reviewer',
    '/api/orchestrator/soul?role=tester',
    '/api/orchestrator/soul?role=orchestrator',
  ])
  assert.ok(requests.every((request) => request.init.method === 'GET'))
  assert.equal(hostElement.querySelector('.md-area').value, 'Ты кодер.')
})

/* ---------- история ---------- */

test('история: список версий, выбор и восстановление пишет новую версию', async () => {
  const feed = fakeTransport()
  const hostElement = await mount(React.createElement(SoulHistoryView, { transport: feed.transport, role: 'coder' }))

  assert.equal(hostElement.querySelectorAll('.hist-item').length, 3)
  assert.equal(hostElement.querySelector('.hist-item.is-selected .hist-version').textContent, 'v3 текущая')
  assert.equal(hostElement.querySelector('.hist-title').textContent, 'Текущая версия')
  assert.equal(hostElement.querySelector('.hist-list-head .tag').textContent, '3 вставки')

  await click([...hostElement.querySelectorAll('.hist-item')].at(-1))
  assert.equal(hostElement.querySelector('.hist-title').textContent, 'Снапшот v1')
  assert.deepEqual(texts(hostElement, '.hist-meta')[2], '16.12.2026, 10:00 · владелец')

  await click(button(hostElement.querySelector('.hist-detail-foot'), 'Восстановить'))
  assert.deepEqual(feed.calls.filter((call) => call.name === 'soulRestore').map((call) => call.args), [{ role: 'coder', version: 1 }])
  assert.equal(hostElement.querySelectorAll('.hist-item').length, 4)
  assert.equal(hostElement.querySelector('.hist-item .hist-version').textContent, 'v4 текущая')
  assert.ok(texts(hostElement, '.hist-version').some((text) => text.startsWith('v1')))
  assert.ok(hostElement.querySelector('.hist-notice').textContent.includes('Восстановлено из v1 как v4'))
  assert.equal(hostElement.querySelector('.hist-title').textContent, 'Снапшот v1')
})

test('история: без версий - пустое состояние S10 с возвратом к ролям', async () => {
  const feed = fakeTransport()
  const hostElement = await mount(React.createElement(SoulHistoryView, { transport: feed.transport, role: 'tester' }))

  assert.equal(hostElement.querySelector('.state-title').textContent, 'Истории версий нет')
  assert.ok(hostElement.textContent.includes('ещё не сохранялся'))
  assert.equal(hostElement.querySelector('.state-body a.btn').getAttribute('href'), '#/settings/soul')
})
