// k5932: общий реестр живых субагентов всех сессий DSH проекта (heartbeat с TTL).
//
// Раньше панель/инструменты видели только дерево своей сессии и один общий
// .dsh/agents-live.json, который каждая сессия перезаписывала своим списком.
// Теперь каждая сессия пишет heartbeat своих субагентов в строки agent_live
// (ключ владельца - корневая сессия/лид), а читатели объединяют свежие строки
// всех сессий. Строка живёт до истечения TTL; протухшая не доказывает живость.
import { nowIso, withTransaction } from './db.mjs';

/** Статусы heartbeat: running - сессия агента работает, inactive - известна, но не активна. */
export const AGENT_LIVE_STATUSES = Object.freeze(['running', 'inactive']);

/** TTL heartbeat по умолчанию (мин): тот же, что окно свежести снимка agents-live.json. */
export const AGENT_LIVE_DEFAULT_TTL_MIN = 5;

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const toIso = (value, name) => {
  const text = String(value ?? '');
  const ms = Date.parse(text);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) || !Number.isFinite(ms)) {
    throw new TypeError(name + ': ISO-время обязательно');
  }
  return new Date(ms).toISOString();
};

const nullableText = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
};

const normalizeStatus = (status) => (AGENT_LIVE_STATUSES.includes(status) ? status : 'inactive');

const toRow = (row, { nowMs = null, ttlMs = null } = {}) => {
  const seenMs = Date.parse(String(row.seen_at ?? ''));
  const ageMs = nowMs !== null && Number.isFinite(seenMs) ? nowMs - seenMs : null;
  const ageMin = ageMs === null ? null : Math.max(0, Math.round(ageMs / 60000));
  return {
    name: row.name,
    owner: row.owner,
    ownerLabel: row.owner_label ?? null,
    sessionId: row.session_id ?? null,
    status: row.status,
    cardId: row.card_id ?? null,
    model: row.model ?? null,
    role: row.role ?? null,
    description: row.description ?? null,
    seenAt: row.seen_at,
    ageMin,
    fresh: ageMs === null ? null : ageMs <= ttlMs,
  };
};

export function createAgentLiveRepository(db) {
  const deleteOwnerStmt = db.prepare('DELETE FROM agent_live WHERE owner = ?');
  const deleteNameStmt = db.prepare('DELETE FROM agent_live WHERE name = ?');
  const deleteNameOwnerStmt = db.prepare('DELETE FROM agent_live WHERE name = ? AND owner = ?');
  const insertStmt = db.prepare(
    'INSERT INTO agent_live (name, owner, owner_label, session_id, status, card_id, model, role, description, seen_at) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) '
    + 'ON CONFLICT(owner, name) DO UPDATE SET owner_label = excluded.owner_label, session_id = excluded.session_id, '
    + 'status = excluded.status, card_id = excluded.card_id, model = excluded.model, role = excluded.role, '
    + 'description = excluded.description, seen_at = excluded.seen_at',
  );
  const allStmt = db.prepare('SELECT * FROM agent_live ORDER BY owner, name');
  const ownerStmt = db.prepare('SELECT * FROM agent_live WHERE owner = ? ORDER BY name');
  const nameStmt = db.prepare('SELECT * FROM agent_live WHERE name = ? ORDER BY seen_at DESC, owner');
  const pruneStmt = db.prepare('DELETE FROM agent_live WHERE seen_at < ?');

  const validateTtl = (ttlMin) => {
    const n = Number(ttlMin);
    if (!Number.isFinite(n) || n <= 0) throw new TypeError('agent_live.ttlMin: положительное число минут обязательно');
    return n;
  };

  return {
    /** Заменить heartbeat-строки одного владельца (сессии/лида) его текущим деревом агентов. */
    replaceOwner({ owner, ownerLabel = null, rows = [], now = nowIso() } = {}) {
      requireText(owner, 'agent_live.owner');
      const seenAt = toIso(now, 'agent_live.now');
      if (!Array.isArray(rows)) throw new TypeError('agent_live.rows: массив строк обязателен');
      const byName = new Map();
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const name = typeof row.name === 'string' ? row.name.trim() : '';
        if (!name) continue;
        byName.set(name, {
          name,
          ownerLabel: nullableText(row.ownerLabel ?? row.owner_label ?? ownerLabel),
          sessionId: nullableText(row.sessionId ?? row.session_id),
          status: normalizeStatus(row.status),
          cardId: nullableText(row.cardId ?? row.card_id),
          model: nullableText(row.model),
          role: nullableText(row.role),
          description: nullableText(row.description ?? row.label),
        });
      }
      withTransaction(db, () => {
        deleteOwnerStmt.run(owner);
        for (const row of byName.values()) {
          insertStmt.run(
            row.name, owner, row.ownerLabel, row.sessionId, row.status, row.cardId,
            row.model, row.role, row.description, seenAt,
          );
        }
      });
      return { owner, count: byName.size, seenAt };
    },

    /**
     * k5950: записать heartbeat одного агента, не затирая остальных агентов владельца
     * (в отличие от replaceOwner). Нужен восстановлению сессии: после sendMessage
     * агент снова работает, и тик не должен видеть его протухшим.
     */
    beat({
      name, owner, ownerLabel = null, sessionId = null, status = 'running',
      cardId = null, model = null, role = null, description = null, now = nowIso(),
    } = {}) {
      const agentName = requireText(name, 'agent_live.name');
      const ownerKey = requireText(owner, 'agent_live.owner');
      const seenAt = toIso(now, 'agent_live.now');
      insertStmt.run(
        agentName, ownerKey, nullableText(ownerLabel), nullableText(sessionId), normalizeStatus(status),
        nullableText(cardId), nullableText(model), nullableText(role), nullableText(description), seenAt,
      );
      return { name: agentName, owner: ownerKey, status: normalizeStatus(status), seenAt };
    },

    /** Все строки heartbeat с возрастом и признаком свежести относительно now/ttlMin. */
    list({ now = nowIso(), ttlMin = AGENT_LIVE_DEFAULT_TTL_MIN, owner = null } = {}) {
      const nowIsoValue = toIso(now, 'agent_live.now');
      const ttl = validateTtl(ttlMin);
      const stmt = owner === null || owner === undefined ? allStmt : ownerStmt;
      const rows = owner === null || owner === undefined ? stmt.all() : stmt.all(requireText(owner, 'agent_live.owner'));
      const opts = { nowMs: Date.parse(nowIsoValue), ttlMs: ttl * 60000 };
      return rows.map((row) => toRow(row, opts));
    },

    /** Строки конкретного агента из всех сессий (свежие первыми). */
    find(name, { now = nowIso(), ttlMin = AGENT_LIVE_DEFAULT_TTL_MIN } = {}) {
      requireText(name, 'agent_live.name');
      const nowIsoValue = toIso(now, 'agent_live.now');
      const ttl = validateTtl(ttlMin);
      const opts = { nowMs: Date.parse(nowIsoValue), ttlMs: ttl * 60000 };
      return nameStmt.all(name).map((row) => toRow(row, opts));
    },

    /** Убрать heartbeat агента (по всем владельцам или одного владельца). */
    remove(name, { owner = null } = {}) {
      requireText(name, 'agent_live.name');
      if (owner === null || owner === undefined) return deleteNameStmt.run(name).changes;
      return deleteNameOwnerStmt.run(name, requireText(owner, 'agent_live.owner')).changes;
    },

    removeOwner(owner) {
      return deleteOwnerStmt.run(requireText(owner, 'agent_live.owner')).changes;
    },

    /** Удалить протухшие heartbeat-строки; возвращает число удалённых. */
    prune({ now = nowIso(), ttlMin = AGENT_LIVE_DEFAULT_TTL_MIN } = {}) {
      const nowIsoValue = toIso(now, 'agent_live.now');
      const ttl = validateTtl(ttlMin);
      const cutoff = new Date(Date.parse(nowIsoValue) - ttl * 60000).toISOString();
      return pruneStmt.run(cutoff).changes;
    },
  };
}
