/**
 * ui-prefs.js: versioned JSON UI-предпочтений панели в localStorage.
 * node:test без DOM: хранилище подменяется объектом с getItem/setItem.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_UI_PREFS,
  UI_PREFS_KEY,
  UI_PREFS_VERSION,
  defaultUiPrefs,
  readUiPrefs,
  sanitizeUiPrefs,
  toggledFlag,
  updateUiPrefs,
  writeUiPrefs,
} from './ui-prefs.js'

/** Фейковый localStorage: запоминает строки и вызовы. */
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  const storage = {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)) },
  }
  return storage
}

test('пустое хранилище и отсутствие localStorage дают дефолты', () => {
  assert.deepEqual(readUiPrefs(memoryStorage()), defaultUiPrefs())
  assert.deepEqual(readUiPrefs(null), defaultUiPrefs())
  assert.deepEqual(readUiPrefs(), defaultUiPrefs())
  assert.equal(DEFAULT_UI_PREFS.drawerTab, 'description')
})

test('запись и чтение: версия в JSON, ключи сохраняются между чтениями', () => {
  const storage = memoryStorage()
  updateUiPrefs((prefs) => ({ ...prefs, collapsedColumns: toggledFlag(prefs.collapsedColumns, 'todo') }), storage)
  updateUiPrefs((prefs) => ({ ...prefs, openEpics: toggledFlag(prefs.openEpics, 'k20') }), storage)
  updateUiPrefs((prefs) => ({ ...prefs, drawerTab: 'history' }), storage)

  const raw = JSON.parse(storage.getItem(UI_PREFS_KEY))
  assert.equal(raw.version, UI_PREFS_VERSION)
  assert.deepEqual(raw.collapsedColumns, { todo: true })
  assert.deepEqual(raw.openEpics, { k20: true })
  assert.equal(raw.drawerTab, 'history')

  assert.deepEqual(readUiPrefs(storage), {
    version: UI_PREFS_VERSION,
    collapsedColumns: { todo: true },
    openEpics: { k20: true },
    drawerTab: 'history',
  })
})

test('повторный toggle снимает флаг и убирает ключ', () => {
  let flags = toggledFlag({}, 'todo')
  assert.deepEqual(flags, { todo: true })
  flags = toggledFlag(flags, 'review')
  assert.deepEqual(flags, { todo: true, review: true })
  flags = toggledFlag(flags, 'todo')
  assert.deepEqual(flags, { review: true })
  assert.deepEqual(toggledFlag({}, ''), {})
  assert.deepEqual(toggledFlag({}, '__proto__'), {})
})

test('битый JSON, чужая версия и неверная форма - дефолты без падения', () => {
  assert.deepEqual(readUiPrefs(memoryStorage({ [UI_PREFS_KEY]: '{не json' })), defaultUiPrefs())
  assert.deepEqual(readUiPrefs(memoryStorage({ [UI_PREFS_KEY]: '[]' })), defaultUiPrefs())
  assert.deepEqual(readUiPrefs(memoryStorage({ [UI_PREFS_KEY]: 'null' })), defaultUiPrefs())
  assert.deepEqual(
    readUiPrefs(memoryStorage({ [UI_PREFS_KEY]: JSON.stringify({ ...defaultUiPrefs(), version: 99 }) })),
    defaultUiPrefs(),
  )
  assert.deepEqual(sanitizeUiPrefs({ version: UI_PREFS_VERSION, collapsedColumns: ['todo'], openEpics: { k: 'yes' }, drawerTab: 5 }), defaultUiPrefs())
})

test('мусорные ключи и значения отбрасываются, опасные имена не проходят', () => {
  const storage = memoryStorage({
    [UI_PREFS_KEY]: JSON.stringify({
      version: UI_PREFS_VERSION,
      collapsedColumns: { todo: true, review: false, bad: 1, __proto__: true },
      openEpics: { k20: true, constructor: true },
      drawerTab: '',
    }),
  })
  const prefs = readUiPrefs(storage)
  assert.deepEqual(prefs.collapsedColumns, { todo: true })
  assert.deepEqual(prefs.openEpics, { k20: true })
  assert.equal(prefs.drawerTab, 'description')
  assert.equal(Object.prototype.hasOwnProperty.call(prefs.collapsedColumns, '__proto__'), false)
})

test('недоступный localStorage: чтение - дефолты, запись не роняет экран', () => {
  const broken = {
    getItem() { throw new Error('SecurityError') },
    setItem() { throw new Error('QuotaExceededError') },
  }
  assert.deepEqual(readUiPrefs(broken), defaultUiPrefs())
  assert.doesNotThrow(() => writeUiPrefs({ ...defaultUiPrefs(), drawerTab: 'brief' }, broken))
  const next = updateUiPrefs((prefs) => ({ ...prefs, drawerTab: 'brief' }), broken)
  assert.equal(next.drawerTab, 'brief')
  assert.doesNotThrow(() => updateUiPrefs((prefs) => prefs, null))
})

test('битый updater не ломает запись: остаётся прежнее состояние', () => {
  const storage = memoryStorage()
  updateUiPrefs((prefs) => ({ ...prefs, drawerTab: 'comments' }), storage)
  const kept = updateUiPrefs(() => null, storage)
  assert.equal(kept.drawerTab, 'comments')
  assert.equal(readUiPrefs(storage).drawerTab, 'comments')
})
