// Репозитории доски (k4636): колонки, карточки и комментарии. Весь SQL по ним живёт здесь.
import { nowIso } from './db.mjs';

// Поля карточки, которые можно менять через update: имя в API -> колонка в БД.
const CARD_PATCH_COLUMNS = Object.freeze({
  columnId: 'column_id',
  title: 'title',
  type: 'type',
  priority: 'priority',
  note: 'note',
  doneAt: 'done_at',
});

const toColumn = (row) => (row
  ? { id: row.id, title: row.title, position: row.position, wipLimit: row.wip_limit }
  : null);

const toCard = (row) => (row
  ? {
    id: row.id,
    columnId: row.column_id,
    title: row.title,
    type: row.type,
    priority: row.priority,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    doneAt: row.done_at,
  }
  : null);

const toComment = (row) => (row
  ? { id: Number(row.id), cardId: row.card_id, author: row.author, source: row.source, text: row.text, createdAt: row.created_at }
  : null);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const requireInteger = (value, name) => {
  if (!Number.isInteger(value)) throw new TypeError(name + ': целое число обязательно');
  return value;
};

/** Частичное обновление карточки: меняются только переданные поля, updated_at - всегда. */
function patchCard(db, id, patch) {
  const entries = Object.entries(CARD_PATCH_COLUMNS).filter(([key]) => patch[key] !== undefined);
  if (!entries.length) return;
  const set = entries.map(([, column]) => column + ' = ?').join(', ');
  const values = entries.map(([key]) => patch[key]);
  db.prepare('UPDATE cards SET ' + set + ', updated_at = ? WHERE id = ?').run(...values, nowIso(), id);
}

export function createColumnsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM columns WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM columns ORDER BY position, id');
  const upsertStmt = db.prepare(
    'INSERT INTO columns (id, title, position, wip_limit) VALUES (?, ?, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET title = excluded.title, position = excluded.position, wip_limit = excluded.wip_limit',
  );
  const removeStmt = db.prepare('DELETE FROM columns WHERE id = ?');

  return {
    get: (id) => toColumn(getStmt.get(id)),
    list: () => listStmt.all().map(toColumn),
    /** Создать колонку или обновить её порядок/лимит (доска приходит целиком). */
    save({ id, title, position, wipLimit = null }) {
      requireText(id, 'columns.id');
      requireText(title, 'columns.title');
      requireInteger(position, 'columns.position');
      if (wipLimit !== null) requireInteger(wipLimit, 'columns.wipLimit');
      upsertStmt.run(id, title, position, wipLimit);
      return toColumn(getStmt.get(id));
    },
    /** Удаление колонки с карточками отклоняет внешний ключ, а не тихая потеря данных. */
    remove: (id) => removeStmt.run(id).changes > 0,
  };
}

export function createCardsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM cards WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM cards ORDER BY created_at, id');
  const listByColumnStmt = db.prepare('SELECT * FROM cards WHERE column_id = ? ORDER BY created_at, id');
  const countByColumnStmt = db.prepare('SELECT COUNT(*) AS n FROM cards WHERE column_id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO cards (id, column_id, title, type, priority, note, created_at, updated_at, done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const removeStmt = db.prepare('DELETE FROM cards WHERE id = ?');
  const insertCommentStmt = db.prepare(
    'INSERT INTO card_comments (card_id, author, source, text, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  const getCommentStmt = db.prepare('SELECT * FROM card_comments WHERE id = ?');
  const listCommentsStmt = db.prepare('SELECT * FROM card_comments WHERE card_id = ? ORDER BY created_at, id');

  return {
    get: (id) => toCard(getStmt.get(id)),
    list: () => listStmt.all().map(toCard),
    listByColumn: (columnId) => listByColumnStmt.all(columnId).map(toCard),
    countByColumn: (columnId) => Number(countByColumnStmt.get(columnId).n),
    create({ id, columnId, title, type = null, priority = null, note = null, createdAt = nowIso(), doneAt = null }) {
      requireText(id, 'cards.id');
      requireText(columnId, 'cards.columnId');
      requireText(title, 'cards.title');
      insertStmt.run(id, columnId, title, type, priority, note, createdAt, createdAt, doneAt);
      return toCard(getStmt.get(id));
    },
    update(id, patch = {}) {
      patchCard(db, id, patch);
      return toCard(getStmt.get(id));
    },
    move(id, columnId) {
      requireText(columnId, 'cards.columnId');
      patchCard(db, id, { columnId });
      return toCard(getStmt.get(id));
    },
    complete(id, doneAt = nowIso()) {
      patchCard(db, id, { doneAt });
      return toCard(getStmt.get(id));
    },
    /** Удаление карточки каскадом удаляет её комментарии (см. schema.sql). */
    remove: (id) => removeStmt.run(id).changes > 0,
    addComment({ cardId, author, source = 'agent', text, createdAt = nowIso() }) {
      requireText(cardId, 'card_comments.cardId');
      requireText(author, 'card_comments.author');
      requireText(text, 'card_comments.text');
      if (source !== 'human' && source !== 'agent') throw new TypeError("card_comments.source: 'human' или 'agent'");
      const result = insertCommentStmt.run(cardId, author, source, text, createdAt);
      return toComment(getCommentStmt.get(result.lastInsertRowid));
    },
    listComments: (cardId) => listCommentsStmt.all(cardId).map(toComment),
  };
}
