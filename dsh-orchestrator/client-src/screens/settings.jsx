/**
 * S6 · Настройки: страница 06-settings макета provisions/orchestrator-panel-app
 * плюс S6.8 «Роли и Соул» (06b) и «История версий» (06c): разметка и CSS
 * разделов перенесены из макета, данные - с мока на реальные роуты панели.
 *
 * Маршруты: /settings (модели и лимиты по умолчанию), /settings/access,
 * /settings/experiments, /settings/soul, /settings/soul/history, /settings/all
 * и компактная секция «Все настройки» для /sidebar. path - hash-адрес: панель
 * живёт в iframe и не подключает react-router (так же устроен shell.jsx).
 *
 * Данные - только реальный транспорт client-src/transport.js: GET /settings
 * (дерево ключей реестра, секреты - только «задан/не задан») и POST /settings/change.
 * Роут смены вызывается через transport.call('settingsChange', ...): в карту ROUTES
 * транспорта он попадает при интеграции, а до неё честно отвечает NOT_CONNECTED.
 * Соул - GET /soul и soul_set / soul_insert / soul_restore тем же call.
 * Чего у панели нет (каталог профиля DSH, WIP колонок, показ и перевыпуск data-токена,
 * backup/prune, перенос и health реестра), экран пишет «не подключено» и не выдумывает
 * данные; журнал экспериментов читается GET /experiments.
 *
 * Валидация значения - по клиентской копии реестра §6.6: сервер проверяет то же
 * самое и остаётся единственным судьёй, копия нужна для подсказки до запроса.
 * CSS живёт строкой в styles/settings-css.js: сборка клиента - esbuild без CSS-загрузчика.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import SETTINGS_CSS from '../styles/settings-css.js'
import { createTransport, notConnected, ToolError } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'
import { Component as SettingsAccess } from './access.jsx'
import {
  REGISTRY, TIER_ORDER, TIERS, defaultDraft, derivedGroupOf, derivedGroupTitle, describeConsumer,
  describeEffect, describeRange, partitionEntries, readonlyReasonOf, settingMeta, tierOf,
} from './settings-catalog.mjs'

/** Реестр строки живёт в каталоге; экранный модуль оставляет прежний публичный экспорт. */
export { settingMeta } from './settings-catalog.mjs'

/** Главный маршрут экрана: остальные - разделы и подстраницы. */
export const path = '/settings'
export const label = 'Настройки'

/** Роли Соула: порядок и подписи - 06b-roles-soul макета. */
export const ROLES = Object.freeze([
  Object.freeze({ id: 'coder', name: 'Кодер', icon: 'i-cpu' }),
  Object.freeze({ id: 'reviewer', name: 'Ревьюер', icon: 'i-eye' }),
  Object.freeze({ id: 'tester', name: 'Тестировщик', icon: 'i-shield' }),
  Object.freeze({ id: 'orchestrator', name: 'Оркестратор', icon: 'i-user' }),
])

/** Разделы S6: id маршрута, подпись навигации и заголовок панели. */
export const SECTIONS = Object.freeze([
  Object.freeze({ id: 'models', nav: 'Модели и лимиты', icon: 'i-cpu', title: 'Модели и лимиты', description: 'Пул воркеров, лимиты и политика ревью. Ручные настройки сверху, производные значения - ниже.' }),
  Object.freeze({ id: 'board', nav: 'Доска', icon: 'i-board', title: 'Доска', description: 'Поведение доски и отображение в панели. Устаревшие ключи - в свёрнутом разделе.' }),
  Object.freeze({ id: 'automation', nav: 'Автоматизация', icon: 'i-bolt', title: 'Автоматизация', description: 'Права, lite-поток, бриф, тик и согласования владельца.' }),
  Object.freeze({ id: 'release', nav: 'Релиз и проверки', icon: 'i-flag', title: 'Релиз и проверки', description: 'Ветки, проверки, пуш и мерж, ворота процесса.' }),
  Object.freeze({ id: 'flow', nav: 'Флоу и типы', icon: 'i-layers', title: 'Флоу и типы', description: 'Ручной режим флоу и типы карточек; пресеты - только если заданы.' }),
  Object.freeze({ id: 'experiments', nav: 'Эксперименты', icon: 'i-activity', title: 'Эксперименты', description: 'Параметры экспериментальной петли, жизненный цикл улучшений и журнал.' }),
  Object.freeze({ id: 'access', nav: 'Доступ', icon: 'i-key', title: 'Доступ', description: 'Git-токен и доступ к данным: секреты показываются флагом, служебные ключи - только просмотр.' }),
  Object.freeze({ id: 'notifications', nav: 'Уведомления', icon: 'i-bell', title: 'Уведомления', description: 'Экран уведомлений и старые ключи store. Каналы, звук и громкость настраиваются на экране уведомлений и хранятся в браузере; ключи notifications.* не читаются и показаны только для старых БД.' }),
  Object.freeze({ id: 'data', nav: 'Данные', icon: 'i-database', title: 'Данные', description: 'Хранилище, журналы процесса и маркер миграции доски.' }),
  Object.freeze({ id: 'all', nav: 'Все настройки', icon: 'i-sliders', title: 'Все настройки', description: 'Полный реестр: ручные сверху, справочные и устаревшие ниже; поиск и фильтр по уровню.' }),
  Object.freeze({ id: 'soul', nav: 'Роли и Соул', icon: 'i-user', title: 'Роли и Соул', description: 'Соул владельца, вставки оркестратора и история версий.' }),
])

/** Адрес раздела: hash-путь, который понимает sectionOfPath. */
export const PATH_BY_SECTION = Object.freeze(Object.fromEntries(SECTIONS.map((section) => [
  section.id,
  section.id === 'models' ? '/settings/models' : '/settings/' + section.id,
])))

/** Подмаршруты экрана для регистрации: каждый открывает тот же Component со своим путём. */
export const SUBROUTES = Object.freeze([
  ...SECTIONS.map((section) => Object.freeze({ path: PATH_BY_SECTION[section.id], label: section.nav })),
  Object.freeze({ path: '/settings/soul/history', label: 'История версий' }),
  Object.freeze({ path: '/sidebar', label: 'Все настройки в боковой панели' }),
])

/* ---------- дерево настроек -> плоские ключи ---------- */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Секрет с провода: {set} вместо значения - значение не покидает сервер (§6.8). */
function isSecretMark(value) {
  return isPlainObject(value) && Object.keys(value).length === 1 && typeof value.set === 'boolean'
}

/**
 * Плоский список ключей из дерева setting_show: группа раскрывается, а значение
 * известного ключа (массив, объект) остаётся листом. Секрет - флаг {set}.
 */
export function flattenSettings(tree, prefix = '') {
  if (!isPlainObject(tree)) throw new ToolError('MALFORMED', 'Дерево настроек - не объект')
  const entries = []
  for (const [name, value] of Object.entries(tree)) {
    const key = prefix ? prefix + '.' + name : name
    const leaf = REGISTRY.has(key) || isSecretMark(value) || !isPlainObject(value) || Object.keys(value).length === 0
    if (leaf) entries.push({ key, value, secret: isSecretMark(value) })
    else entries.push(...flattenSettings(value, key))
  }
  return entries.sort((left, right) => left.key.localeCompare(right.key))
}

/** Строка реестра хоста: key обязателен, остальные поля контракта - с дефолтами. */
function registryEntryOf(raw) {
  if (!isPlainObject(raw) || typeof raw.key !== 'string' || !raw.key) return null
  return {
    key: raw.key,
    value: raw.value,
    secret: isSecretMark(raw.value),
    source: typeof raw.source === 'string' ? raw.source : 'store',
    type: typeof raw.type === 'string' ? raw.type : null,
    section: typeof raw.section === 'string' ? raw.section : null,
    editable: raw.editable !== false,
    deprecated: raw.deprecated === true,
    description: typeof raw.description === 'string' ? raw.description : '',
  }
}

/**
 * Ответ роута /settings -> записи формы. Новый контракт {settings, registry}: реестр хоста
 * главный, дерево добавляет ключи, которых в нём нет. Старый ответ только с деревом работает
 * как раньше. При полном реестре недостающие ключи клиентского реестра добавляются строкой
 * «не задано», чтобы вкладка не была пустой.
 */
export function parseSettings(value) {
  if (!isPlainObject(value)) throw new ToolError('MALFORMED', 'Ответ настроек - не объект')
  const registry = Array.isArray(value.registry) ? value.registry.map(registryEntryOf).filter(Boolean) : null
  if (registry === null && !isPlainObject(value.settings)) throw new ToolError('MALFORMED', 'В ответе нет дерева settings')
  const entries = new Map()
  for (const entry of registry ?? []) entries.set(entry.key, entry)
  if (isPlainObject(value.settings)) {
    for (const entry of flattenSettings(value.settings)) if (!entries.has(entry.key)) entries.set(entry.key, entry)
  }
  if (registry !== null) {
    for (const key of REGISTRY.keys()) {
      if (!entries.has(key)) entries.set(key, { key, value: undefined, missing: true, source: 'store', editable: false })
    }
  }
  return [...entries.values()].sort((left, right) => left.key.localeCompare(right.key))
}

/** GET /settings через транспорт панели. */
export async function loadSettings(transport) {
  return parseSettings(await transport.settings())
}

/** Значение одинаково: порядок ключей объекта не делает поле изменённым. */
function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']'
  if (isPlainObject(value)) {
    return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

/** Черновик по умолчанию: JSON - текстом редактора, секрет - пустым вводом, «не задано» - старт контрола. */
export function initialDraft(meta, entry) {
  if (meta.kind === 'secret') return ''
  if (meta.kind === 'readonly') return ''
  if (entry.value === undefined) return defaultDraft(meta)
  if (meta.kind === 'json') return JSON.stringify(entry.value, null, 2)
  return entry.value
}

/** Один ключ формы: метаданные реестра, черновик и признак правки. */
export function fieldView(entry, drafts) {
  const meta = settingMeta(entry.key, entry.value, entry)
  const edited = Object.prototype.hasOwnProperty.call(drafts, entry.key)
  const draft = edited ? drafts[entry.key] : initialDraft(meta, entry)
  return { entry, meta, draft, edited, dirty: edited && isDirty(entry, meta, draft) }
}

/** Черновик отличается от сохранённого значения. */
export function isDirty(entry, meta, draft) {
  if (meta.kind === 'readonly') return false
  if (meta.kind === 'secret') return typeof draft === 'string' && draft !== ''
  try {
    return stableJson(toValue(meta, draft)) !== stableJson(entry.value)
  } catch {
    return true
  }
}

/** Черновик -> значение запроса: число числом, JSON разобранным. */
export function toValue(meta, draft) {
  if (meta.kind === 'number') {
    if (typeof draft === 'string' && draft.trim() === '') return Number.NaN
    return Number(draft)
  }
  if (meta.kind === 'json') return typeof draft === 'string' ? JSON.parse(draft) : draft
  return draft
}

/** Клиентская проверка до запроса: реестр сервера остаётся единственным судьёй. */
export function validateDraft(meta, draft) {
  switch (meta.kind) {
    case 'readonly':
      return 'Ключ только для чтения'
    case 'boolean':
      return typeof draft === 'boolean' ? null : 'Включи или выключи'
    case 'number': {
      if (draft === '' || draft === null || draft === undefined) return 'Введи число'
      const value = Number(draft)
      if (!Number.isFinite(value)) return 'Введи число'
      if (meta.integer && !Number.isInteger(value)) return 'Нужно целое число'
      if (meta.min !== undefined && value < meta.min) return 'Не меньше ' + meta.min
      if (meta.max !== undefined && value > meta.max) return 'Не больше ' + meta.max
      return null
    }
    case 'select':
      return (meta.options ?? []).includes(String(draft)) ? null : 'Выбери значение из списка'
    case 'string':
      return typeof draft === 'string' && draft.trim() ? null : 'Строка не может быть пустой'
    case 'secret':
      return typeof draft === 'string' && draft ? null : 'Введи новый секрет'
    case 'json': {
      let parsed
      try {
        parsed = typeof draft === 'string' ? JSON.parse(draft) : draft
      } catch {
        return 'Невалидный JSON'
      }
      if (meta.valueType === 'array' && !Array.isArray(parsed)) return 'Ожидается JSON-массив'
      if (meta.valueType === 'object' && !isPlainObject(parsed)) return 'Ожидается JSON-объект'
      return null
    }
    default:
      return null
  }
}

/** Показ значения: секрет - флаг, пустая строка - «не задан», сложное - JSON. */
export function formatSettingValue(value) {
  if (value === undefined) return 'не задано'
  if (isSecretMark(value)) return value.set ? 'задан' : 'не задан'
  if (value === '') return 'не задан'
  if (value !== null && typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** Единица измерения по ключу: реестр §6.6 не хранит её отдельным полем. */
export function unitOf(key) {
  if (/(Minutes|Min)$/.test(key)) return 'мин'
  if (/Sec$/.test(key)) return 'сек'
  if (/Tokens$/.test(key)) return 'токенов'
  if (/Days$/.test(key)) return 'дней'
  if (/Pct$/.test(key)) return '%'
  if (/Bytes$/.test(key)) return 'байт'
  if (/Mb$/.test(key)) return 'МБ'
  if (key === 'experiments.killCriterion') return 'доля'
  return ''
}

/** Подпись типа для строки реестра. */
export function kindLabel(kind) {
  switch (kind) {
    case 'boolean': return 'переключатель'
    case 'number': return 'число'
    case 'select': return 'выбор'
    case 'string': return 'строка'
    case 'secret': return 'секрет'
    case 'json': return 'JSON'
    default: return 'только чтение'
  }
}

/** Группы по префиксу ключа: секции реестра идут по алфавиту. */
export function groupSettings(entries) {
  const groups = new Map()
  for (const entry of entries) {
    const dot = entry.key.indexOf('.')
    const prefix = dot > 0 ? entry.key.slice(0, dot) : 'общие'
    const list = groups.get(prefix) ?? []
    list.push(entry)
    groups.set(prefix, list)
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([prefix, list]) => ({ prefix, entries: list }))
}

/** Ошибка транспорта -> копия состояния S10: причина и подсказка по коду. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return { message, hint: 'У инструмента нет роута панели: проверьте, что плагин оркестратора загружен.' }
  }
  if (cause?.code === 'MALFORMED') {
    return { message, hint: 'Ответ не совпал с контрактом: обновите панель и плагин.' }
  }
  return { message }
}

/* ---------- запись: граница транспорта ---------- */

/**
 * Записать одно значение. Роут POST /settings/change один ключ на вызов, поэтому
 * «Сохранить» шлёт по вызову на изменённый ключ, а не пачку: иначе часть ключей
 * потерялась бы молча. Пока роута нет в ROUTES транспорта - честный NOT_CONNECTED.
 */
export async function changeSetting(transport, key, value, ownerInstruction) {
  if (typeof transport?.call !== 'function') throw notConnected('settingsChange')
  const args = { key, value }
  if (typeof ownerInstruction === 'string' && ownerInstruction.trim()) args.ownerInstruction = ownerInstruction.trim()
  return transport.call('settingsChange', args)
}

/** Инструмент панели через тот же общий call: soul_set, soul_insert, soul_restore. */
async function callTool(transport, name, args) {
  if (typeof transport?.call !== 'function') throw notConnected(name)
  return transport.call(name, args)
}

/* ---------- маршрут: hash без react-router, как в shell.jsx ---------- */

function readPath() {
  const hash = String(globalThis.location?.hash ?? '').replace(/^#/, '')
  return hash.startsWith('/') ? hash : '/settings'
}

/** Текущий путь экрана: начальный из пропа (тесты) или из hash, дальше - hashchange. */
export function useRoutePath(initial) {
  const [current, setCurrent] = useState(() => initial ?? readPath())
  useEffect(() => {
    const onChange = () => setCurrent(readPath())
    globalThis.addEventListener?.('hashchange', onChange)
    return () => globalThis.removeEventListener?.('hashchange', onChange)
  }, [])
  const navigate = useCallback((next) => {
    setCurrent(next)
    if (!initial && globalThis.location) globalThis.location.hash = next
  }, [initial])
  return [current, navigate]
}

/** Раздел по пути: /settings без хвоста - «Модели и лимиты», как состояние models макета. */
export function sectionOfPath(path) {
  const clean = String(path ?? '').replace(/\/+$/, '') || '/settings'
  if (clean === '/sidebar') return 'sidebar'
  const match = /^\/settings(?:\/(.*))?$/.exec(clean)
  if (!match) return 'models'
  const rest = match[1] ?? ''
  if (!rest) return 'models'
  if (rest === 'soul') return 'soul'
  if (rest === 'soul/history') return 'soul-history'
  return SECTIONS.some((section) => section.id === rest) ? rest : 'models'
}

/** Путь раздела для навигации и подмаршрутов. */
export function pathOfSection(id) {
  if (id === 'sidebar') return '/sidebar'
  if (id === 'soul-history') return '/settings/soul/history'
  return PATH_BY_SECTION[id] ?? '/settings'
}

/* ---------- модель настроек ---------- */

/**
 * Настройки из транспорта плюс черновики одной формы: загрузка, по одному
 * settings/change на изменённый ключ, тост и сброс.
 */
function useSettings(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [drafts, setDrafts] = useState({})
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [instructions, setInstructions] = useState({})
  const [needsInstruction, setNeedsInstruction] = useState({})
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.entries ? prev : { status: 'loading' }))
    loadSettings(transport).then(
      (entries) => {
        if (alive) setState({ status: entries.length ? 'ready' : 'empty', entries })
      },
      (cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastEntries: prev.entries ?? prev.lastEntries,
        }))
      },
    )
    return () => { alive = false }
  }, [transport, attempt])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  const entries = state.entries ?? state.lastEntries ?? []
  const views = useMemo(() => new Map(entries.map((entry) => [entry.key, fieldView(entry, drafts)])), [entries, drafts])
  const dirtyKeys = useMemo(
    () => [...views.values()].filter((view) => view.dirty).map((view) => view.entry.key).sort(),
    [views],
  )

  const setDraft = useCallback((key, value) => {
    setDrafts((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setToast(null)
  }, [])

  const resetDraft = useCallback((key) => {
    setDrafts((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const discard = useCallback(() => {
    setDrafts({})
    setErrors({})
    setInstructions({})
    setNeedsInstruction({})
  }, [])

  const setInstruction = useCallback((key, text) => {
    setInstructions((prev) => ({ ...prev, [key]: text }))
  }, [])

  /** Успех снимает запрос команды владельца: следующая правка снова обычная. */
  const clearInstruction = useCallback((key) => {
    setInstructions((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setNeedsInstruction((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const save = useCallback(async (only) => {
    const keys = (only ?? dirtyKeys).filter((key) => views.get(key)?.dirty)
    if (!keys.length) return true
    const problems = {}
    for (const key of keys) {
      const problem = validateDraft(views.get(key).meta, views.get(key).draft)
      if (problem) problems[key] = problem
    }
    if (Object.keys(problems).length) {
      setErrors((prev) => ({ ...prev, ...problems }))
      setToast({ tone: 'error', text: 'Есть ошибки: исправь поля с красной отметкой' })
      return false
    }
    setSaving(true)
    let saved = 0
    let failed = false
    for (const key of keys) {
      const view = views.get(key)
      try {
        await changeSetting(transport, key, toValue(view.meta, view.draft), instructions[key])
        saved += 1
        resetDraft(key)
        clearInstruction(key)
      } catch (cause) {
        failed = true
        const message = cause?.message ?? String(cause)
        setErrors((prev) => ({ ...prev, [key]: message }))
        if (cause?.code === 'NEEDS_OWNER_INSTRUCTION') setNeedsInstruction((prev) => ({ ...prev, [key]: true }))
        setToast({ tone: 'error', text: message })
        break
      }
    }
    setSaving(false)
    if (saved) {
      setToast({ tone: 'success', text: 'Сохранено настроек: ' + saved })
      reload()
    }
    return !failed
  }, [clearInstruction, dirtyKeys, instructions, reload, resetDraft, transport, views])

  return {
    state, entries, views, dirtyKeys, errors, saving, toast, instructions, needsInstruction,
    setToast, setDraft, resetDraft, setInstruction, discard, save, reload,
  }
}

/* ---------- модель Соула ---------- */

/** Ответ /soul: текст, вставки и версии (версии без текста снапшота). */
export function parseSoul(value) {
  if (!isPlainObject(value)) throw new ToolError('MALFORMED', 'Ответ Соула - не объект')
  return {
    role: typeof value.role === 'string' ? value.role : '',
    soul: typeof value.soul === 'string' ? value.soul : '',
    insertions: Array.isArray(value.insertions) ? value.insertions : [],
    versions: Array.isArray(value.versions) ? value.versions : [],
  }
}

/** Соул роли из GET /soul: loading -> ready, сбой -> error | offline. */
function useSoul(transport, role) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data ? prev : { status: 'loading' }))
    if (typeof transport?.soul !== 'function') {
      setState({ status: 'error', error: { message: 'Транспорт не умеет читать Соул: нет метода soul' } })
      return undefined
    }
    transport.soul(role).then(
      (value) => {
        if (alive) setState({ status: 'ready', data: parseSoul(value) })
      },
      (cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastData: prev.data ?? prev.lastData,
        }))
      },
    )
    return () => { alive = false }
  }, [transport, role, attempt])

  return [state, reload]
}

/* ---------- контролы формы ---------- */

/** Честный пробел: роут или инструмент панели этого не отдаёт. */
function NotConnected({ what }) {
  return <p className="field-hint hint-lock"><i className="i i-lock" aria-hidden="true" />не подключено: {what}</p>
}

function Switch({ id, checked, onChange, label, disabled }) {
  return (
    <label className="switch" data-tip={label + (disabled ? ' · недоступно' : '')}>
      <input
        id={id}
        type="checkbox"
        checked={checked === true}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-track" />
    </label>
  )
}

function Seg({ label, value, options, labels, onChange, disabled }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button data-tip={'Выбрать: ' + (labels?.[option] ?? option)}
          key={option}
          type="button"
          className={option === value ? 'is-active' : undefined}
          aria-pressed={option === value}
          disabled={disabled}
          onClick={() => onChange(option)}
        >
          {labels?.[option] ?? option}
        </button>
      ))}
    </div>
  )
}

function NumberControl({ id, meta, draft, invalid, onChange }) {
  const input = (
    <input
      id={id}
      className="input"
      type="number"
      min={meta.min}
      max={meta.max}
      step={meta.integer ? 1 : 'any'}
      value={draft}
      aria-invalid={invalid}
      onChange={(event) => onChange(event.target.value)}
    />
  )
  const unit = meta.unit ?? ''
  return unit ? <div className="unit-input">{input}<span>{unit}</span></div> : input
}

function SelectControl({ id, meta, draft, invalid, onChange }) {
  return (
    <div className="select-wrap">
      <select id={id} className="select" value={String(draft)} aria-invalid={invalid} onChange={(event) => onChange(event.target.value)}>
        {(meta.options ?? []).map((option) => <option key={option} value={option}>{meta.labels?.[option] ?? option}</option>)}
      </select>
      <i className="i i-chev-down" aria-hidden="true" />
    </div>
  )
}

function TextControl({ id, draft, invalid, onChange }) {
  return (
    <input
      id={id}
      className="input"
      type="text"
      value={String(draft ?? '')}
      aria-invalid={invalid}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

function JsonControl({ id, meta, draft, invalid, onChange }) {
  return (
    <textarea
      id={id}
      className="set-json"
      aria-label={meta.label}
      aria-invalid={invalid}
      spellCheck={false}
      value={String(draft ?? '')}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

/** Секрет: текущее значение - только флаг, ввод - новое значение. */
function SecretControl({ id, entry, draft, invalid, onChange }) {
  const set = isSecretMark(entry.value) && entry.value.set === true
  return (
    <div className="setall-secret">
      <code className={'setall-secret-value' + (set ? '' : ' is-empty')}>{set ? 'задан' : 'не задан'}</code>
      <input
        id={id}
        className="input"
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder="Новое значение"
        aria-invalid={invalid}
        value={typeof draft === 'string' ? draft : ''}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

/* ---------- редактор списка объектов (pool.models, release.checks, flow.types) ---------- */

const LIST_SPECS = Object.freeze({
  'pool.models': {
    addLabel: 'Добавить модель',
    empty: { model: '', count: 1, maxWorkers: 1, supportsImages: false },
    columns: [
      { key: 'model', label: 'Модель', type: 'text', width: 'minmax(140px, 1fr)' },
      { key: 'supportsImages', label: 'Картинки', type: 'switch', width: '72px' },
      { key: 'count', label: 'Слотов', type: 'number', min: 0, max: 32, width: '72px' },
      { key: 'maxWorkers', label: 'maxWorkers', type: 'number', min: 0, max: 64, width: '88px' },
    ],
  },
  'release.checks': {
    addLabel: 'Добавить проверку',
    empty: { name: '', command: '', required: true, timeoutMin: 5, when: 'pre-push' },
    columns: [
      { key: 'required', label: 'Обяз.', type: 'switch', width: '64px' },
      { key: 'name', label: 'Проверка', type: 'text', width: 'minmax(110px, 0.9fr)' },
      { key: 'command', label: 'Команда', type: 'text', width: 'minmax(150px, 1.4fr)' },
      { key: 'timeoutMin', label: 'Таймаут', type: 'number', min: 1, max: 120, width: '80px' },
      { key: 'when', label: 'when', type: 'select', options: ['pre-push', 'post-merge'], width: '110px' },
    ],
  },
  'flow.types': {
    addLabel: 'Добавить тип',
    empty: { name: '', color: '#93C5FD', preset: 'standard', testing: false, needsImages: false },
    columns: [
      { key: 'name', label: 'Тип', type: 'text', width: 'minmax(120px, 1fr)' },
      { key: 'color', label: 'Цвет', type: 'color', width: '48px' },
      { key: 'preset', label: 'Пресет', type: 'text', width: 'minmax(100px, 0.8fr)' },
      { key: 'testing', label: 'Testing', type: 'switch', width: '64px' },
      { key: 'needsImages', label: 'Картинки', type: 'switch', width: '72px' },
    ],
  },
})

function ListCell({ column, value, label, onChange }) {
  if (column.type === 'switch') return <Switch checked={value === true} label={label} onChange={onChange} />
  if (column.type === 'number') {
    return <input className="input input-sm" type="number" min={column.min} max={column.max} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} />
  }
  if (column.type === 'select') {
    return (
      <div className="select-wrap">
        <select className="select dense" value={String(value ?? '')} aria-label={label} onChange={(event) => onChange(event.target.value)}>
          {(column.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <i className="i i-chev-down" aria-hidden="true" />
      </div>
    )
  }
  if (column.type === 'color') {
    return <input className="type-color" type="color" value={String(value ?? '#000000')} aria-label={label} onChange={(event) => onChange(event.target.value)} />
  }
  return <input className="input input-sm" type="text" value={String(value ?? '')} aria-label={label} onChange={(event) => onChange(event.target.value)} />
}

/** Список объектов с добавлением, удалением и правкой полей: одно значение settings. */
function ListEditor({ keyName, spec, value, onChange }) {
  const rows = Array.isArray(value) ? value : []
  const patch = (index, column, next) => onChange(rows.map((row, i) => (i === index ? { ...row, [column]: next } : row)))
  const grid = { gridTemplateColumns: spec.columns.map((column) => column.width ?? 'minmax(80px, 1fr)').join(' ') + ' 28px' }
  return (
    <div className="set-models">
      <div className="set-model-row set-model-head" style={grid}>
        {spec.columns.map((column) => <span key={column.key}>{column.label}</span>)}
        <span />
      </div>
      {rows.length === 0 ? <p className="field-hint">Список пуст.</p> : null}
      {rows.map((row, index) => (
        <div className="set-model-row" key={index} data-row={index} style={grid}>
          {spec.columns.map((column) => (
            <ListCell
              key={column.key}
              column={column}
              value={row?.[column.key]}
              label={keyName + '[' + index + '].' + column.key}
              onChange={(next) => patch(index, column.key, next)}
            />
          ))}
          <button data-tip={'Удалить строку ' + (index + 1) + ' из ' + keyName} className="btn-icon" type="button" aria-label={'Удалить строку ' + (index + 1)} onClick={() => onChange(rows.filter((_, i) => i !== index))}>
            <i className="i i-trash" aria-hidden="true" />
          </button>
        </div>
      ))}
      <div>
        <button data-tip={'Добавить строку в ' + keyName} className="btn btn-secondary btn-sm" type="button" onClick={() => onChange([...rows, { ...spec.empty }])}>
          <i className="i i-plus" aria-hidden="true" />{spec.addLabel}
        </button>
      </div>
    </div>
  )
}

/** Подписи источников строки реестра: store - сама БД, остальное - файлы процесса. */
const SOURCE_LABELS = Object.freeze({ store: 'store', 'process-config': 'process-config', pool: 'pool' })

/** Значение read-only строки: короткое - тегом, длинное (JSON процесса) - кодом. */
function ReadonlyControl({ entry }) {
  const text = entry.value !== null && typeof entry.value === 'object' && !isSecretMark(entry.value)
    ? JSON.stringify(entry.value, null, 2)
    : formatSettingValue(entry.value)
  return text.length > 80
    ? <code className="setall-value">{text}</code>
    : <span className="tag">{text}</span>
}

/** Пояснение под фолдом: почему строки ниже не редактируются. */
function FoldHint({ tier }) {
  if (tier === 'deprecated') {
    return <p className="setall-fold-hint">Значение принимается и валидируется ради старых БД, но код его не читает: менять бессмысленно. Причина у каждой строки.</p>
  }
  if (tier === 'derived') {
    return <p className="setall-fold-hint">Это производные значения (считаются из store, файлов процесса и констант) и служебные ключи. Менять их здесь нечем: источник указан в причине у каждой строки.</p>
  }
  return null
}

/** Одна строка реестра: уровень, ключ, описание, факты, контрол и действия. */
function SettingBlock({ view, error, onChange, onReset, onSave, saving, needsInstruction, instruction, onInstruction }) {
  const { entry, meta, draft, dirty, edited } = view
  const id = 'set-' + entry.key.replace(/[^a-z0-9]+/gi, '-')
  const invalid = Boolean(error)
  const tier = tierOf(entry.key, meta, entry)
  const tierInfo = TIERS[tier]
  const canEdit = tier === 'manual' || tier === 'panel'
  const lock = readonlyReasonOf(entry.key, meta, entry)
  const showLock = lock && tier !== 'deprecated' && tier !== 'alias'
  const waitingToStart = canEdit && entry.missing === true && !edited
  let control

  if (!canEdit) {
    control = <ReadonlyControl entry={entry} />
  } else if (waitingToStart) {
    control = (
      <div className="setall-actions">
        <button data-tip="Подставить значение по умолчанию из реестра" className="btn btn-secondary btn-sm" type="button" onClick={() => onChange(defaultDraft(meta))}>Задать</button>
        <span className="setall-default">не задано · действует значение по умолчанию</span>
      </div>
    )
  } else {
    switch (meta.kind) {
      case 'boolean':
        control = <Switch id={id} checked={draft === true} label={meta.label} onChange={onChange} />
        break
      case 'number':
        control = <NumberControl id={id} meta={{ ...meta, unit: meta.unit ?? unitOf(entry.key) }} draft={draft} invalid={invalid} onChange={onChange} />
        break
      case 'select':
        control = (meta.options ?? []).length <= 3
          ? <Seg label={meta.label} value={String(draft)} options={meta.options ?? []} labels={meta.labels} onChange={onChange} />
          : <SelectControl id={id} meta={meta} draft={draft} invalid={invalid} onChange={onChange} />
        break
      case 'secret':
        control = <SecretControl id={id} entry={entry} draft={draft} invalid={invalid} onChange={onChange} />
        break
      case 'json':
        control = LIST_SPECS[entry.key] && Array.isArray(entry.value)
          ? <ListEditor keyName={entry.key} spec={LIST_SPECS[entry.key]} value={draft} onChange={onChange} />
          : <JsonControl id={id} meta={meta} draft={draft} invalid={invalid} onChange={onChange} />
        break
      default:
        control = <TextControl id={id} draft={draft} invalid={invalid} onChange={onChange} />
    }
  }

  return (
    <article className={'setall-row is-' + tier + (error ? ' has-error' : '')} data-setting={entry.key} data-tier={tier}>
      <header className="setall-row-head">
        <div className="setall-heading">
          {canEdit
            ? <label className="setall-key" id={id + '-label'} htmlFor={id}>{meta.label ?? entry.key}</label>
            : <span className="setall-key">{meta.label ?? entry.key}</span>}
          {meta.label && meta.label !== entry.key ? <code className="setall-code">{entry.key}</code> : null}
        </div>
        <div className="setall-badges">
          <span className={'setall-badge is-' + tier}>{tierInfo.badge}</span>
          <span className="setall-badge">{kindLabel(meta.kind)}{meta.unknown ? ' · вне реестра' : ''}</span>
          {entry.source && entry.source !== 'store' ? <span className="setall-badge is-source">{SOURCE_LABELS[entry.source] ?? entry.source}</span> : null}
        </div>
      </header>
      {meta.hint ? <p className="setall-desc">{meta.hint}</p> : null}
      <dl className="setall-facts">
        <div className="setall-fact"><dt>Диапазон</dt><dd>{describeRange(meta)}</dd></div>
        <div className="setall-fact"><dt>Что изменится</dt><dd>{describeEffect(entry.key, meta, entry)}</dd></div>
        <div className="setall-fact"><dt>Кто читает</dt><dd className="set-mono">{describeConsumer(entry.key, entry)}</dd></div>
      </dl>
      {entry.effective ? (
        <p className="setall-effective">
          Сейчас действует: <code>{formatSettingValue(entry.effective.value)}</code>
          <span> · {SOURCE_LABELS[entry.effective.source] ?? entry.effective.source}</span>
        </p>
      ) : null}
      <div className="setall-control">{control}</div>
      {showLock ? <p className="setall-lock"><i className="i i-lock" aria-hidden="true" />{lock}</p> : null}
      {error ? <p className="setall-error" role="alert">{error}</p> : null}
      {needsInstruction ? (
        <div className="setall-actions">
          <input
            className="input"
            type="text"
            aria-label={'Команда владельца для ' + entry.key}
            placeholder="Команда владельца: цитата или пересказ"
            value={instruction ?? ''}
            onChange={(event) => onInstruction(event.target.value)}
          />
          <button data-tip="Отправить смену ещё раз с цитатой команды владельца" className="btn btn-primary btn-sm" type="button" disabled={saving || !String(instruction ?? '').trim()} onClick={onSave}>
            Повторить с командой
          </button>
        </div>
      ) : null}
      {dirty ? (
        <div className="setall-actions">
          <button data-tip="Записать значение в store" className="btn btn-primary btn-sm" type="button" disabled={saving} onClick={onSave}>Сохранить</button>
          <button data-tip="Вернуть сохранённое значение" className="btn btn-ghost btn-sm" type="button" disabled={saving} onClick={onReset}>Сбросить</button>
        </div>
      ) : null}
    </article>
  )
}

/* ---------- разделы: какие ключи в какой группе ---------- */

/** Ручные группы по смыслу: только редактируемые ключи, производные идут в фолды. */
const GROUPS = Object.freeze({
  models: [
    { title: 'Пул воркеров', keys: ['pool.models', 'pool.branch', 'pool.slotSemantics', 'pool.worktreePolicy', 'pool.midSessionChange', 'pool.ciReserve'] },
    { title: 'Лимиты воркеров', keys: ['workers.processWipLimit', 'workers.reviewWipLimit', 'workers.reviewFirst', 'agents.maxSessionMinutes', 'agents.maxContextTokens', 'agents.maxWorkersWarn', 'agents.stalePingMin', 'agents.stallMin', 'agent.reuse'] },
    { title: 'Политика ревью', keys: ['pool.reviewRequiredForUi', 'pool.uiCardsOnlyForImageModels', 'pool.reviewMinPriority', 'pool.reviewMinLines', 'pool.deliverySince', 'pool.reviewSince'] },
    { title: 'Согласование пула', keys: ['pool.approvedBy', 'pool.date'] },
  ],
  access: [
    { title: 'Секреты', keys: ['git.token'] },
    { title: 'Data-интерфейс', keys: ['access.dataAuth'] },
  ],
  board: [
    { title: 'Поведение доски', keys: ['board.mode', 'board.intakeOpen', 'board.stop'] },
  ],
  flow: [
    { title: 'Флоу', keys: ['flow.manualMode', 'flow.presets'] },
    { title: 'Типы карточек', keys: ['flow.types'] },
  ],
  release: [
    { title: 'Ветки', keys: ['release.sourceBranch', 'release.branchPattern', 'release.targetBranch'] },
    { title: 'Проверки', keys: ['release.checks', 'release.ciTimeoutMin', 'integrate.preCheck'] },
    { title: 'Пуш и мерж', keys: ['release.pushBy', 'release.gitProvider', 'release.autoMergePr', 'release.blockRemindMin'] },
    { title: 'Ворота и запреты', keys: ['gates.forbidBypass', 'gates.unpushedMainMinutes'] },
  ],
  automation: [
    { title: 'Права и безопасность', keys: ['automation.agentCannotChangeSettings', 'automation.leadCanChangeSettings'] },
    { title: 'Оркестратор', keys: ['automation.failoverModels', 'automation.errorBudgetWindowCards', 'automation.errorBudgetMaxRedPct'] },
    { title: 'Тик и ожидания', keys: ['tick.intervalSec', 'suspended.remindMin'] },
    { title: 'Lite-поток', keys: ['liteWork.enabled', 'liteWork.nonUiOnly', 'liteWork.maxFiles', 'liteWork.maxLines'] },
    { title: 'Бриф и инжект', keys: ['brief.injectKb', 'brief.injectBlocks', 'retry.backoff'] },
    { title: 'Согласования владельца', keys: ['ownerApprovals.enabled', 'ownerApprovals.by', 'ownerApprovals.since', 'ownerApprovals.quote', 'ownerApprovals.maxAgeHours'] },
  ],
  experiments: [
    { title: 'Параметры', keys: ['experiments.nStopCards', 'experiments.nStopEvents', 'experiments.calibrationWindow', 'experiments.painWeights'] },
    { title: 'Жизненный цикл улучшений', keys: ['improvements.injectLimit', 'improvements.openWindowHours', 'improvements.effectWindowDays', 'improvements.minSamples'] },
  ],
  data: [
    { title: 'Хранилище', keys: ['storage.backupKeep', 'storage.retentionDays'] },
    { title: 'Журналы процесса', keys: ['journals.metrics', 'journals.retro', 'journals.cycle', 'journals.raw', 'journals.archive'] },
  ],
})

/** Группы раздела: явный порядок, затем ключи реестра, которых нет в списке. */
export function groupsOf(sectionId, entries) {
  const present = new Set(entries.map((entry) => entry.key))
  const explicit = GROUPS[sectionId] ?? []
  const used = new Set(explicit.flatMap((group) => group.keys))
  const groups = explicit
    .map((group) => ({ title: group.title, entries: group.keys.filter((key) => present.has(key)).map((key) => entries.find((entry) => entry.key === key)) }))
    .filter((group) => group.entries.length > 0)
  const rest = entries
    .filter((entry) => !used.has(entry.key) && settingMeta(entry.key, entry.value, entry).section === sectionId)
    .sort((left, right) => left.key.localeCompare(right.key))
  if (rest.length) groups.push({ title: rest.length === entries.length ? 'Настройки раздела' : 'Прочее', entries: rest })
  return groups
}

/* ---------- панель раздела ---------- */

/** Поиск по ключу, подписи и описанию: строка реестра «Все настройки». */
export function matchesSettingQuery(entry, query) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const meta = settingMeta(entry.key, entry.value, entry)
  return [entry.key, meta.label ?? '', meta.hint ?? '', (meta.options ?? []).join(' '), entry.source ?? '']
    .join(' ')
    .toLowerCase()
    .includes(q)
}

/** Строки одного раздела: группа за группой, каждая - карточкой реестра. */
function SettingRows({ entries, model }) {
  return (
    <div className="setall-group">
      {entries.map((entry) => (
        <SettingBlock
          key={entry.key}
          view={model.views.get(entry.key)}
          error={model.errors[entry.key]}
          saving={model.saving}
          needsInstruction={Boolean(model.needsInstruction[entry.key])}
          instruction={model.instructions[entry.key] ?? ''}
          onInstruction={(value) => model.setInstruction(entry.key, value)}
          onChange={(value) => model.setDraft(entry.key, value)}
          onReset={() => model.resetDraft(entry.key)}
          onSave={() => void model.save([entry.key])}
        />
      ))}
    </div>
  )
}

/** Сводка уровней раздела: сколько ручных, справочных и устаревших. */
function TierSummary({ manual, derived, deprecated }) {
  return (
    <div className="set-tier-summary" aria-label="Состав раздела">
      <span className="set-tier-chip is-manual"><b>{manual}</b> ручных</span>
      <span className="set-tier-chip"><b>{derived}</b> только просмотр</span>
      <span className="set-tier-chip is-muted"><b>{deprecated}</b> устарело</span>
    </div>
  )
}

/** Свёрнутый фолд справочных или устаревших строк: причина у каждой строки. */
function SettingFold({ tier, entries, model }) {
  const [open, setOpen] = useState(tier === 'derived')
  const groups = useMemo(() => {
    const map = new Map()
    for (const entry of entries) {
      const id = derivedGroupOf(entry)
      if (!map.has(id)) map.set(id, [])
      map.get(id).push(entry)
    }
    return [...map.entries()].map(([id, list]) => ({ id, title: derivedGroupTitle(id), entries: list }))
  }, [entries])
  if (!entries.length) return null
  const info = TIERS[tier]
  return (
    <section className={'setall-fold is-' + tier + (open ? ' is-open' : '')}>
      <button data-tip={'Свернуть или развернуть уровень «' + info.title + '»: ' + entries.length + ' настроек'} className="setall-fold-summary" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="setall-fold-title">{info.title}</span>
        <span className="count-chip">{entries.length}</span>
        <span className="setall-fold-note">{info.note}</span>
        <i className="i i-chev-down setall-fold-chev" aria-hidden="true" />
      </button>
      {open ? (
        <div className="setall-fold-body">
          <FoldHint tier={tier} />
          {groups.map((group) => (
            <section className="setall-subgroup" key={group.id} aria-label={group.title}>
              <h4 className="setall-subgroup-title">{group.title}<span className="count-chip">{group.entries.length}</span></h4>
              <SettingRows entries={group.entries} model={model} />
            </section>
          ))}
        </div>
      ) : null}
    </section>
  )
}

function Pane({ section, model, extra }) {
  const parts = useMemo(() => partitionEntries(model.entries), [model.entries])
  const sectionOf = (entry) => (settingMeta(entry.key, entry.value, entry).section ?? 'all') === section.id
  const manual = [...parts.manual, ...parts.panel].filter(sectionOf)
  const extraKeys = section.id === 'board' ? new Set(['board.columns']) : null
  const derived = [...parts.alias, ...parts.derived].filter(sectionOf).filter((entry) => !extraKeys?.has(entry.key))
  const deprecated = parts.deprecated.filter(sectionOf)
  const groups = groupsOf(section.id, manual)
  return (
    <section className="set-pane" data-pane={section.id} aria-label={section.title}>
      <div className="set-head">
        <h2>{section.title}</h2>
        <p>{section.description}</p>
        <TierSummary manual={manual.length} derived={derived.length} deprecated={deprecated.length} />
      </div>
      {groups.map((group) => (
        <div className="set-group" key={group.title}>
          <div className="flow-subhead">
            <h3>{group.title}</h3>
            <span>{group.entries.length}</span>
          </div>
          <SettingRows entries={group.entries} model={model} />
        </div>
      ))}
      {manual.length === 0 ? <p className="setall-empty">Ручных настроек в разделе нет: ниже только просмотр.</p> : null}
      {extra}
      <SettingFold tier="derived" entries={derived} model={model} />
      <SettingFold tier="deprecated" entries={deprecated} model={model} />
    </section>
  )
}

/** Сводка пула: слоты считаются по черновику, а не по выдуманным числам макета. */
function ModelsExtra({ model }) {
  const view = model.views.get('pool.models')
  const rows = Array.isArray(view?.draft) ? view.draft : []
  const slots = rows.reduce((sum, row) => sum + (Number(row?.count) || 0), 0)
  const processWip = model.views.get('workers.processWipLimit')?.entry.value
  const wip = typeof processWip === 'number' ? processWip : slots
  return (
    <>
      <div className="models-summary">
        <span className="models-summary-label">Слотов в пуле</span>
        <span className="models-summary-value">{slots}</span>
        <span className="models-summary-note">порог WIP {wip}</span>
      </div>
      <div className="dsh-catalog">
        <div className="dsh-catalog-head">
          <span>Доступно в профиле DSH</span>
          <span className="tag">read-only</span>
        </div>
        <NotConnected what="каталог моделей профиля DSH: панель не читает файл профиля" />
      </div>
    </>
  )
}

/**
 * Уведомления: живой экран панели и честная судьба серверных ключей.
 * Каналы/звук/громкость экрана хранятся в localStorage, поэтому notifications.*
 * не подключены ни к чему - они только для старых БД.
 */
function NotificationsExtra() {
  return (
    <div className="field">
      <span className="field-label">Экран уведомлений</span>
      <p className="field-hint">
        Каналы доставки, звук и громкость настраиваются на экране уведомлений и хранятся в браузере (localStorage).
        Серверные ключи notifications.* не читаются: значение принимается только ради старых БД.
      </p>
      <div className="setall-actions">
        <a className="btn btn-secondary btn-sm" data-tip="Открыть экран уведомлений" data-nav="to-notifications" href="#/notifications">
          <i className="i i-bell" aria-hidden="true" />Открыть уведомления
        </a>
      </div>
    </div>
  )
}

/** Доступ: токен data-интерфейса показывается и перевыпускается роутами, которых у панели нет. */
function AccessExtra() {
  return (
    <div className="access-card">
      <div className="access-card-head">
        <div>
          <div className="option-title">Data-токен</div>
          <p className="option-desc">Показ один раз, перевыпуск и копирование.</p>
        </div>
      </div>
      <NotConnected what="показ, перевыпуск и копирование data-токена: у панели нет роутов токена" />
    </div>
  )
}

/** Доска: колонки из строки реестра board.columns; смена WIP-лимита роута не имеет. */
function BoardExtra({ model }) {
  const columns = model.views.get('board.columns')?.entry.value
  const rows = Array.isArray(columns) ? columns : []
  return (
    <div className="col-settings">
      <div className="col-settings-head" aria-hidden="true">
        <span>Колонка</span>
        <span>id</span>
        <span>WIP-лимит</span>
      </div>
      {rows.length === 0
        ? <NotConnected what="WIP-лимиты колонок: колонки не пришли в реестре" />
        : rows.map((column) => (
          <div className="col-settings-row" key={column.id}>
            <span>{column.title ?? column.id}</span>
            <span className="col-id">{column.id}</span>
            <input className="input" type="number" value={column.wipLimit ?? 0} readOnly aria-label={'WIP-лимит колонки ' + column.id} />
          </div>
        ))}
    </div>
  )
}

/**
 * Эксперименты: журнал петли из GET /experiments - активные эксперименты и история
 * старт/стоп/заметки. Роут у панели есть (transport experimentList), поэтому блок
 * показывает данные; «не подключено» остаётся только честным отказом NOT_CONNECTED,
 * а пустой store - это пустой журнал, а не отсутствие связи.
 */
function ExperimentsExtra({ transport }) {
  const [state, setState] = useState({ status: 'loading' })
  useEffect(() => {
    let alive = true
    callTool(transport, 'experimentList', {}).then(
      (value) => {
        if (!alive) return
        setState({
          status: 'ready',
          experiments: Array.isArray(value?.experiments) ? value.experiments : [],
          history: Array.isArray(value?.history) ? value.history : [],
        })
      },
      (cause) => {
        if (!alive) return
        setState({
          status: cause?.code === 'NOT_CONNECTED' ? 'not-connected' : 'error',
          error: cause?.message ?? String(cause),
        })
      },
    )
    return () => { alive = false }
  }, [transport])

  const experiments = state.experiments ?? []
  const history = state.history ?? []
  return (
    <div className="setall-group">
      <h3 className="setall-group-title">
        Журнал экспериментов
        <span className="count-chip">
          {state.status === 'ready' ? experiments.length + ' акт. · ' + history.length : '…'}
        </span>
      </h3>
      <div className="setall-row">
        {state.status === 'loading' ? <p className="field-hint">Загрузка журнала экспериментов…</p> : null}
        {state.status === 'not-connected' ? <NotConnected what="журнал экспериментов" /> : null}
        {state.status === 'error' ? <p className="field-hint hint-lock">{state.error}</p> : null}
        {state.status === 'ready' && experiments.length === 0 && history.length === 0
          ? <p className="field-hint">Экспериментов пока нет - журнал пуст.</p>
          : null}
        {experiments.map((item) => (
          <p className="field-hint" key={'exp-' + item.id}>
            <span className="tag">{item.status ?? '?'}</span>
            {' '}
            {item.ruleId ?? item.flagKey ?? item.id}
            {item.decision ? ' · решение: ' + item.decision : ''}
            {item.decisionReason ? ' · ' + item.decisionReason : ''}
          </p>
        ))}
        {history.slice(-5).reverse().map((item) => (
          <p className="field-hint" key={'hist-' + item.id}>
            {formatStamp(item.at)}
            {' · '}
            {item.kind}
            {' · '}
            {item.text}
          </p>
        ))}
      </div>
    </div>
  )
}

/** Данные: путь, размер и обслуживание базы - отдельные роуты, которых у панели нет. */
function DataExtra() {
  return (
    <>
      <div className="field">
        <span className="field-label">База и обслуживание</span>
        <NotConnected what="путь и размер базы, экспорт, prune, backup и восстановление" />
      </div>
      <p className="field-hint hint-lock">
        <i className="i i-lock" aria-hidden="true" />
        Backup, prune и восстановление - только владелец.
      </p>
    </>
  )
}

/** Дополнительные блоки раздела: только то, что макет рисует рядом с полями. */
function extraOf(sectionId, model, transport) {
  switch (sectionId) {
    case 'models': return <ModelsExtra model={model} />
    case 'access': return <SettingsAccess />
    case 'board': return <BoardExtra model={model} />
    case 'experiments': return <ExperimentsExtra transport={transport} />
    case 'notifications': return <NotificationsExtra />
    case 'data': return <DataExtra />
    default: return null
  }
}

/* ---------- «Все настройки»: реестр одним списком ---------- */

const ALL_FILTERS = Object.freeze([
  Object.freeze({ id: 'all', label: 'Все' }),
  Object.freeze({ id: 'manual', label: 'Ручные' }),
  Object.freeze({ id: 'derived', label: 'Справочные' }),
  Object.freeze({ id: 'deprecated', label: 'Устаревшие' }),
])

/** Фильтр «Все настройки»: уровень строки под выбранную вкладку. */
function matchesTierFilter(tier, filter) {
  if (filter === 'all') return true
  if (filter === 'manual') return tier === 'manual' || tier === 'panel'
  if (filter === 'derived') return tier === 'derived' || tier === 'alias'
  return tier === 'deprecated'
}

/**
 * «Все настройки»: ручные сверху, справочные и устаревшие ниже; поиск и фильтр по
 * уровню. Внутри группы строки тоже отсортированы уровнем - ручная не теряется
 * среди производных.
 */
function AllRegistry({ model, compact = false }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const parts = useMemo(() => partitionEntries(model.entries), [model.entries])
  const tierByKey = useMemo(() => {
    const map = new Map()
    for (const tier of TIER_ORDER) for (const entry of parts[tier]) map.set(entry.key, tier)
    return map
  }, [parts])
  const counts = {
    all: tierByKey.size,
    manual: parts.manual.length + parts.panel.length,
    derived: parts.alias.length + parts.derived.length,
    deprecated: parts.deprecated.length,
  }
  const visible = useMemo(() => model.entries
    .filter((entry) => tierByKey.has(entry.key))
    .filter((entry) => matchesSettingQuery(entry, query))
    .filter((entry) => matchesTierFilter(tierByKey.get(entry.key), filter))
    .sort((left, right) => TIER_ORDER.indexOf(tierByKey.get(left.key)) - TIER_ORDER.indexOf(tierByKey.get(right.key))
      || left.key.localeCompare(right.key)), [filter, model.entries, query, tierByKey])
  const groups = useMemo(() => groupSettings(visible)
    .sort((left, right) => {
      const best = (group) => Math.min(...group.entries.map((entry) => TIER_ORDER.indexOf(tierByKey.get(entry.key))))
      return best(left) - best(right) || left.prefix.localeCompare(right.prefix)
    }), [tierByKey, visible])

  return (
    <div className={'setall' + (compact ? ' setall-compact' : '')} aria-label="Все настройки">
      <div className="setall-head">
        <h2>Все настройки</h2>
        <p>Полный реестр: ручные сверху, справочные и устаревшие ниже. Секреты показываются флагом.</p>
      </div>
      <div className="setall-toolbar">
        <input
          className="input setall-search"
          type="search"
          placeholder="Поиск по ключу или описанию"
          aria-label="Поиск по настройкам"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="setall-count" role="status">
          {counts.all ? visible.length + ' из ' + counts.all : '…'}
        </span>
      </div>
      <div className="setall-filters" role="group" aria-label="Фильтр по уровню настройки">
        {ALL_FILTERS.map((item) => (
          <button data-tip={'Показать только: ' + item.label}
            key={item.id}
            className={'setall-filter' + (filter === item.id ? ' is-active' : '')}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
            <span className="count-chip">{counts[item.id]}</span>
          </button>
        ))}
      </div>
      <NotConnected what="health-check реестра и перенос настроек файлом: у панели нет этих роутов" />
      {groups.length === 0 ? (
        <p className="setall-empty">Ничего не найдено{query.trim() ? ' по «' + query.trim() + '»' : ''}.</p>
      ) : groups.map((group) => (
        <section className="setall-group" aria-label={'Группа ' + group.prefix} key={group.prefix}>
          <h3 className="setall-group-title">
            {group.prefix}
            <span className="count-chip">{group.entries.length}</span>
          </h3>
          {group.entries.map((entry) => (
            <SettingBlock
              key={entry.key}
              view={model.views.get(entry.key)}
              error={model.errors[entry.key]}
              saving={model.saving}
              needsInstruction={Boolean(model.needsInstruction[entry.key])}
              instruction={model.instructions[entry.key] ?? ''}
              onInstruction={(value) => model.setInstruction(entry.key, value)}
              onChange={(value) => model.setDraft(entry.key, value)}
              onReset={() => model.resetDraft(entry.key)}
              onSave={() => void model.save([entry.key])}
            />
          ))}
        </section>
      ))}
    </div>
  )
}

/* ---------- Роли и Соул (S6.8) ---------- */

function roleName(role) {
  return ROLES.find((item) => item.id === role)?.name ?? role
}

/** Метка версии/времени: как в 06c - дата, время и автор без выдуманных чисел. */
function formatStamp(value) {
  if (typeof value !== 'string' || !value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (number) => String(number).padStart(2, '0')
  return pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + '.' + date.getFullYear() + ', ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

/** Текст вставки: строка или объект {text, author, at} из role-soul. */
function insertionOf(value) {
  if (typeof value === 'string') return { text: value, author: '', at: null }
  if (isPlainObject(value)) {
    return {
      text: typeof value.text === 'string' ? value.text : JSON.stringify(value),
      author: typeof value.author === 'string' ? value.author : '',
      at: typeof value.at === 'string' ? value.at : null,
    }
  }
  return { text: JSON.stringify(value), author: '', at: null }
}

/** Общий отказ действия: текст ошибки транспорта и честная подсказка по NOT_CONNECTED. */
function actionError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') return 'не подключено: ' + message
  return message
}

/** Редактор Соула: роли, текст владельца, вставки оркестратора и версии. */
function SoulScreen({ transport, onNavigate }) {
  const [role, setRole] = useState(ROLES[0].id)
  const [state, reload] = useSoul(transport, role)
  const [draft, setDraft] = useState(null)
  const [insertText, setInsertText] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const areaRef = useRef(null)

  const data = state.data ?? state.lastData
  useEffect(() => {
    setDraft(null)
    setInsertText('')
    setNotice(null)
    setError(null)
  }, [role])
  useEffect(() => {
    setDraft(null)
  }, [data?.soul])

  const run = async (action) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const message = await action()
      if (message) setNotice(message)
      reload()
    } catch (cause) {
      setError(actionError(cause))
    } finally {
      setBusy(false)
    }
  }

  const soulText = draft ?? data?.soul ?? ''
  const insertions = data?.insertions ?? []
  const versions = data?.versions ?? []

  /** Обёртка выделения markdown-маркерами: курсор остаётся вокруг вставки. */
  const surround = (before, after = before) => {
    const area = areaRef.current
    const start = area?.selectionStart ?? soulText.length
    const end = area?.selectionEnd ?? soulText.length
    setDraft(soulText.slice(0, start) + before + soulText.slice(start, end) + after + soulText.slice(end))
    area?.focus()
  }

  return (
    <div className="rs-body" aria-label="Роли и Соул">
      <div className="rs-cols">
        <aside className="rs-roles" aria-label="Роли">
          <div className="rs-roles-head">
            <span className="rs-kicker">Роли</span>
            <span className="count-chip">{ROLES.length}</span>
          </div>
          <div className="rs-role-list">
            {ROLES.map((item) => (
              <button data-tip={'Открыть Соул роли ' + item.name}
                key={item.id}
                className="role-item"
                type="button"
                data-role={item.id}
                aria-pressed={item.id === role}
                onClick={() => setRole(item.id)}
              >
                <span className="role-top">
                  <span className="role-icon" aria-hidden="true"><i className={'i ' + item.icon} /></span>
                  <span className="role-name">{item.name}</span>
                </span>
                <span className="role-badges">
                  {item.id === role ? <span className="role-badge">Открыта</span> : null}
                  {item.id === role ? <span className="role-count">{insertions.length} вставок</span> : null}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section className="rs-main" aria-label={'Соул роли ' + roleName(role)}>
          <div className="rs-main-head">
            <div>
              <div className="rs-kicker">Соул владельца</div>
              <h2 className="rs-role-title">{roleName(role)}</h2>
            </div>
            <span className="tag">Markdown</span>
          </div>

          {data ? (
            <>
              <div className="rs-editor-wrap">
                <div className="md-editor rs-editor">
                  <div className="md-toolbar" role="toolbar" aria-label="Форматирование Соула">
                    <button data-tip="Жирный: обернуть выделение в **" className="md-btn" type="button" aria-label="Жирный" onClick={() => surround('**')}>B</button>
                    <button data-tip="Список: вставить пункт «- »" className="md-btn" type="button" aria-label="Список" onClick={() => setDraft((soulText ? soulText + '\n' : '') + '- ')}><i className="i i-journal" aria-hidden="true" /></button>
                    <button data-tip="Код: обернуть выделение в обратные кавычки" className="md-btn" type="button" aria-label="Код" onClick={() => surround('\u0060')}>{'</>'}</button>
                  </div>
                  <textarea
                    ref={areaRef}
                    className="md-area"
                    aria-label={'Соул владельца - ' + roleName(role)}
                    spellCheck={false}
                    value={soulText}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                </div>
              </div>
              <div className="set-row-actions">
                <button data-tip="Сохранить новую версию Соула роли"
                  className="btn btn-primary btn-sm"
                  type="button"
                  disabled={busy || draft === null || draft === data.soul}
                  onClick={() => void run(async () => {
                    await callTool(transport, 'soulSet', { role, text: soulText })
                    setDraft(null)
                    return 'Соул сохранён: новая версия в истории.'
                  })}
                >
                  <i className="i i-check" aria-hidden="true" />Сохранить Соул
                </button>
                {draft !== null ? <button data-tip="Отменить правку: вернуть сохранённый текст" className="btn btn-ghost btn-sm" type="button" onClick={() => setDraft(null)}>Отмена</button> : null}
              </div>
            </>
          ) : (
            <div className="orch-states">
              <StateView state={state} onRetry={reload} skeleton="list" />
            </div>
          )}
          <p className="rs-main-hint">Порядок в итоговом брифе: Соул → вставки → инжект → задание.</p>
        </section>

        <aside className="rs-feed" aria-label="Вставки оркестратора">
          <div className="rs-feed-head">
            <span className="rs-feed-title">Вставки оркестратора</span>
            <span className="count-chip">{insertions.length}</span>
          </div>
          {insertions.length ? (
            <div className="insert-list">
              {insertions.map((value, index) => {
                const insertion = insertionOf(value)
                return (
                  <article className="insert-card" key={index}>
                    <div className="insert-meta">
                      <span className="insert-author">{insertion.author || 'оркестратор'}</span>
                      {insertion.at ? <span className="insert-time">{formatStamp(insertion.at)}</span> : null}
                      <button data-tip={'Убрать вставку ' + (index + 1) + ' из Соула роли'}
                        className="insert-remove"
                        type="button"
                        disabled={busy}
                        aria-label={'Убрать вставку ' + (index + 1)}
                        onClick={() => void run(async () => {
                          await callTool(transport, 'soulRemove', { role, index })
                          return 'Вставка удалена.'
                        })}
                      >
                        убрать
                      </button>
                    </div>
                    <p className="insert-text">{insertion.text}</p>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="insert-empty" role="status">
              <i className="i i-layers" aria-hidden="true" />
              <span>Вставок пока нет - добавьте первую.</span>
            </div>
          )}
          <div className="insert-add">
            <label className="rs-field-label" htmlFor="insert-text">Добавить вставку</label>
            <textarea
              className="insert-input"
              id="insert-text"
              placeholder="Короткое правило для роли…"
              spellCheck={false}
              value={insertText}
              onChange={(event) => setInsertText(event.target.value)}
            />
            <div className="insert-add-row">
              <button data-tip="Добавить вставку в Соул роли"
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={busy || !insertText.trim()}
                onClick={() => void run(async () => {
                  await callTool(transport, 'soulInsert', { role, text: insertText })
                  setInsertText('')
                  return 'Вставка добавлена.'
                })}
              >
                <i className="i i-plus" aria-hidden="true" />Добавить
              </button>
            </div>
          </div>
        </aside>
      </div>

      {notice ? <p className="setall-notice" role="status">{notice}</p> : null}
      {error ? <p className="setall-error" role="alert">{error}</p> : null}

      <details className="brief-preview" open>
        <summary data-tip="История версий настроек: свернуть или развернуть список" className="brief-summary">
          <span className="brief-summary-main">
            <span className="brief-title">История версий</span>
            <span className="brief-meta">{versions.length} версий</span>
          </span>
          <i className="i i-chev-down brief-chevron" aria-hidden="true" />
        </summary>
        <div className="brief-body">
          {versions.length === 0 ? <p className="field-hint">Версий нет.</p> : versions.slice(0, 6).map((version) => (
            <div className="rs-snapshot" key={version.version}>
              <div className="rs-snapshot-main">
                <span className="rs-snapshot-ver">v{version.version}</span>
                <span className="rs-snapshot-meta">{formatStamp(version.changedAt)} · {version.changedBy ?? 'владелец'}</span>
              </div>
              <button data-tip={'Восстановить v' + version.version + ' как новую версию'}
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={() => void run(async () => {
                  await callTool(transport, 'soulRestore', { role, version: version.version })
                  return 'Восстановлено из v' + version.version + ': создана новая версия.'
                })}
              >
                Восстановить
              </button>
            </div>
          ))}
          <button data-tip="Открыть полную историю версий Соула" className="btn btn-ghost btn-sm" type="button" onClick={() => onNavigate('/settings/soul/history')}>
            Открыть историю полностью
          </button>
        </div>
      </details>
    </div>
  )
}

/** История версий Соула: список версий и метаданные выбранной (текст снапшота роут не отдаёт). */
function SoulHistoryScreen({ transport, onNavigate }) {
  const [role, setRole] = useState(ROLES[0].id)
  const [state, reload] = useSoul(transport, role)
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)

  const data = state.data ?? state.lastData
  const versions = data?.versions ?? []
  useEffect(() => {
    setSelected(null)
    setNotice(null)
    setError(null)
  }, [role])
  const current = versions.find((version) => version.version === selected) ?? versions[0] ?? null

  const restore = async () => {
    if (!current) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await callTool(transport, 'soulRestore', { role, version: current.version })
      setNotice('Восстановлено из v' + current.version + ': создана новая версия, текущая не пропала.')
      reload()
    } catch (cause) {
      setError(actionError(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hist-body" aria-label="История версий Соула">
      <aside className="hist-list" aria-label={'Версии роли ' + roleName(role)}>
        <div className="hist-list-head">
          <span className="hist-kicker">Роль</span>
          <div className="select-wrap">
            <select className="select" aria-label="Роль истории" value={role} onChange={(event) => setRole(event.target.value)}>
              {ROLES.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <i className="i i-chev-down" aria-hidden="true" />
          </div>
          <span className="tag">{versions.length} версий</span>
        </div>
        <p className="hist-list-hint">Выберите версию, чтобы посмотреть метаданные.</p>
        <div className="hist-items">
          {versions.map((version, index) => (
            <button data-tip={'Показать версию v' + version.version}
              key={version.version}
              className={'hist-item' + (current?.version === version.version ? ' is-selected' : '')}
              type="button"
              aria-current={current?.version === version.version ? 'true' : undefined}
              onClick={() => setSelected(version.version)}
            >
              <span className="hist-version">v{version.version}{index === 0 ? <span className="tag">текущая</span> : null}</span>
              <span className="hist-meta">{formatStamp(version.changedAt)} · {version.changedBy ?? 'владелец'}</span>
            </button>
          ))}
          {versions.length === 0 ? <p className="field-hint">Версий нет.</p> : null}
        </div>
      </aside>

      <section className="hist-detail" aria-label={current ? 'Версия v' + current.version : 'Версия не выбрана'}>
        {current ? (
          <>
            <div className="hist-detail-head">
              <div>
                <div className="hist-kicker">Версия v{current.version}</div>
                <h2 className="hist-title">{roleName(role)}</h2>
                <p className="hist-sub">{formatStamp(current.changedAt)} · {current.changedBy ?? 'владелец'}</p>
              </div>
              <span className="tag">Соул и вставки</span>
            </div>
            <section className="hist-section" aria-label="Изменения Соула">
              <h3 className="hist-section-title">Соул</h3>
              <div className="hist-same">Текст снапшота роут /soul не отдаёт: версия приходит номером, автором и временем. Восстановление соберёт новую версию из текста этой.</div>
            </section>
            <section className="hist-section" aria-label="Изменения вставок">
              <h3 className="hist-section-title">Вставки</h3>
              <div className="hist-same">Текущих вставок: {data?.insertions?.length ?? 0}. История вставок по версиям не отдаётся.</div>
            </section>
            <div className="hist-detail-foot">
              <span className="hist-hint">Восстановление создаст новую версию - текущая не пропадёт.</span>
              <div className="modal-actions">
                <button data-tip="Восстановить выбранную версию как новую" className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void restore()}>
                  <i className="i i-refresh" aria-hidden="true" />Восстановить
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="orch-states">
            <StateView state={state} onRetry={reload} skeleton="list" empty={{ title: 'Версий нет', text: 'Соул этой роли ещё не сохранялся.' }} />
          </div>
        )}
        {notice ? <p className="setall-notice" role="status">{notice}</p> : null}
        {error ? <p className="setall-error" role="alert">{error}</p> : null}
        <button data-tip="Вернуться к ролям и Соулу" className="btn btn-ghost btn-sm hist-back" type="button" onClick={() => onNavigate('/settings/soul')}>
          <i className="i i-arrow-left" aria-hidden="true" />Роли и Соул
        </button>
      </section>
    </div>
  )
}

/* ---------- каркас экрана ---------- */

function SettingsNav({ section, onNavigate }) {
  return (
    <nav className="settings-nav" aria-label="Разделы настроек">
      <div className="set-nav">
        {SECTIONS.map((item) => (
          <a
            key={item.id}
            className="set-nav-item"
            data-nav={item.id}
            href={'#' + pathOfSection(item.id)}
            aria-current={section === item.id ? 'page' : undefined}
            onClick={(event) => {
              event.preventDefault()
              onNavigate(pathOfSection(item.id))
            }}
          >
            <i className={'i ' + item.icon} aria-hidden="true" />
            {item.nav}
          </a>
        ))}
      </div>
    </nav>
  )
}

function SettingsFooter({ model }) {
  const dirty = model.dirtyKeys.length
  return (
    <div className="settings-foot">
      <span className="modal-hint" role="status">
        {dirty ? 'Несохранённых изменений: ' + dirty : 'Изменения применяются после сохранения'}
      </span>
      <div className="modal-actions">
        <button data-tip="Закрыть без сохранения изменений" className="btn btn-secondary" type="button" disabled={!dirty || model.saving} onClick={model.discard}>
          Отмена
        </button>
        <button data-tip="Сохранить настройки в store" className="btn btn-primary" type="button" disabled={!dirty || model.saving} onClick={() => void model.save()}>
          <i className="i i-check" aria-hidden="true" />
          {model.saving ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </div>
    </div>
  )
}

/**
 * Экран S6: навигация разделов, панель по маршруту, общий футер сохранения.
 * route - начальный путь (тесты и прямая регистрация подмаршрута); без него
 * путь берётся из hash и обновляется по hashchange, как в shell.jsx.
 */
export function SettingsApp({ transport: provided, route }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const model = useSettings(transport)
  const [current, navigate] = useRoutePath(route)
  const [pending, setPending] = useState(null)
  const section = sectionOfPath(current)
  const isSoulRoute = section === 'soul' || section === 'soul-history'
  const activeSection = SECTIONS.find((item) => item.id === section)
  const dirty = model.dirtyKeys.length

  const go = useCallback((next) => {
    if (next === current) return
    if (dirty) setPending(next)
    else navigate(next)
  }, [current, dirty, navigate])

  useEffect(() => {
    if (!dirty) return undefined
    const onLeave = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    globalThis.addEventListener?.('beforeunload', onLeave)
    return () => globalThis.removeEventListener?.('beforeunload', onLeave)
  }, [dirty])

  const stateForView = { ...model.state, data: model.entries, lastData: model.state.lastEntries }

  return (
    <section className="orch-settings" data-state={section} aria-label="Настройки оркестратора">
      <style>{SETTINGS_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="settings-layout" data-state={section}>
        {section === 'sidebar' ? null : <SettingsNav section={section} onNavigate={go} />}
        <div className={'settings-content' + (isSoulRoute ? ' is-route' : '') + (section === 'sidebar' ? ' is-sidebar' : '')}>
          {isSoulRoute ? (
            <>
              <div className="settings-route-head">
                <div className="settings-route-head-left">
                  <button data-tip="Вернуться к списку настроек" className="btn btn-ghost btn-sm" type="button" onClick={() => go(section === 'soul-history' ? '/settings/soul' : '/settings')}>
                    <i className="i i-arrow-left" aria-hidden="true" />
                    {section === 'soul-history' ? 'Роли и Соул' : 'Настройки'}
                  </button>
                  <span className="settings-route-title">{section === 'soul-history' ? 'История версий' : 'Роли и Соул'}</span>
                </div>
                <span className="settings-route-sub">{section === 'soul-history' ? 'версии Соула' : 'GET /soul'}</span>
              </div>
              {section === 'soul-history'
                ? <SoulHistoryScreen transport={transport} onNavigate={go} />
                : <SoulScreen transport={transport} onNavigate={go} />}
            </>
          ) : (
            <div className="orch-states settings-state-view">
              <StateView
                state={stateForView}
                onRetry={model.reload}
                skeleton="list"
                empty={{ title: 'Настроек нет', text: 'Store вернул пустой реестр настроек.' }}
              >
                {() => (section === 'all' || section === 'sidebar'
                  ? <AllRegistry model={model} compact={section === 'sidebar'} />
                  : <Pane section={activeSection ?? SECTIONS[0]} model={model} extra={extraOf(section, model, transport)} />)}
              </StateView>
            </div>
          )}
        </div>
      </div>

      {isSoulRoute ? null : <SettingsFooter model={model} />}

      {model.toast ? (
        <div className={'set-toast is-' + model.toast.tone} role="status">
          <i className={'i ' + (model.toast.tone === 'error' ? 'i-alert' : 'i-check')} aria-hidden="true" />
          {model.toast.text}
        </div>
      ) : null}

      {pending ? (
        <>
          <div className="set-confirm-backdrop" aria-hidden="true" onClick={() => setPending(null)} />
          <div className="set-confirm" role="alertdialog" aria-modal="true" aria-labelledby="set-confirm-title">
            <h2 id="set-confirm-title">Уйти без сохранения?</h2>
            <p>Несохранённых изменений: {dirty}. Они пропадут.</p>
            <div className="set-confirm-actions">
              <button data-tip="Закрыть диалог и продолжить правку" className="btn btn-secondary" type="button" onClick={() => setPending(null)}>Остаться</button>
              <button data-tip="Уйти и потерять несохранённые изменения"
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  const next = pending
                  setPending(null)
                  model.discard()
                  navigate(next)
                }}
              >
                Уйти
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  )
}

export const Component = SettingsApp
export default { path, label, Component }
