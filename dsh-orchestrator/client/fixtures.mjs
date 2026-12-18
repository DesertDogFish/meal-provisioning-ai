// k5770: фикстуры клиента панели для тестов рендера без DOM.
// Формы совпадают с ответами хост-роутов panel-routes.mjs.

/** Доска: 2 колонки, 3 карточки, счётчики колонок как их отдаёт store. */
export const BOARD = Object.freeze({
  columns: [
    { id: 'todo', title: 'Todo', position: 0, wipLimit: null, cards: 2 },
    { id: 'in_progress', title: 'In Progress', position: 1, wipLimit: 3, cards: 1 },
  ],
  cards: [
    { id: 'k1', title: 'Первая', columnId: 'todo', column: 'Todo', status: 'waiting', priority: 'P2', agent: null },
    { id: 'k2', title: 'Вторая', columnId: 'todo', column: 'Todo', status: 'running', priority: 'P1', agent: 'coder-1a' },
    { id: 'k3', title: 'Третья', columnId: 'in_progress', column: 'In Progress', status: 'waiting', priority: 'P3', agent: null },
  ],
})

/** Доска с карточкой колонки, которой нет в columns: она не должна потеряться. */
export const BOARD_WITH_ORPHAN = Object.freeze({
  columns: [{ id: 'todo', title: 'Todo', position: 0, wipLimit: null, cards: 1 }],
  cards: [
    { id: 'k1', title: 'Первая', columnId: 'todo' },
    { id: 'k9', title: 'Сирота', columnId: 'review' },
  ],
})

/** Пустая доска: колонки есть, карточек нет. */
export const EMPTY_BOARD = Object.freeze({
  columns: [{ id: 'todo', title: 'Todo', position: 0, wipLimit: null, cards: 0 }],
  cards: [],
})

/** Карточка с комментариями и событиями - ответ GET /card?id=k1. */
export const CARD = Object.freeze({
  id: 'k1',
  title: 'Первая',
  columnId: 'todo',
  column: 'Todo',
  status: 'waiting',
  priority: 'P2',
  agent: null,
  updatedAt: '2026-12-18T10:00:00.000Z',
  comments: [{ id: 'c1', author: 'lead', text: 'Проверь' }],
  events: [
    { id: 2, ts: '2026-12-18T10:00:00.000Z', kind: 'comment_added', reason: null },
    { id: 1, ts: '2026-12-18T09:00:00.000Z', kind: 'card_updated', reason: 'panel' },
  ],
})

/** Конверт отказа хост-роута. */
export const ERROR_ENVELOPE = Object.freeze({ ok: false, code: 'CARD_NOT_FOUND', message: 'карточка «k404» не найдена' })
