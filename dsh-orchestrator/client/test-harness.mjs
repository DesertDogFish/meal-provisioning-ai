// k5770: Node-обвязка для client.js.
//
// Браузерной среды в тестах нет, а client.js регистрирует фабрику в window.__ModuleLoader__.
// Подменяем окно, забираем фабрику и материализуем её с заглушкой require('react'):
// так чистые функции рендера проверяются без DOM и без установки React.
const REACT_STUB = Object.freeze({
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useRef: (initial) => ({ current: initial }),
  useCallback: (fn) => fn,
})

let cached

/**
 * Материализовать фабрику client.js один раз на процесс.
 * @returns {Promise<object>} экспорт фабрики: { inject, apply, render }.
 */
export function loadClientExports() {
  cached ??= loadOnce()
  return cached
}

async function loadOnce() {
  let entry = null
  const previous = globalThis.window
  globalThis.window = { __ModuleLoader__: { load(value) { entry = value } } }
  try {
    await import('../client.js')
  } finally {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  }
  if (!entry) throw new Error('client.js не зарегистрировал фабрику в __ModuleLoader__')
  return entry.factory((id) => {
    if (id === 'react') return REACT_STUB
    throw new Error('client.js требует неизвестный модуль: ' + id)
  })
}
