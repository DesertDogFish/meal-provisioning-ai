// Уведомления оркестратора (k5812): центр S8 и подтверждение прочтения.
// payload хранится JSON-объектом строкой (как events.payload_json), время - ISO-8601 UTC.
import { randomUUID } from 'node:crypto';

import { nowIso } from './db.mjs';

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const toNotification = (row) => (row
  ? {
    id: row.id,
    kind: row.kind,
    cardId: row.card_id,
    payload: JSON.parse(row.payload),
    createdAt: row.created_at,
    ackedAt: row.acked_at,
    ackedBy: row.acked_by,
  }
  : null);

export function createNotificationsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM notifications WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC, id DESC');
  const listUnackedStmt = db.prepare('SELECT * FROM notifications WHERE acked_at IS NULL ORDER BY created_at DESC, id DESC');
  const insertStmt = db.prepare('INSERT INTO notifications (id, kind, card_id, payload, created_at) VALUES (?, ?, ?, ?, ?)');
  // COALESCE: первый ack - источник правды, повтор не перезаписывает ни время, ни автора.
  const ackStmt = db.prepare('UPDATE notifications SET acked_at = COALESCE(acked_at, ?), acked_by = COALESCE(acked_by, ?) WHERE id = ?');
  const unackedCountStmt = db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE acked_at IS NULL');

  return {
    create({ id = randomUUID(), kind, cardId = null, payload = {}, createdAt = nowIso() } = {}) {
      requireText(id, 'notifications.id');
      requireText(kind, 'notifications.kind');
      if (cardId !== null) requireText(cardId, 'notifications.cardId');
      if (!isPlainObject(payload)) throw new TypeError('notifications.payload: JSON-объект обязателен');
      requireText(createdAt, 'notifications.createdAt');
      insertStmt.run(id, kind, cardId, JSON.stringify(payload), createdAt);
      return toNotification(getStmt.get(id));
    },
    list({ unackedOnly = false } = {}) {
      if (typeof unackedOnly !== 'boolean') throw new TypeError('notifications.unackedOnly: boolean');
      return (unackedOnly ? listUnackedStmt : listStmt).all().map(toNotification);
    },
    /** Идемпотентно: повтор возвращает ту же строку с прежними ackedAt/ackedBy; null - уведомления нет. */
    ack(id, ackedBy = 'user', ackedAt = nowIso()) {
      requireText(id, 'notifications.ack.id');
      requireText(ackedBy, 'notifications.ack.ackedBy');
      requireText(ackedAt, 'notifications.ack.ackedAt');
      ackStmt.run(ackedAt, ackedBy, id);
      return toNotification(getStmt.get(id));
    },
    unackedCount: () => Number(unackedCountStmt.get().n),
  };
}
