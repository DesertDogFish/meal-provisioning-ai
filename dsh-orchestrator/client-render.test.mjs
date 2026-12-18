// k5770: тесты чистых функций рендера клиента без DOM.
// Модуль берётся из client-render.mjs (Node-адаптер над фабрикой client.js), данные - из фикстур.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  cardSummary, commentPayload, eventLine, groupBoard, movePayload, panelState,
} from './client-render.mjs'
import { BOARD, BOARD_WITH_ORPHAN, CARD, EMPTY_BOARD } from './client/fixtures.mjs'

test('groupBoard раскладывает карточки по колонкам в порядке доски', () => {
  const grouped = groupBoard(BOARD)
  assert.equal(grouped.total, 3)
  assert.deepEqual(grouped.columns.map((column) => [column.id, column.cards.length]), [
    ['todo', 2],
    ['in_progress', 1],
  ])
  assert.deepEqual(grouped.columns[0].cards.map((card) => card.id), ['k1', 'k2'])
})

test('groupBoard не теряет карточку неизвестной колонки - она в хвосте', () => {
  const grouped = groupBoard(BOARD_WITH_ORPHAN)
  assert.equal(grouped.total, 2)
  assert.deepEqual(grouped.columns.map((column) => column.id), ['todo', 'review'])
  assert.equal(grouped.columns[1].orphan, true)
  assert.deepEqual(grouped.columns[1].cards.map((card) => card.id), ['k9'])
})

test('groupBoard на пустом входе - пустая доска без падения', () => {
  assert.deepEqual(groupBoard(null), { columns: [], total: 0 })
  assert.deepEqual(groupBoard({ columns: [], cards: [] }), { columns: [], total: 0 })
})

test('panelState: приоритет offline > error > loading > empty > ready', () => {
  assert.equal(panelState({ offline: true, error: 'x', loading: true, board: BOARD }), 'offline')
  assert.equal(panelState({ error: 'x', loading: true, board: BOARD }), 'error')
  assert.equal(panelState({ loading: true, board: BOARD }), 'loading')
  assert.equal(panelState({ board: null }), 'loading')
  assert.equal(panelState({ board: EMPTY_BOARD }), 'empty')
  assert.equal(panelState({ board: BOARD }), 'ready')
})

test('cardSummary сводит поля карточки и считает комментарии/события', () => {
  const summary = cardSummary(CARD)
  assert.equal(summary.id, 'k1')
  assert.equal(summary.column, 'Todo')
  assert.equal(summary.comments, 1)
  assert.equal(summary.events, 2)
  assert.equal(cardSummary(null), null)
})

test('eventLine - детерминированная строка времени, вида и причины', () => {
  assert.equal(eventLine(CARD.events[0]), '2026-12-18 10:00  comment_added')
  assert.equal(eventLine(CARD.events[1]), '2026-12-18 09:00  card_updated · panel')
  assert.equal(eventLine(null), '?  ?')
})

test('movePayload валидирует поля и добавляет confirm только по true', () => {
  assert.deepEqual(movePayload({ id: ' k1 ', columnId: 'todo' }), { ok: true, body: { id: 'k1', columnId: 'todo' } })
  assert.deepEqual(movePayload({ id: 'k1', columnId: 'done', confirm: true }), {
    ok: true, body: { id: 'k1', columnId: 'done', confirm: true },
  })
  assert.equal(movePayload({ columnId: 'todo' }).ok, false)
  assert.equal(movePayload({ id: 'k1' }).ok, false)
  assert.equal(movePayload({ id: 'k1', columnId: 'todo', confirm: 'yes' }).body.confirm, undefined)
})

test('commentPayload: непустой текст в пределах 2000 символов', () => {
  assert.deepEqual(commentPayload({ id: 'k1', content: ' текст ' }), { ok: true, body: { id: 'k1', content: 'текст' } })
  assert.equal(commentPayload({ id: 'k1', content: '   ' }).ok, false)
  assert.equal(commentPayload({ id: 'k1', content: 'x'.repeat(2000) }).ok, true)
  assert.equal(commentPayload({ id: 'k1', content: 'x'.repeat(2001) }).ok, false)
  assert.equal(commentPayload({ content: 'x' }).ok, false)
})
