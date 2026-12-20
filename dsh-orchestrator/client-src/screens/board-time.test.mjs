// k5936: подписи времени доски - только форматирование полей сервера.
// Доказательства: минуты карточки, компактные часы колонки, перерасход акцентом,
// Done/Archive и карточка без прогноза ничего не рисуют, остаток берётся из ответа.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { cardTimeView, columnTimeView, durationLabel } from './board-time.js'

const COLUMN = { id: 'in_progress', title: 'In Progress', time: { sumKind: 'remaining' } }

test('durationLabel: минуты до часа, часы, часы и минуты', () => {
  assert.equal(durationLabel(25), '25 мин')
  assert.equal(durationLabel(60), '1 ч')
  assert.equal(durationLabel(260), '4 ч 20 м')
  assert.equal(durationLabel(0), '0 мин')
  assert.equal(durationLabel(-5), '0 мин')
})

test('cardTimeView: неначатая показывает прогноз, tooltip - прогноз/прошло/осталось', () => {
  const view = cardTimeView(
    { forecastMin: 60, elapsedMin: 0, remainingMin: 60, overrunMin: 0, started: false },
    COLUMN,
  )
  assert.deepEqual(view, {
    text: '~60 мин',
    title: 'прогноз 60 мин · прошло 0 мин · осталось 60',
    overrun: false,
  })
})

test('cardTimeView: в работе показывает остаток из поля сервера, а не свою арифметику', () => {
  // remaining намеренно не равен forecast - elapsed: рисуем число бэкенда.
  const view = cardTimeView(
    { forecastMin: 60, elapsedMin: 1, remainingMin: 55, overrunMin: 0, started: true },
    COLUMN,
  )
  assert.equal(view.text, 'осталось ~55 мин')
  assert.equal(view.title, 'прогноз 60 мин · прошло 1 мин · осталось 55')
  assert.equal(view.overrun, false)
})

test('cardTimeView: перерасход акцентный, остаток не отрицательный', () => {
  const view = cardTimeView(
    { forecastMin: 60, elapsedMin: 70, remainingMin: 0, overrunMin: 10, started: true },
    COLUMN,
  )
  assert.deepEqual(view, {
    text: 'перерасход 10 мин',
    title: 'прогноз 60 мин · прошло 70 мин · перерасход 10 мин',
    overrun: true,
  })
})

test('cardTimeView: без прогноза и в Done/Archive чипа нет', () => {
  assert.equal(cardTimeView({ forecastMin: null }, COLUMN), null)
  assert.equal(cardTimeView({ forecastMin: 60, remainingMin: 60 }, { id: 'done', title: 'Done', time: { sumKind: null } }), null)
  assert.equal(cardTimeView({ forecastMin: 60, remainingMin: 60 }, { id: 'todo', title: 'Todo' }), null)
})

test('columnTimeView: неброская сумма и tooltip с карточками/без оценки/перерасходом', () => {
  const view = columnTimeView({
    id: 'in_progress',
    title: 'In Progress',
    time: { sumKind: 'remaining', sumMin: 260, cards: 5, noEstimate: 1, overrunMin: 10 },
  })
  assert.deepEqual(view, {
    text: 'Σ ~4 ч 20 м',
    title: 'карточек: 5 · без оценки: 1 · перерасход: 10 мин',
    overrun: true,
  })
})

test('columnTimeView: Done/Archive и колонка без оценок суммы не рисуют', () => {
  assert.equal(columnTimeView({ id: 'done', title: 'Done', time: { sumKind: null, sumMin: null } }), null)
  assert.equal(columnTimeView({ id: 'todo', title: 'Todo', time: { sumKind: 'forecast', sumMin: null, cards: 1, noEstimate: 1 } }), null)
  assert.equal(columnTimeView({ id: 'todo', title: 'Todo' }), null)
})
