/**
 * UI-предпочтения панели: свёрнутые колонки, раскрытые стеки эпиков,
 * активная вкладка drawer'а, статус-фильтр экрана «Агенты», фильтры/поиск
 * доски и фильтры журнала. Один versioned JSON в localStorage.
 *
 * Битый JSON, чужая версия, лишние поля и недоступный localStorage
 * (приватный режим, переполнение) не роняют панель - берутся дефолты.
 */

/** Ключ панели в localStorage: отдельно от темы (panel.theme) и уведомлений (panel.notifications). */
export const UI_PREFS_KEY = 'panel.ui'

/** Версия формата: при несовпадении сохранённое состояние сбрасывается к дефолтам. */
export const UI_PREFS_VERSION = 1

/** Допустимые значения статус-фильтра «Агенты»: «все» и статусы пула. */
export const AGENT_STATUS_PREFS = Object.freeze(['all', 'running', 'idle', 'stale', 'dead', 'retired'])

/** Поля панели фильтров доски: значения - строки выбранных опций, '' = не задано. */
export const BOARD_FILTER_KEYS = Object.freeze(['column', 'status', 'type', 'priority', 'complexity', 'agent', 'tag'])

/** Поля фильтров журнала: строки; type/actor - 'all' или выбранное значение. */
export const JOURNAL_FILTER_KEYS = Object.freeze(['type', 'card', 'actor', 'from', 'to', 'search'])

/** Пустые фильтры журнала: их же берёт экран S5 как начальное состояние. */
export const DEFAULT_JOURNAL_FILTERS = Object.freeze({
  type: 'all', card: '', actor: 'all', from: '', to: '', search: '',
})

export const DEFAULT_UI_PREFS = Object.freeze({
  version: UI_PREFS_VERSION,
  collapsedColumns: Object.freeze({}),
  openEpics: Object.freeze({}),
  drawerTab: 'description',
  agentsStatus: 'all',
  boardFilters: Object.freeze({
    column: '', status: '', type: '', priority: '', complexity: '', agent: '', tag: '',
  }),
  boardSearch: '',
  journalFilters: DEFAULT_JOURNAL_FILTERS,
})

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Только словарь безопасных ключей со значением true: мусор из localStorage отбрасывается. */
function flagsOf(value) {
  const result = {}
  if (!isPlainObject(value)) return result
  for (const [key, flag] of Object.entries(value)) {
    if (flag === true && key && !UNSAFE_KEYS.has(key)) result[key] = true
  }
  return result
}

/** Пустые фильтры доски: все известные поля со значением ''. */
function emptyBoardFilters() {
  const filters = {}
  for (const key of BOARD_FILTER_KEYS) filters[key] = ''
  return filters
}

/** Фильтры доски: только известные поля-строки, мусор и лишние ключи отбрасываются. */
function boardFiltersOf(value) {
  const filters = {}
  const source = isPlainObject(value) ? value : {}
  for (const key of BOARD_FILTER_KEYS) {
    filters[key] = typeof source[key] === 'string' ? source[key] : ''
  }
  return filters
}

/** Фильтры журнала: известные поля-строки, отсутствующее берётся из пустых фильтров. */
function journalFiltersOf(value) {
  const filters = {}
  const source = isPlainObject(value) ? value : {}
  for (const key of JOURNAL_FILTER_KEYS) {
    filters[key] = typeof source[key] === 'string' ? source[key] : DEFAULT_JOURNAL_FILTERS[key]
  }
  return filters
}

export function defaultUiPrefs() {
  return {
    version: UI_PREFS_VERSION,
    collapsedColumns: {},
    openEpics: {},
    drawerTab: DEFAULT_UI_PREFS.drawerTab,
    agentsStatus: DEFAULT_UI_PREFS.agentsStatus,
    boardFilters: emptyBoardFilters(),
    boardSearch: DEFAULT_UI_PREFS.boardSearch,
    journalFilters: journalFiltersOf(null),
  }
}

/** Нормализация состояния из хранилища: неверная версия или форма - дефолты. */
export function sanitizeUiPrefs(value) {
  if (!isPlainObject(value) || value.version !== UI_PREFS_VERSION) return defaultUiPrefs()
  return {
    version: UI_PREFS_VERSION,
    collapsedColumns: flagsOf(value.collapsedColumns),
    openEpics: flagsOf(value.openEpics),
    drawerTab: typeof value.drawerTab === 'string' && value.drawerTab ? value.drawerTab : DEFAULT_UI_PREFS.drawerTab,
    agentsStatus: AGENT_STATUS_PREFS.includes(value.agentsStatus) ? value.agentsStatus : DEFAULT_UI_PREFS.agentsStatus,
    boardFilters: boardFiltersOf(value.boardFilters),
    boardSearch: typeof value.boardSearch === 'string' ? value.boardSearch : DEFAULT_UI_PREFS.boardSearch,
    journalFilters: journalFiltersOf(value.journalFilters),
  }
}

export function readUiPrefs(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(UI_PREFS_KEY)
    if (!raw) return defaultUiPrefs()
    return sanitizeUiPrefs(JSON.parse(raw))
  } catch {
    return defaultUiPrefs()
  }
}

export function writeUiPrefs(prefs, storage = defaultStorage()) {
  const clean = sanitizeUiPrefs(prefs)
  try {
    storage?.setItem(UI_PREFS_KEY, JSON.stringify(clean))
  } catch {
    /* приватный режим или переполненное хранилище */
  }
  return clean
}

/** Прочитать актуальное состояние, применить правку и записать обратно. */
export function updateUiPrefs(updater, storage = defaultStorage()) {
  const current = readUiPrefs(storage)
  const next = updater(current)
  return writeUiPrefs(isPlainObject(next) ? next : current, storage)
}

/** Флаг свёрнутости/раскрытия по id: true включает, повторный вызов удаляет ключ. */
export function toggledFlag(flags, id) {
  const next = {}
  if (!id || UNSAFE_KEYS.has(id)) return next
  for (const [key, value] of Object.entries(flags ?? {})) {
    if (key !== id && value === true && !UNSAFE_KEYS.has(key)) next[key] = true
  }
  if (!flags?.[id]) next[id] = true
  return next
}
