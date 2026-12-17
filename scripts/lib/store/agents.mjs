// Реестр агентов оркестратора (k4636, k4796): имя экземпляра, базовая роль, модель, срок жизни и живой статус.
import { nowIso } from './db.mjs';

/** Живые статусы агента (§13.6): идёт / ждёт / висит / упал. Тот же список в сервисе live-status (k4757). */
export const LIVE_STATUSES = Object.freeze(['running', 'idle', 'stale', 'dead']);

/**
 * Живой статус -> значение колонки agents.status по O.1 (CHECK: running|idle|retired).
 * 'dead' - сессия мертва, строка уходит в retired (§13.6); 'stale' - агент жив, но без действий:
 * остаётся running, а точную выборку зависших даёт stale(olderThanMin) по last_action_at.
 * Расширение CHECK под 'stale'/'dead' - правка схемы O.1 (schema.sql), не этого слоя.
 */
const STORED_STATUS = Object.freeze({ running: 'running', idle: 'idle', stale: 'running', dead: 'retired' });

const toAgent = (row) => (row
  ? {
    name: row.name,
    baseName: row.base_name,
    model: row.model,
    status: row.status,
    lastSeenAt: row.last_seen_at,
    lastActionAt: row.last_action_at,
    lastActionLabel: row.last_action_label,
    createdAt: row.created_at,
    retiredAt: row.retired_at,
  }
  : null);

/** Имя агента - непустая строка: пустое имя молча пишет строку-невидимку. */
function requireName(name) {
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('agents.name: непустая строка обязательна');
  return name;
}

/** Время в хранилище - ISO-8601 строкой: null/undefined допустимы, мусор отклоняется до SQL. */
function isoTime(value, field) {
  if (value === null || value === undefined) return null;
  const text = String(value);
  const ms = Date.parse(text);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) || !Number.isFinite(ms)) {
    throw new TypeError('agents.' + field + ': ISO-время или null');
  }
  return new Date(ms).toISOString();
}

/** Живой статус обязателен и должен быть из LIVE_STATUSES; возвращает значение для колонки. */
function storedStatus(status) {
  if (!LIVE_STATUSES.includes(status)) throw new TypeError('agents.status: одно из ' + LIVE_STATUSES.join('|'));
  return STORED_STATUS[status];
}

export function createAgentsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM agents WHERE name = ?');
  const listStmt = db.prepare('SELECT * FROM agents ORDER BY created_at, name');
  const listActiveStmt = db.prepare('SELECT * FROM agents WHERE retired_at IS NULL ORDER BY created_at, name');
  const byStatusStmt = db.prepare('SELECT * FROM agents WHERE status = ? ORDER BY created_at, name');
  // Последняя активность: действие важнее контакта, у строк без обоих - время регистрации.
  const staleStmt = db.prepare(
    'SELECT * FROM agents WHERE retired_at IS NULL AND COALESCE(last_action_at, last_seen_at, created_at) < ? '
    + 'ORDER BY created_at, name',
  );
  const upsertStmt = db.prepare(
    'INSERT INTO agents (name, base_name, model, created_at) VALUES (?, ?, ?, ?) '
    + 'ON CONFLICT(name) DO UPDATE SET base_name = excluded.base_name, model = excluded.model',
  );
  const liveStmt = db.prepare(
    'UPDATE agents SET status = ?, last_seen_at = COALESCE(?, last_seen_at), last_action_at = COALESCE(?, last_action_at), '
    + 'last_action_label = COALESCE(?, last_action_label), retired_at = COALESCE(?, retired_at) WHERE name = ?',
  );
  const retireStmt = db.prepare("UPDATE agents SET retired_at = ?, status = 'retired' WHERE name = ? AND retired_at IS NULL");
  const reviveStmt = db.prepare("UPDATE agents SET retired_at = NULL, status = 'idle' WHERE name = ?");

  return {
    /** Повторная регистрация того же имени обновляет модель/роль и не воскрешает ушедшего агента. */
    register({ name, baseName = null, model = null, createdAt = nowIso() }) {
      requireName(name);
      upsertStmt.run(name, baseName, model, createdAt);
      return toAgent(getStmt.get(name));
    },
    get: (name) => toAgent(getStmt.get(name)),
    list: () => listStmt.all().map(toAgent),
    listActive: () => listActiveStmt.all().map(toAgent),
    /**
     * Живой статус агента (§7.2, §13.6): status, last_seen_at, last_action_at, last_action_label.
     * Принимается один объект {name, status, ...} - так порт зовёт сервис live-status. Событие
     * agent_status не пишется (статус - факт реестра); agent_fail при dead пишет вызывающий сервис.
     * Неизвестное имя не создаёт строку: null, как у get/retire.
     */
    recordLive({ name, status, lastSeenAt = null, lastActionAt = null, lastActionLabel = null } = {}) {
      requireName(name);
      const stored = storedStatus(status);
      const current = getStmt.get(name);
      if (!current) return null;
      // Ушедшего агента живой статус не перекрашивает и не воскрешает: retired терминален, подъём - revive().
      if (current.retired_at && stored !== 'retired') return toAgent(current);
      const retiredAt = stored === 'retired' ? nowIso() : null;
      const label = lastActionLabel === null || lastActionLabel === undefined ? null : String(lastActionLabel);
      liveStmt.run(stored, isoTime(lastSeenAt, 'lastSeenAt'), isoTime(lastActionAt, 'lastActionAt'), label, retiredAt, name);
      return toAgent(getStmt.get(name));
    },
    /** Выборка по живому статусу: 'stale' - все живые running (давность уточняет stale). */
    byStatus: (status) => byStatusStmt.all(storedStatus(status)).map(toAgent),
    /** Живые агенты без активности дольше olderThanMin минут - кандидаты на пинг (§13.6). */
    stale(olderThanMin, { now = nowIso() } = {}) {
      if (!Number.isFinite(olderThanMin) || olderThanMin <= 0) throw new TypeError('agents.stale: минуты > 0');
      const cutoff = new Date(Date.parse(isoTime(now, 'now')) - olderThanMin * 60000).toISOString();
      return staleStmt.all(cutoff).map(toAgent);
    },
    retire(name, retiredAt = nowIso()) {
      retireStmt.run(retiredAt, name);
      return toAgent(getStmt.get(name));
    },
    revive(name) {
      reviveStmt.run(name);
      return toAgent(getStmt.get(name));
    },
  };
}
