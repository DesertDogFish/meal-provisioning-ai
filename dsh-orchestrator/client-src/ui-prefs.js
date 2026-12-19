/**
 * UI-предпочтения панели: свёрнутые колонки, раскрытые стеки эпиков и
 * активная вкладка drawer'а. Один versioned JSON в localStorage.
 *
 * Битый JSON, чужая версия, лишние поля и недоступный localStorage
 * (приватный режим, переполнение) не роняют панель - берутся дефолты.
 */

/** Ключ панели в localStorage: отдельно от темы (panel.theme) и уведомлений (panel.notifications). */
export const UI_PREFS_KEY = 'panel.ui'

/** Версия формата: при несовпадении сохранённое состояние сбрасывается к дефолтам. */
export const UI_PREFS_VERSION = 1

export const DEFAULT_UI_PREFS = Object.freeze({
  version: UI_PREFS_VERSION,
  collapsedColumns: Object.freeze({}),
  openEpics: Object.freeze({}),
  drawerTab: 'description',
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

export function defaultUiPrefs() {
  return {
    version: UI_PREFS_VERSION,
    collapsedColumns: {},
    openEpics: {},
    drawerTab: DEFAULT_UI_PREFS.drawerTab,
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
