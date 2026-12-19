/**
 * Кеш последних удачных ответов лент между перемонтированиями экранов.
 *
 * Панель переключает вкладки перемонтированием экрана, поэтому без кеша каждый
 * возврат начинается со скелетона. Кеш держит снимок по паре «транспорт +
 * ресурс» (WeakMap: живёт, пока живёт транспорт панели) и отдаёт его первому
 * рендеру - экран сразу показывает данные и тихо обновляет их в фоне.
 * Ошибки и незавершённые загрузки в кеш не попадают.
 */

const stores = new WeakMap()

function mapOf(transport) {
  if (transport === null || (typeof transport !== 'object' && typeof transport !== 'function')) return null
  let map = stores.get(transport)
  if (!map) stores.set(transport, (map = new Map()))
  return map
}

/** Последний удачный снимок ресурса или undefined. */
export function readFeedCache(transport, name) {
  return mapOf(transport)?.get(name)
}

/** Запомнить удачный снимок ресурса. */
export function writeFeedCache(transport, name, value) {
  mapOf(transport)?.set(name, value)
}

/** Сбросить один ресурс (или весь кеш транспорта) - после мутаций и в тестах. */
export function clearFeedCache(transport, name) {
  const map = mapOf(transport)
  if (!map) return
  if (name === undefined) map.clear()
  else map.delete(name)
}
