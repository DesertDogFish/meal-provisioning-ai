// Журнал событий оркестратора (k4636): started/stage/ready_for_accept/blocked/done и др.
import { nowIso } from './db.mjs';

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

export function createEventsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM events WHERE id = ?');
  const insertStmt = db.prepare('INSERT INTO events (ts, kind, card_id, agent, payload_json) VALUES (?, ?, ?, ?, ?)');

  return {
    /** payload - любой JSON-сериализуемый объект; хранится текстом, наружу отдаётся разобранным. */
    append({ kind, ts = nowIso(), cardId = null, agent = null, payload = null }) {
      if (typeof kind !== 'string' || !kind.trim()) throw new TypeError('events.kind: непустая строка обязательна');
      const payloadJson = payload === null || payload === undefined ? null : JSON.stringify(payload);
      const result = insertStmt.run(ts, kind, cardId, agent, payloadJson);
      return toEvent(getStmt.get(result.lastInsertRowid));
    },
    get: (id) => toEvent(getStmt.get(id)),
    /** Свежие события первыми; фильтры - данные, а не режимы. */
    list({ cardId, kind, limit = 100 } = {}) {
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
      const max = Number.isInteger(limit) && limit > 0 ? limit : 100;
      const sql = 'SELECT * FROM events'
        + (where.length ? ' WHERE ' + where.join(' AND ') : '')
        + ' ORDER BY ts DESC, id DESC LIMIT ?';
      return db.prepare(sql).all(...values, max).map(toEvent);
    },
  };
}
