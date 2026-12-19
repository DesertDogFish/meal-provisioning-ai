/**
 * k5973 · общие данные доски: нормализация ответа /board и счётчики одного
 * состава карточек для Доски и боковой панели.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  columnCounts, countInProgress, inProgressColumnIds, normalizeBoard, visibleColumnCards,
} from './board-data.js'

const COLUMNS = [
  { id: 'todo', title: 'Todo', position: 0 },
  { id: 'in_progress', title: 'In Progress', position: 1 },
  { id: 'review', title: 'Review', position: 2 },
  { id: 'done', title: 'Done', position: 3 },
]

const card = (id, columnId, extra = {}) => ({ id, columnId, title: 'Карточка ' + id, ...extra })

const CARDS = [
  card('k1', 'todo'),
  card('k2', 'in_progress'),
  card('k3', 'in_progress', { parent: 'k1' }),
  card('k4', 'review'),
  card('k5', 'done'),
]

test('normalizeBoard: массивы сохраняются, кривой ответ - пустая доска', () => {
  assert.deepEqual(normalizeBoard({ columns: COLUMNS, cards: CARDS }), { columns: COLUMNS, cards: CARDS })
  assert.deepEqual(normalizeBoard({ columns: 'нет', cards: null }), { columns: [], cards: [] })
  assert.deepEqual(normalizeBoard(undefined), { columns: [], cards: [] })
})

test('inProgressColumnIds: заголовок без регистра и пробелов', () => {
  const columns = [...COLUMNS, { id: 'work', title: ' in progress ' }]
  assert.deepEqual([...inProgressColumnIds(columns)], ['in_progress', 'work'])
  assert.deepEqual([...inProgressColumnIds([])], [])
})

test('columnCounts: все карточки колонки, включая детей эпиков; пустые колонки с нулём', () => {
  const counts = columnCounts({ columns: COLUMNS, cards: CARDS })
  assert.equal(counts.get('todo'), 1)
  assert.equal(counts.get('in_progress'), 2, 'ребёнок эпика тоже лежит в колонке')
  assert.equal(counts.get('review'), 1)
  assert.equal(counts.get('done'), 1)
  assert.equal(counts.get('empty'), undefined, 'неизвестная колонка не выдумывается')
  assert.equal(columnCounts({ columns: [{ id: 'x', title: 'X' }], cards: [] }).get('x'), 0)
})

test('countInProgress: тот же состав, что у счётчиков колонок, - все карточки In Progress', () => {
  assert.equal(countInProgress({ columns: COLUMNS, cards: CARDS }), 2)
  // ребёнок эпика в In Progress считается: он физически в работе
  assert.equal(countInProgress({ columns: COLUMNS, cards: [card('e', 'in_progress', { parent: 'p' }), card('p', 'todo')] }), 1)
  // несколько колонок In Progress складываются
  assert.equal(countInProgress({
    columns: [...COLUMNS, { id: 'work', title: 'In progress' }],
    cards: [card('a', 'in_progress'), card('b', 'work')],
  }), 2)
  assert.equal(countInProgress({ columns: COLUMNS, cards: [] }), 0)
  assert.equal(countInProgress(undefined), 0)
})

test('visibleColumnCards: ребёнок той же колонки живёт в стеке родителя, чужой остаётся', () => {
  const epicChildren = new Map([['k1', [card('k3', 'in_progress', { parent: 'k1' })]]])
  const sameColumn = [card('k1', 'todo'), card('k3', 'todo', { parent: 'k1' }), card('k9', 'todo')]
  assert.deepEqual(visibleColumnCards(sameColumn, epicChildren).map((item) => item.id), ['k1', 'k9'])
  const otherColumn = [card('k3', 'in_progress', { parent: 'k1' }), card('k2', 'in_progress')]
  assert.deepEqual(visibleColumnCards(otherColumn, epicChildren).map((item) => item.id), ['k3', 'k2'])
})
