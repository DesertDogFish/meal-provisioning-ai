/**
 * Общие данные доски для обеих панелей: нормализованный ответ /board и
 * счётчики одного состава карточек.
 *
 * Доска (board.jsx) и боковая панель (sidebar.jsx) считали по-разному: одна -
 * все карточки колонки, другая - без детей эпиков (groupEpics), и у каждой был
 * свой снимок /board без обновления. Здесь один состав: счётчик колонки - все её
 * карточки из ответа (ребёнок эпика физически лежит в своей колонке, даже если
 * нарисован в стеке родителя), а списки для отрисовки фильтруются отдельно.
 */

/** Ответ /board безопасной формы: кривой ответ - пустая доска, а не падение React. */
export function normalizeBoard(value) {
  return {
    columns: Array.isArray(value?.columns) ? value.columns : [],
    cards: Array.isArray(value?.cards) ? value.cards : [],
  }
}

/** id колонок «в работе» по заголовку store: название настраиваемое, сравнение без регистра. */
export function inProgressColumnIds(columns = []) {
  return new Set(columns
    .filter((column) => String(column.title ?? '').trim().toLowerCase() === 'in progress')
    .map((column) => column.id))
}

/** Счётчики колонок одним проходом: id колонки -> число карточек (пустые колонки остаются с нулём). */
export function columnCounts(data) {
  const counts = new Map((data?.columns ?? []).map((column) => [column.id, 0]))
  for (const card of data?.cards ?? []) {
    if (card?.columnId === undefined || card?.columnId === null) continue
    counts.set(card.columnId, (counts.get(card.columnId) ?? 0) + 1)
  }
  return counts
}

/** Карточек в работе: сумма счётчиков колонок In Progress - тот же состав, что у счётчиков колонок. */
export function countInProgress(data) {
  const counts = columnCounts(data)
  let total = 0
  for (const id of inProgressColumnIds(data?.columns)) total += counts.get(id) ?? 0
  return total
}

/**
 * Карточки колонки для отрисовки: ребёнок, чей эпик-родитель лежит в этой же
 * колонке, живёт в его стеке, а не отдельной карточкой (иначе рисуется дважды
 * и перекрывает соседей).
 */
export function visibleColumnCards(cards, epicChildren) {
  const epicHere = new Set(cards
    .filter((card) => epicChildren.get(card.id)?.length)
    .map((card) => card.id))
  return cards.filter((card) => !(card.parent && epicHere.has(card.parent)))
}
