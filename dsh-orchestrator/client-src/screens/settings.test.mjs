/**
 * S6 · settings.jsx: дескриптор маршрута и подмаршруты, разбор дерева настроек,
 * группы реестра, валидация по реестру и экран на фейковом транспорте
 * (loading/error/empty, сохранение settings/change, тост, confirm несохранённого,
 * Соул и история версий). node:test + happy-dom + react-dom/client;
 * JSX модуля грузится esbuild-хуком, как у metrics.test.mjs.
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
const { notConnected, ToolError } = await import('../transport.js')
const {
  SettingsApp, SUBROUTES, SECTIONS, parseSettings, flattenSettings, groupSettings,
  validateDraft, settingMeta, sectionOfPath, pathOfSection, matchesSettingQuery, formatSettingValue,
} = await import('./settings.jsx')
const descriptor = (await import('./settings.jsx')).default

/** Реестр с разными уровнями: ручные, панельный, секрет и deprecated. */
const TREE = {
  agents: { maxSessionMinutes: 45 },
  board: { mode: 'kanban', intakeOpen: true, theme: 'system', doneLimit: 20 },
  git: { token: { set: true } },
  notifications: { volume: 0.5 },
  workers: { reviewWipLimit: 3 },
}

/** Ответ /soul: текст роли, вставка и две версии без текста снапшотов. */
const SOUL = {
  role: 'coder',
  soul: '## Роль\nТы кодер оркестратора.',
  insertions: [{ text: 'Не трогай чужие файлы', author: 'lead', at: '2026-12-18T10:00:00.000Z' }],
  versions: [
    { version: 12, changedBy: 'владелец', changedAt: '2026-12-17T14:20:00.000Z' },
    { version: 11, changedBy: 'lead', changedAt: '2026-12-16T19:20:00.000Z' },
  ],
}

/**
 * Фейковый транспорт панели: settings/soul отдают фикстуры, call пишет вызовы.
 * failSettings/failChange/failSoul подменяют сбой без сети.
 */
function fakeTransport({ tree = TREE, registry = null, soul = SOUL, experiments = null, failSettings = null, failChange = null, failSoul = null } = {}) {
  const calls = []
  const transport = {
    settings: async () => {
      if (failSettings) throw failSettings
      return registry === null
        ? { settings: structuredClone(tree) }
        : { settings: structuredClone(tree), registry: structuredClone(registry) }
    },
    soul: async (role) => {
      if (failSoul) throw failSoul
      return { ...structuredClone(soul), role }
    },
    call: async (name, args) => {
      calls.push({ name, args })
      if (name === 'settingsChange') {
        if (failChange) throw failChange
        return { ok: true, changed: true, key: args.key, new: args.value }
      }
      if (name === 'experimentList') return structuredClone(experiments ?? { experiments: [], history: [] })
      return { ok: true }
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

/** Значение контрола как у пользователя: нативный сеттер + input/change. */
async function setValue(element, value) {
  const tag = element.tagName
  const proto = tag === 'SELECT' ? window.HTMLSelectElement.prototype
    : tag === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new window.Event(tag === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  host?.remove()
  root = null
  host = null
  document.body.innerHTML = ''
})

/* ---------- чистые функции ---------- */

test('дескриптор маршрута и подмаршруты', () => {
  assert.equal(descriptor.path, '/settings')
  assert.equal(descriptor.label, 'Настройки')
  assert.equal(descriptor.Component, SettingsApp)
  assert.deepEqual(Object.keys(descriptor).sort(), ['Component', 'label', 'path'])
  const paths = SUBROUTES.map((route) => route.path)
  for (const required of ['/settings/access', '/settings/experiments', '/settings/soul', '/settings/soul/history', '/sidebar']) {
    assert.ok(paths.includes(required), 'нет подмаршрута ' + required)
  }
  assert.ok(SECTIONS.every((section) => paths.includes(pathOfSection(section.id))))
})

test('путь -> раздел: подмаршруты, хвосты и неизвестный путь', () => {
  assert.equal(sectionOfPath('/settings'), 'models')
  assert.equal(sectionOfPath('/settings/models'), 'models')
  assert.equal(sectionOfPath('/settings/access'), 'access')
  assert.equal(sectionOfPath('/settings/experiments'), 'experiments')
  assert.equal(sectionOfPath('/settings/soul'), 'soul')
  assert.equal(sectionOfPath('/settings/soul/history'), 'soul-history')
  assert.equal(sectionOfPath('/settings/all'), 'all')
  assert.equal(sectionOfPath('/sidebar'), 'sidebar')
  assert.equal(sectionOfPath('/settings/unknown'), 'models')
  assert.equal(pathOfSection('soul-history'), '/settings/soul/history')
  assert.equal(pathOfSection('sidebar'), '/sidebar')
})

test('дерево настроек: известный ключ - лист, секрет - флаг, группа раскрывается', () => {
  const entries = parseSettings({ settings: TREE })
  assert.deepEqual(entries.map((entry) => entry.key), [
    'agents.maxSessionMinutes', 'board.doneLimit', 'board.intakeOpen', 'board.mode', 'board.theme',
    'git.token', 'notifications.volume', 'workers.reviewWipLimit',
  ])
  const secret = entries.find((entry) => entry.key === 'git.token')
  assert.deepEqual(secret.value, { set: true })
  assert.equal(secret.secret, true)
  assert.equal(formatSettingValue(secret.value), 'задан')
  assert.equal(groupSettings(entries).length, 5)

  assert.throws(() => parseSettings(null), /не объект/)
  assert.throws(() => parseSettings({}), /нет дерева settings/)
  assert.throws(() => flattenSettings(null), (error) => error instanceof ToolError && error.code === 'MALFORMED')
})

test('группы реестра по префиксу ключа', () => {
  const groups = groupSettings(parseSettings({ settings: TREE }))
  assert.deepEqual(groups.map((group) => group.prefix), ['agents', 'board', 'git', 'notifications', 'workers'])
  assert.deepEqual(groups[1].entries.map((entry) => entry.key), ['board.doneLimit', 'board.intakeOpen', 'board.mode', 'board.theme'])
})

test('валидация по реестру: границы числа, выбор, JSON и секрет', () => {
  const limit = settingMeta('agents.maxSessionMinutes', 45)
  assert.equal(validateDraft(limit, '45'), null)
  assert.equal(validateDraft(limit, ''), 'Введи число')
  assert.equal(validateDraft(limit, '1441'), 'Не больше 1440')
  const mode = settingMeta('board.mode', 'kanban')
  assert.equal(validateDraft(mode, 'release'), null)
  assert.equal(validateDraft(mode, 'neon'), 'Выбери значение из списка')
  const models = settingMeta('pool.models', [])
  assert.equal(validateDraft(models, '[]'), null)
  assert.equal(validateDraft(models, '{}'), 'Ожидается JSON-массив')
  assert.equal(validateDraft(models, '['), 'Невалидный JSON')
  assert.equal(validateDraft(settingMeta('git.token', { set: true }), ''), 'Введи новый секрет')
})

test('поиск по реестру: ключ, подпись и описание', () => {
  const entries = parseSettings({ settings: TREE })
  assert.equal(entries.filter((entry) => matchesSettingQuery(entry, 'board')).length, 4)
  assert.equal(entries.filter((entry) => matchesSettingQuery(entry, 'лимит Done')).length, 1)
  assert.equal(entries.filter((entry) => matchesSettingQuery(entry, '')).length, entries.length)
})

/* ---------- экран ---------- */

test('экран: раздел доски из GET /settings, навигация и поля', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))

  assert.ok(hostElement.querySelector('.settings-nav'))
  assert.equal(hostElement.querySelector('.set-pane[data-pane="board"]').getAttribute('aria-label'), 'Доска')
  const nav = [...hostElement.querySelectorAll('.set-nav-item')].map((node) => node.textContent)
  assert.equal(nav.length, SECTIONS.length)
  assert.ok(nav.includes('Модели и лимиты'))
  assert.equal(hostElement.querySelector('#set-board-intakeOpen').checked, true)
  const mode = [...hostElement.querySelectorAll('.setall-row[data-setting="board.mode"] .seg button')]
  assert.deepEqual(mode.map((node) => node.textContent), ['Канбан', 'Релизы'])
  assert.equal(mode[0].getAttribute('aria-pressed'), 'true')
  assert.equal(hostElement.querySelector('.setall-row[data-setting="board.doneLimit"] input'), null)
  assert.ok(hostElement.querySelector('.setall-fold.is-deprecated')?.textContent.includes('Устаревшее'))
})

test('сохранение: изменённый ключ уходит одним settings/change, тост и перезагрузка', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))

  await click([...hostElement.querySelectorAll('.setall-row[data-setting="board.mode"] .seg button')][1])
  const save = hostElement.querySelector('.settings-foot .btn-primary')
  assert.equal(save.disabled, false)
  await click(save)
  await flush()

  assert.deepEqual(calls, [{ name: 'settingsChange', args: { key: 'board.mode', value: 'release' } }])
  assert.ok(hostElement.querySelector('.set-toast.is-success'))
  assert.ok(hostElement.textContent.includes('Сохранено настроек: 1'))
})

test('сохранение: два изменённых ключа - по вызову на ключ, оба значения', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/all' }))

  await setValue(hostElement.querySelector('#set-agents-maxSessionMinutes'), '60')
  await setValue(hostElement.querySelector('#set-workers-reviewWipLimit'), '4')
  await click(hostElement.querySelector('.settings-foot .btn-primary'))
  await flush()

  assert.deepEqual(calls.map((call) => call.args), [
    { key: 'agents.maxSessionMinutes', value: 60 },
    { key: 'workers.reviewWipLimit', value: 4 },
  ])
})

test('сохранение: отказ роута показывается у поля и тостом, черновик остаётся', async () => {
  const { transport } = fakeTransport({ failChange: notConnected('settingsChange') })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))

  await click([...hostElement.querySelectorAll('.setall-row[data-setting="board.mode"] .seg button')][1])
  await click(hostElement.querySelector('.settings-foot .btn-primary'))
  await flush()

  const row = hostElement.querySelector('.setall-row[data-setting="board.mode"]')
  assert.ok(row.classList.contains('has-error'))
  assert.ok(row.querySelector('.setall-error').textContent.includes('не подключён'))
  assert.ok(hostElement.querySelector('.set-toast.is-error'))
  assert.equal(row.querySelector('.seg button[aria-pressed="true"]').textContent, 'Релизы')
})

test('ошибка загрузки: панель S10 с причиной и повтором', async () => {
  const { transport } = fakeTransport({ failSettings: new ToolError('INTERNAL', 'store настроек недоступен') })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  assert.ok(hostElement.textContent.includes('store настроек недоступен'))
  assert.ok([...hostElement.querySelectorAll('button')].some((button) => button.textContent.includes('Повторить')))
})

test('нет связи: офлайн-полоса вместо пустого экрана', async () => {
  const { transport } = fakeTransport({ failSettings: new ToolError('OFFLINE', 'Нет связи с панелью оркестратора') })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  assert.ok(hostElement.querySelector('.offline-bar'))
  assert.ok(hostElement.textContent.includes('Нет связи с плагином'))
})

test('доступ: секрет показывается флагом, значение не выводится', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/access' }))
  const row = hostElement.querySelector('.setall-row[data-setting="git.token"]')
  assert.equal(row.querySelector('.setall-secret-value').textContent, 'задан')
  assert.equal(row.querySelector('input[type="password"]').value, '')
})

test('несохранённое: уход из раздела спрашивает, «Остаться» оставляет, «Уйти» переключает', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  await click([...hostElement.querySelectorAll('.setall-row[data-setting="board.mode"] .seg button')][1])

  await click(hostElement.querySelector('[data-nav="data"]'))
  assert.ok(hostElement.querySelector('.set-confirm'))
  assert.ok(hostElement.textContent.includes('Уйти без сохранения?'))

  await click([...hostElement.querySelectorAll('.set-confirm button')].find((button) => button.textContent === 'Остаться'))
  assert.equal(hostElement.querySelector('.set-confirm'), null)
  assert.equal(hostElement.querySelector('.setall-row[data-setting="board.mode"] .seg button[aria-pressed="true"]').textContent, 'Релизы')

  await click(hostElement.querySelector('[data-nav="data"]'))
  await click([...hostElement.querySelectorAll('.set-confirm button')].find((button) => button.textContent === 'Уйти'))
  assert.ok(hostElement.querySelector('.set-pane[data-pane="data"]'))
  assert.equal(hostElement.querySelector('.setall-row[data-setting="board.mode"]'), null)
})

test('все настройки и боковая секция: поиск по реестру', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/sidebar' }))
  assert.ok(hostElement.querySelector('.setall'))
  assert.equal(hostElement.querySelectorAll('.setall-group').length, 5)
  await setValue(hostElement.querySelector('.setall-search'), 'board')
  assert.equal(hostElement.querySelectorAll('.setall-group').length, 1)
  assert.ok(hostElement.textContent.includes('4 из 8'))
})

test('Соул: текст роли из GET /soul, сохранение уходит soul_set', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/soul' }))

  assert.equal(hostElement.querySelectorAll('.role-item').length, 4)
  const area = hostElement.querySelector('.md-area')
  assert.equal(area.value, SOUL.soul)
  assert.equal(hostElement.querySelectorAll('.insert-card').length, 1)

  await setValue(area, SOUL.soul + '\nНовое правило.')
  await click(hostElement.querySelector('.set-row-actions .btn-primary'))
  await flush()
  assert.deepEqual(calls.map((call) => call.name), ['soulSet'])
  assert.equal(calls[0].args.role, 'coder')
  assert.ok(calls[0].args.text.includes('Новое правило.'))
})

test('Эксперименты: журнал из GET /experiments вместо «не подключено»', async () => {
  const { transport } = fakeTransport({
    experiments: {
      experiments: [{ id: 'e1', ruleId: 'experiments.maxConcurrent', status: 'running' }],
      history: [{ id: 7, at: '2026-12-19T10:00:00.000Z', kind: 'start', text: 'старт: experiments.e1' }],
    },
  })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/experiments' }))

  assert.equal(hostElement.textContent.includes('не подключено'), false)
  assert.ok(hostElement.textContent.includes('1 акт. · 1'))
  assert.ok(hostElement.textContent.includes('experiments.maxConcurrent'))
  assert.ok(hostElement.textContent.includes('старт: experiments.e1'))
})

test('Эксперименты: пустой store - пустой журнал, а не «не подключено»', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/experiments' }))

  assert.ok(hostElement.textContent.includes('Экспериментов пока нет'))
  assert.equal(hostElement.textContent.includes('не подключено'), false)
})

test('Соул: вставка удаляется через soulRemove', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/soul' }))

  await click(hostElement.querySelector('.insert-remove'))
  await flush()

  assert.deepEqual(calls, [{ name: 'soulRemove', args: { role: 'coder', index: 0 } }])
})

test('Соул не подключён: честная ошибка вместо выдуманного текста', async () => {
  const { transport } = fakeTransport({ failSoul: notConnected('soul') })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/soul' }))
  assert.ok(hostElement.textContent.includes('Инструмент «soul» не подключён к панели'))
})

test('История версий: список версий, выбор и восстановление', async () => {
  const { transport, calls } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/soul/history' }))

  assert.equal(hostElement.querySelectorAll('.hist-item').length, 2)
  assert.ok(hostElement.querySelector('.hist-detail').textContent.includes('Версия v12'))
  await click([...hostElement.querySelectorAll('.hist-item')][1])
  assert.ok(hostElement.querySelector('.hist-detail').textContent.includes('Версия v11'))
  await click(hostElement.querySelector('.hist-detail .btn-primary'))
  await flush()
  assert.deepEqual(calls, [{ name: 'soulRestore', args: { role: 'coder', version: 11 } }])
})

/* ---------- реестр S6: store + process-config ---------- */

test('реестр хоста: источники, секции и недостающие ключи «не задано»', () => {
  const entries = parseSettings({
    settings: { board: { theme: 'dark' } },
    registry: [
      { source: 'store', key: 'board.theme', value: 'dark', type: 'select', section: 'board', editable: true },
      { source: 'process-config', key: 'process.processWipLimit', value: 4, type: 'number', section: 'models', editable: false, description: 'процессных в работе' },
      { source: 'pool', key: 'process.pool.size', value: 4, type: 'number', section: 'models', editable: false },
    ],
  })
  const byKey = new Map(entries.map((entry) => [entry.key, entry]))
  assert.equal(byKey.get('board.theme').source, 'store')
  assert.equal(byKey.get('process.processWipLimit').source, 'process-config')
  assert.equal(byKey.get('process.processWipLimit').editable, false)
  assert.equal(byKey.get('process.pool.size').source, 'pool')
  assert.equal(byKey.get('board.doneLimit').missing, true)
  assert.equal(byKey.get('board.doneLimit').value, undefined)
})

test('все вкладки S6: хотя бы одна строка или явное «не задано»', async () => {
  for (const section of SECTIONS.filter((item) => item.id !== 'soul')) {
    const { transport } = fakeTransport({ tree: {}, registry: [] })
    const hostElement = await mount(React.createElement(SettingsApp, { transport, route: pathOfSection(section.id) }))
    // k6012: у «Уведомлений» может не быть строк store - раздел не пуст, пока в нём есть переход на экран уведомлений.
    const toNotifications = hostElement.querySelector('a[data-nav="to-notifications"]')
    assert.ok(hostElement.querySelectorAll('.setall-row').length > 0 || hostElement.querySelector('.setall-fold') || toNotifications, 'пустая вкладка ' + section.id)
    assert.ok(hostElement.textContent.includes('не задано') || hostElement.querySelector('.setall-fold') || toNotifications, 'нет ни «не задано», ни фолда на вкладке ' + section.id)
    await act(async () => { root.unmount() })
    host.remove()
    root = null
    host = null
  }
})

test('строка процесса: значение из пула, источник подписан, контрол не редактируется', async () => {
  const registry = [{ source: 'pool', key: 'process.pool.size', value: 4, type: 'number', section: 'models', editable: false, description: 'потолок кодеров' }]
  const { transport } = fakeTransport({ tree: {}, registry })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/models' }))
  const row = hostElement.querySelector('.setall-row[data-setting="process.pool.size"]')
  assert.ok(row)
  assert.ok(row.textContent.includes('pool'))
  assert.ok(row.textContent.includes('потолок кодеров'))
  assert.equal(row.querySelector('input'), null)
  assert.ok(row.textContent.includes('4'))
})

test('доска: колонки приходят строкой реестра и рисуются таблицей', async () => {
  const registry = [{ source: 'store', key: 'board.columns', value: [{ id: 'todo', title: 'Todo', position: 1, wipLimit: 5 }], type: 'json', section: 'board', editable: false }]
  const { transport } = fakeTransport({ tree: {}, registry })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  const row = hostElement.querySelector('.col-settings-row')
  assert.ok(row)
  assert.ok(row.textContent.includes('Todo'))
  assert.equal(row.querySelector('input').value, '5')
})

test('сохранение: значение меняется в источнике и возвращается после перезагрузки', async () => {
  const tree = { agents: { maxSessionMinutes: 45 } }
  const transport = {
    settings: async () => ({ settings: structuredClone(tree) }),
    call: async (name, args) => {
      if (name !== 'settingsChange') return { ok: true }
      const [group, key] = args.key.split('.')
      tree[group][key] = args.value
      return { ok: true, changed: true }
    },
  }
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/models' }))
  await setValue(hostElement.querySelector('#set-agents-maxSessionMinutes'), '60')
  await click(hostElement.querySelector('.settings-foot .btn-primary'))
  await flush()
  assert.equal(tree.agents.maxSessionMinutes, 60)
  assert.equal(hostElement.querySelector('#set-agents-maxSessionMinutes').value, '60')
})

test('сохранение: NEEDS_OWNER_INSTRUCTION открывает поле команды и повтор уходит с ней', async () => {
  const calls = []
  const transport = {
    settings: async () => ({ settings: { agents: { maxSessionMinutes: 45 } } }),
    call: async (name, args) => {
      calls.push({ name, args })
      if (!args.ownerInstruction) throw new ToolError('NEEDS_OWNER_INSTRUCTION', 'нужна команда владельца')
      return { ok: true }
    },
  }
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/models' }))
  await setValue(hostElement.querySelector('#set-agents-maxSessionMinutes'), '60')
  await click(hostElement.querySelector('.settings-foot .btn-primary'))
  await flush()
  const input = hostElement.querySelector('input[aria-label="Команда владельца для agents.maxSessionMinutes"]')
  assert.ok(input)
  await setValue(input, 'подними лимит Done')
  await click([...hostElement.querySelectorAll('button')].find((button) => button.textContent.includes('Повторить с командой')))
  await flush()
  assert.deepEqual(calls.at(-1).args, { key: 'agents.maxSessionMinutes', value: 60, ownerInstruction: 'подними лимит Done' })
})


/* ---------- k5955: уровни, описания, фолды и состояния ---------- */

test('k5955: ручные строки раньше производных, у строки - диапазон, эффект и потребитель', async () => {
  const registry = [
    { source: 'store', key: 'process.pool.size', value: 4, type: 'number', section: 'models', editable: false, description: 'сумма maxWorkers по моделям' },
    { source: 'store', key: 'workers.reviewWipLimit', value: 3, type: 'number', section: 'models', editable: true },
  ]
  const { transport } = fakeTransport({ tree: { workers: { reviewWipLimit: 3 } }, registry })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/models' }))

  const rows = [...hostElement.querySelectorAll('.set-pane[data-pane="models"] .setall-row')]
  const manual = rows.findIndex((row) => row.dataset.setting === 'workers.reviewWipLimit')
  const derived = rows.findIndex((row) => row.dataset.setting === 'process.pool.size')
  assert.ok(manual >= 0 && derived >= 0 && manual < derived, 'ручная строка должна идти раньше производной')
  const row = rows[manual]
  assert.equal(row.dataset.tier, 'manual')
  for (const fact of ['Диапазон', 'Что изменится', 'Кто читает']) assert.ok(row.textContent.includes(fact), 'нет факта ' + fact)
  assert.ok(row.textContent.includes('от 0 до 64'))
  assert.ok(row.textContent.includes('lib/guard'))
  const processRow = rows[derived]
  assert.equal(processRow.dataset.tier, 'derived')
  assert.equal(processRow.querySelector('input, select, textarea'), null)
  assert.ok(processRow.textContent.includes('Производное значение процесса'))
})

test('k5955: board.mode - панельный ручной тумблер с описанием, а не устаревший', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  const row = hostElement.querySelector('.setall-row[data-setting="board.mode"]')
  assert.equal(row.dataset.tier, 'panel')
  assert.ok(row.textContent.includes('панель'))
  assert.ok(row.textContent.includes('Отображение доски'))
  assert.ok(row.textContent.includes('только отображение панели'))
  assert.ok(row.querySelector('.seg'))
  assert.equal(hostElement.querySelector('.setall-fold.is-deprecated')?.textContent.includes('board.mode'), false)
})

test('k5955: устаревшие строки - в свёрнутом фолде, без контрола и с причиной', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  const fold = hostElement.querySelector('.setall-fold.is-deprecated')
  assert.ok(fold)
  assert.equal(fold.querySelector('.setall-fold-summary').getAttribute('aria-expanded'), 'false')
  assert.equal(fold.querySelector('.setall-row'), null)
  await click(fold.querySelector('.setall-fold-summary'))
  assert.equal(fold.querySelector('.setall-fold-summary').getAttribute('aria-expanded'), 'true')
  const row = fold.querySelector('.setall-row[data-setting="board.theme"]')
  assert.equal(row.dataset.tier, 'deprecated')
  assert.equal(row.querySelector('input, select, textarea'), null)
  assert.ok(row.textContent.includes('Устарело'))
})

test('k6012: раздел «Уведомления» ведёт на экран уведомлений, старые ключи - только в устаревшем фолде', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/notifications' }))

  const pane = hostElement.querySelector('.set-pane[data-pane="notifications"]')
  assert.ok(pane)
  assert.ok(pane.textContent.includes('Экран уведомлений'))
  assert.equal(pane.textContent.includes('все ключи устарели'), false)
  const link = pane.querySelector('a[data-nav="to-notifications"]')
  assert.equal(link.getAttribute('href'), '#/notifications')

  const fold = pane.querySelector('.setall-fold.is-deprecated')
  assert.ok(fold)
  await click(fold.querySelector('.setall-fold-summary'))
  const row = fold.querySelector('.setall-row[data-setting="notifications.volume"]')
  assert.equal(row.dataset.tier, 'deprecated')
  assert.equal(row.querySelector('input, select, textarea'), null)
  assert.ok(row.textContent.includes('localStorage'))
})

test('k5955: алиас помечен каноном и не даёт второй контрол', async () => {
  const registry = [{ source: 'store', key: 'review.wipLimit', value: 2, type: 'number', section: 'models', editable: true }]
  const { transport } = fakeTransport({ tree: {}, registry })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/models' }))
  const row = hostElement.querySelector('.setall-row[data-setting="review.wipLimit"]')
  assert.equal(row.dataset.tier, 'alias')
  assert.equal(row.querySelector('input'), null)
  assert.ok(row.textContent.includes('канон workers.reviewWipLimit'))
})

test('k5955: незаданная ручная настройка задаётся из строки «Задать» и сохраняется', async () => {
  const { transport, calls } = fakeTransport({ tree: {}, registry: [] })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/models' }))
  const row = () => hostElement.querySelector('.setall-row[data-setting="workers.reviewFirst"]')
  assert.ok(row().textContent.includes('не задано'))
  await click([...row().querySelectorAll('button')].find((button) => button.textContent === 'Задать'))
  const input = hostElement.querySelector('#set-workers-reviewFirst')
  assert.ok(input)
  await click(input)
  await click([...row().querySelectorAll('.setall-actions button')].find((button) => button.textContent === 'Сохранить'))
  await flush()
  assert.deepEqual(calls, [{ name: 'settingsChange', args: { key: 'workers.reviewFirst', value: true } }])
})

test('k5955: пустой реестр - пустое состояние, а не пустой экран', async () => {
  const { transport } = fakeTransport({ tree: {} })
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  assert.ok(hostElement.textContent.includes('Настроек нет'))
})

test('k5955: загрузка - скелет, пока транспорт не ответил', async () => {
  const transport = { settings: () => new Promise(() => {}), call: async () => ({}) }
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/board' }))
  assert.ok(hostElement.querySelector('.orch-states'))
  assert.equal(hostElement.querySelector('.set-pane'), null)
})

test('k5955: фильтр «Все настройки» по уровню строки', async () => {
  const { transport } = fakeTransport()
  const hostElement = await mount(React.createElement(SettingsApp, { transport, route: '/settings/all' }))
  const filter = (label) => [...hostElement.querySelectorAll('.setall-filter')].find((button) => button.textContent.startsWith(label))
  assert.ok(filter('Все'))
  await click(filter('Устаревшие'))
  const deprecated = [...hostElement.querySelectorAll('.setall-row')]
  assert.equal(deprecated.length, 3)
  assert.ok(deprecated.every((row) => row.dataset.tier === 'deprecated'))
  await click(filter('Ручные'))
  const manual = [...hostElement.querySelectorAll('.setall-row')]
  assert.ok(manual.length > 0)
  assert.ok(manual.every((row) => row.dataset.tier === 'manual' || row.dataset.tier === 'panel'))
})
