// Журнал событий оркестратора (k4636, k4678): started/stage/ready_for_accept/blocked/done
// и переходы колонок column_enter/column_leave.
import { nowIso, withTransaction } from './db.mjs';

const toEvent = (row) => (row
  ? {
    id: Number(row.id),
    ts: row.ts,
    kind: row.kind,
    cardId: row.card_id,
    agent: row.agent,
    payload: row.payload_json === null ? null : JSON.parse(row.payload_json),
  }
  : null);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

export function createEventsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM events WHERE id = ?');
  const insertStmt = db.prepare('INSERT INTO events (ts, kind, card_id, agent, payload_json) VALUES (?, ?, ?, ?, ?)');

  /** Общая запись события: append и columnMove пишут в журнал одинаково. */
  const appendEvent = ({ kind, ts = nowIso(), cardId = null, agent = null, payload = null }) => {
    if (typeof kind !== 'string' || !kind.trim()) throw new TypeError('events.kind: непустая строка обязательна');
    const payloadJson = payload === null || payload === undefined ? null : JSON.stringify(payload);
    const result = insertStmt.run(ts, kind, cardId, agent, payloadJson);
    return toEvent(getStmt.get(result.lastInsertRowid));
  };

  return {
    /** payload - любой JSON-сериализуемый объект; хранится текстом, наружу отдаётся разобранным. */
    append: appendEvent,
    /**
     * Переход карточки между колонками - два события с общим временем:
     * column_leave (ушла из from) и column_enter (пришла в to), payload {from, to, reason}.
     */
    columnMove({ cardId, from, to, reason = null, agent = null, ts = nowIso() }) {
      requireText(cardId, 'events.columnMove.cardId');
      requireText(from, 'events.columnMove.from');
      requireText(to, 'events.columnMove.to');
      if (reason !== null && typeof reason !== 'string') throw new TypeError('events.columnMove.reason: строка или null');
      const payload = { from, to, reason };
      return withTransaction(db, () => [
        appendEvent({ kind: 'column_leave', ts, cardId, agent, payload }),
        appendEvent({ kind: 'column_enter', ts, cardId, agent, payload }),
      ]);
    },
    get: (id) => toEvent(getStmt.get(id)),
    /** Свежие события первыми; фильтры - данные, а не режимы. since/until - по ts (ISO-8601). */
    list({ cardId, kind, since, until, limit = 100 } = {}) {
      const where = [];
      const values = [];
      if (cardId !== undefined) {
        where.push('card_id = ?');
        values.push(cardId);
      }
      if (kind !== undefined) {
        where.push('kind = ?');
        values.push(kind);
      }
      if (since !== undefined) {
        where.push('ts >= ?');
        values.push(since);
      }
      if (until !== undefined) {
        where.push('ts <= ?');
        values.push(until);
      }
      const max = Number.isInteger(limit) && limit > 0 ? limit : 100;
      const sql = 'SELECT * FROM events'
        + (where.length ? ' WHERE ' + where.join(' AND ') : '')
        + ' ORDER BY ts DESC, id DESC LIMIT ?';
      return db.prepare(sql).all(...values, max).map(toEvent);
    },
  };
}
