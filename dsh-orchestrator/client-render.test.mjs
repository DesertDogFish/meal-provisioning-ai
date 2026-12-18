// k5770: тесты чистых функций рендера клиента без DOM.
// Модуль берётся из client-render.mjs (Node-адаптер над фабрикой client.js), данные - из фикстур.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ackPayload, attachmentList, attachmentPayload, cardSummary, commentAck, commentPayload, eventLine, flowDecision, flowPayload,
  flowRefusal, groupBoard, journalLine, journalMerge, journalPath, metricView, metricsPath, movePayload,
  notePayload, panelState, pickWorkspaceId, resourceState, settingInput, settingPayload, settingSections,
  soulInsertPayload, soulRestorePayload, soulSetPayload, soulVersionLine,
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

test('notePayload: id обязателен, описание - строка (пустая очищает)', () => {
  assert.deepEqual(notePayload({ id: ' k1 ', note: 'текст' }), { ok: true, body: { id: 'k1', patch: { note: 'текст' } } })
  assert.deepEqual(notePayload({ id: 'k1', note: '' }), { ok: true, body: { id: 'k1', patch: { note: '' } } })
  assert.equal(notePayload({ note: 'x' }).ok, false)
  assert.equal(notePayload({ id: 'k1' }).ok, false)
})

test('ackPayload: карточка и комментарий обязательны', () => {
  assert.deepEqual(ackPayload({ id: ' k1 ', commentId: ' c1 ' }), { ok: true, body: { id: 'k1', commentId: 'c1' } })
  assert.equal(ackPayload({ id: 'k1' }).ok, false)
  assert.equal(ackPayload({ commentId: 'c1' }).ok, false)
})

test('attachmentList: вложения карточки без мусора и с нормализованными полями', () => {
  const list = attachmentList({
    attachments: [
      {
        id: 'a1', name: 'photo.png', mime: 'image/png', size: 2048,
        url: '/api/orchestrator/card/attachment?id=a1', addedBy: 'user', addedAt: 'ts',
      },
      { id: '', name: 'без id' },
      null,
    ],
  })
  assert.deepEqual(list, [{
    id: 'a1', name: 'photo.png', mime: 'image/png', size: 2048,
    url: '/api/orchestrator/card/attachment?id=a1', addedBy: 'user', addedAt: 'ts',
  }])
  assert.deepEqual(attachmentList(null), [])
  assert.deepEqual(attachmentList({ attachments: [] }), [])
})

test('attachmentPayload: id, имя и base64 без data-префикса', () => {
  assert.deepEqual(
    attachmentPayload({ id: ' k1 ', name: ' a.png ', dataBase64: 'data:image/png;base64,AAAA' }),
    { ok: true, body: { id: 'k1', name: 'a.png', dataBase64: 'AAAA' } },
  )
  assert.deepEqual(attachmentPayload({ id: 'k1', name: 'a.png', dataBase64: ' AAAA ' }), {
    ok: true, body: { id: 'k1', name: 'a.png', dataBase64: 'AAAA' },
  })
  assert.equal(attachmentPayload({ name: 'a.png', dataBase64: 'AAAA' }).ok, false)
  assert.equal(attachmentPayload({ id: 'k1', dataBase64: 'AAAA' }).ok, false)
  assert.equal(attachmentPayload({ id: 'k1', name: 'a.png' }).ok, false)
  assert.equal(attachmentPayload({ id: 'k1', name: 'a.png', dataBase64: '  ' }).ok, false)
  assert.equal(attachmentPayload({ id: 'k1', name: 'a.png', dataBase64: 'data:image/png;base64' }).ok, false)
})

test('flowPayload: decision уходит только булевым', () => {
  assert.deepEqual(flowPayload({ card: ' k1 ', event: ' accept ' }), { ok: true, body: { card: 'k1', event: 'accept' } })
  assert.deepEqual(flowPayload({ card: 'k1', event: 'accept', decision: false }), {
    ok: true, body: { card: 'k1', event: 'accept', decision: false },
  })
  assert.equal(flowPayload({ card: 'k1', event: 'accept', decision: 'yes' }).body.decision, undefined)
  assert.equal(flowPayload({ event: 'accept' }).ok, false)
  assert.equal(flowPayload({ card: 'k1' }).ok, false)
})

test('flowDecision: на owner-этапе вперёд true, возврат false; на auto решения нет', () => {
  assert.equal(flowDecision(true, 'accept'), true)
  assert.equal(flowDecision(true, 'return'), false)
  assert.equal(flowDecision(false, 'accept'), undefined)
})

test('flowRefusal: отказ из ответа роута и из ошибки запроса', () => {
  const refusal = {
    ok: false, reason: 'CHECKS_FAILED: нет ready_for_accept', state: 'coding',
    checks: [{ id: 'report-numbers', ok: false, detail: 'нет ready_for_accept' }],
  }
  const expected = { reason: refusal.reason, state: 'coding', checks: refusal.checks }
  assert.deepEqual(flowRefusal(refusal), expected)
  assert.deepEqual(flowRefusal({ details: refusal }), expected)
  assert.equal(flowRefusal({ ok: true }), null)
  assert.equal(flowRefusal(null), null)
})

test('commentAck: обязательность, счётчик и подтверждение текущим агентом', () => {
  assert.deepEqual(commentAck({ requiresAck: true, acks: [{ agent: 'lead' }, { agent: 'user' }] }), {
    required: true, acked: true, count: 2,
  })
  assert.deepEqual(commentAck({ requiresAck: true, acks: [] }), { required: true, acked: false, count: 0 })
  assert.deepEqual(commentAck({ text: 'обычный' }), { required: false, acked: false, count: 0 })
})

/** Доска store: 6 колонок и 219 карточек - рендер не должен терять ни одной. */
function largeBoard() {
  const columns = ['triage', 'todo', 'in_progress', 'review', 'done', 'archive']
    .map((id, position) => ({ id, title: id.toUpperCase(), position, wipLimit: null, cards: 0 }))
  const cards = []
  for (let i = 1; i <= 219; i += 1) {
    const column = columns[i % columns.length]
    cards.push({ id: 'k' + i, title: 'Карточка ' + i, columnId: column.id, column: column.title })
  }
  return { columns, cards }
}

test('groupBoard: 6 колонок и 219 карточек - все карточки дошли до рендера', () => {
  const board = largeBoard()
  const grouped = groupBoard(board)
  assert.equal(grouped.total, 219)
  assert.deepEqual(grouped.columns.map((column) => column.id), ['triage', 'todo', 'in_progress', 'review', 'done', 'archive'])
  const ids = grouped.columns.flatMap((column) => column.cards.map((card) => card.id))
  assert.equal(ids.length, 219)
  assert.deepEqual([...ids].sort(), board.cards.map((card) => card.id).sort())
  for (const column of grouped.columns) assert.ok(column.cards.length > 0)
})

test('groupBoard: колонки без карточек остаются на доске', () => {
  const grouped = groupBoard(EMPTY_BOARD)
  assert.deepEqual(grouped.columns.map((column) => [column.id, column.cards.length]), [['todo', 0]])
})

test('groupBoard: карточки колонки без записи в columns идут в хвост отдельными колонками', () => {
  const grouped = groupBoard({
    columns: [{ id: 'todo', title: 'Todo', position: 0 }],
    cards: [
      { id: 'k1', columnId: 'todo', column: 'Todo' },
      { id: 'k2', columnId: 'review', column: 'Review' },
      { id: 'k3', columnId: 'review' },
      { id: 'k4' },
    ],
  })
  assert.equal(grouped.total, 4)
  assert.deepEqual(grouped.columns.map((column) => column.id), ['todo', 'review', ''])
  assert.equal(grouped.columns[1].orphan, true)
  assert.equal(grouped.columns[1].title, 'Review')
  assert.deepEqual(grouped.columns[1].cards.map((card) => card.id), ['k2', 'k3'])
  assert.equal(grouped.columns[2].title, 'Без колонки')
  assert.deepEqual(grouped.columns[2].cards.map((card) => card.id), ['k4'])
})

test('pickWorkspaceId: workspace сессии, иначе единственный, иначе пусто', () => {
  const snapshot = {
    items: [
      { workspaceId: 'w1', sessionIds: ['s1'] },
      { workspaceId: 'w2', sessionIds: ['s2'] },
    ],
  }
  assert.equal(pickWorkspaceId(snapshot, 's2'), 'w2')
  assert.equal(pickWorkspaceId(snapshot, 's9'), '')
  assert.equal(pickWorkspaceId({ items: [{ workspaceId: 'w1' }] }, ''), 'w1')
  assert.equal(pickWorkspaceId(null, 's1'), '')
})

test('settingSections: разделы по первому сегменту, секрет - маркером', () => {
  const sections = settingSections({
    board: { mode: 'kanban', doneLimit: 15 },
    git: { token: { set: true } },
    secretKeySource: 'env',
  })
  assert.deepEqual(sections.map((section) => [section.id, section.entries.map((entry) => entry.key)]), [
    ['board', ['board.mode', 'board.doneLimit']],
    ['git', ['git.token']],
    ['прочее', ['secretKeySource']],
  ])
  assert.deepEqual(sections[1].entries[0].value, { set: true })
  assert.equal(settingInput(sections[1].entries[0].value), '')
  assert.equal(settingInput(sections[0].entries[1].value), '15')
  assert.deepEqual(settingSections(null), [])
})

test('settingPayload: тип из текущего значения, мусор не отправляется', () => {
  assert.deepEqual(settingPayload('board.doneLimit', '20', 15), { ok: true, body: { key: 'board.doneLimit', value: 20 } })
  assert.equal(settingPayload('board.doneLimit', 'двадцать', 15).ok, false)
  assert.deepEqual(settingPayload('board.intakeOpen', 'false', true), { ok: true, body: { key: 'board.intakeOpen', value: false } })
  assert.equal(settingPayload('board.intakeOpen', 'maybe', true).ok, false)
  assert.deepEqual(settingPayload('board.mode', 'release', 'kanban'), { ok: true, body: { key: 'board.mode', value: 'release' } })
  assert.equal(settingPayload('git.token', '', { set: true }).ok, false)
  assert.deepEqual(settingPayload('git.token', 'tok', { set: false }), { ok: true, body: { key: 'git.token', value: 'tok' } })
  assert.equal(settingPayload('', 'x', 'y').ok, false)
})

test('soul payloads: роль, текст и версия проверяются до отправки', () => {
  assert.deepEqual(soulSetPayload({ role: ' coder ', text: '' }), { ok: true, body: { role: 'coder', text: '' } })
  assert.equal(soulSetPayload({ role: '', text: 'x' }).ok, false)
  assert.equal(soulSetPayload({ role: 'coder' }).ok, false)
  assert.deepEqual(soulInsertPayload({ role: 'coder', text: ' вставка ', ownerInstruction: ' ' }), {
    ok: true, body: { role: 'coder', text: 'вставка' },
  })
  assert.equal(soulInsertPayload({ role: 'coder', text: '  ' }).ok, false)
  assert.deepEqual(soulRestorePayload({ role: 'coder', version: '2' }), { ok: true, body: { role: 'coder', version: 2 } })
  assert.equal(soulRestorePayload({ role: 'coder', version: 0 }).ok, false)
})

test('soulVersionLine и resourceState: строка версии и общий S10', () => {
  assert.equal(
    soulVersionLine({ version: 3, changedBy: 'user', changedAt: '2026-12-18T10:00:00.000Z' }),
    'v3 · user · 2026-12-18 10:00',
  )
  assert.equal(soulVersionLine({ version: 1 }), 'v1 · ? · ')
  assert.equal(resourceState({ offline: true, error: 'x', loading: true }), 'offline')
  assert.equal(resourceState({ error: 'x', loading: true }), 'error')
  assert.equal(resourceState({ data: null }), 'loading')
  assert.equal(resourceState({ data: [], empty: true }), 'empty')
  assert.equal(resourceState({ data: [] }), 'ready')
})

/* ---------- D4: метрики и журнал ---------- */

/** Ответ metric_show окна: 3 карточки, 3 события, 2 замера на 40 минут. */
const METRIC_DATA = Object.freeze({
  ok: true,
  window: { from: '2026-01-01T00:00:00.000Z', to: '2026-01-02T00:00:00.000Z' },
  metrics: {
    cards: { byColumn: { todo: 2, done: 1 }, byStatus: { waiting: 2, done: 1 } },
    events: { byKind: { done: 1, stage: 2 } },
    measurements: { count: 2, totalMin: 40 },
  },
})

test('metricsPath: окно периода в ISO и отбор агрегатов', () => {
  const now = Date.parse('2026-12-18T12:00:00.000Z')
  assert.equal(
    metricsPath({ days: 7, now }),
    'metrics?from=2026-12-11T12%3A00%3A00.000Z&to=2026-12-18T12%3A00%3A00.000Z',
  )
  const filtered = metricsPath({ days: 30, now, metrics: ['cards.byColumn', ' measurements.count ', ''] })
  assert.match(filtered, /&metrics=cards\.byColumn%2Cmeasurements\.count$/)
  const query = new URLSearchParams(filtered.split('?')[1])
  assert.equal(query.get('from'), '2026-11-18T12:00:00.000Z')
  assert.equal(metricsPath({ now, metrics: [] }).includes('metrics='), false)
  assert.equal(new URLSearchParams(metricsPath({ days: 0, now }).split('?')[1]).get('from'), '2026-11-18T12:00:00.000Z')
})

test('metricView: KPI из чисел окна и разбивка по убыванию', () => {
  const view = metricView(METRIC_DATA)
  assert.equal(view.empty, false)
  assert.deepEqual(view.kpis.map((kpi) => [kpi.id, kpi.value]), [['cards', 3], ['events', 3], ['measurements', 2]])
  assert.equal(view.kpis[2].hint, '40 мин')
  assert.deepEqual(view.groups.map((group) => [group.id, group.rows.map((row) => row.key)]), [
    ['cards.byColumn', ['todo', 'done']],
    ['cards.byStatus', ['waiting', 'done']],
    ['events.byKind', ['stage', 'done']],
    ['measurements', ['count', 'totalMin']],
  ])
  assert.deepEqual(view.window, METRIC_DATA.window)
})

test('metricView: пустой ответ - empty, а не нули без подписи', () => {
  const view = metricView({
    metrics: { cards: { byColumn: {}, byStatus: {} }, events: { byKind: {} }, measurements: { count: 0, totalMin: 0 } },
  })
  assert.equal(view.empty, true)
  assert.equal(view.window, null)
  assert.deepEqual(view.groups[0].rows, [])
  assert.deepEqual(metricView(null).kpis.map((kpi) => kpi.value), [0, 0, 0])
})

test('journalPath: пустые фильтры не пишутся, курсор и лимит - целыми', () => {
  assert.equal(journalPath(), 'journal')
  assert.equal(
    journalPath({ kind: ' done ', card: 'k1', since: 5, limit: 20 }),
    'journal?kind=done&card=k1&since=5&limit=20',
  )
  assert.equal(journalPath({ kind: '', card: '  ', since: 0, limit: -1 }), 'journal')
  assert.equal(journalPath({ kind: 'a b', since: 1.5 }), 'journal?kind=a%20b')
})

test('journalMerge: по id без дублей, курсор не откатывается', () => {
  const current = [{ id: 1 }, { id: 3 }]
  const merged = journalMerge(current, { events: [{ id: 2 }, { id: 3 }, { id: 4 }], cursor: 4 })
  assert.deepEqual(merged.events.map((event) => event.id), [1, 2, 3, 4])
  assert.equal(merged.cursor, 4)
  assert.equal(merged.added, 2)
  const older = journalMerge(merged.events, { events: [{ id: 0 }], cursor: 0 })
  assert.deepEqual(older.events.map((event) => event.id), [0, 1, 2, 3, 4])
  assert.equal(older.cursor, 4, 'страница старых событий не сдвигает live-курсор')
  assert.deepEqual(journalMerge(null, null), { events: [], cursor: 0, added: 0 })
})

test('journalLine: время, вид, карточка и автор одной строкой', () => {
  assert.equal(
    journalLine({ id: 7, ts: '2026-12-18T10:00:00.000Z', kind: 'comment_added', cardId: 'k1', actor: 'lead' }),
    '12-18 10:00:00 · comment_added · k1 · lead',
  )
  assert.equal(
    journalLine({ ts: '2026-12-18T10:00:00.000Z', kind: 'tick', agent: 'coder-1' }),
    '12-18 10:00:00 · tick · coder-1',
  )
  assert.equal(journalLine(null), '? · ?')
})

