// Реестр агентов оркестратора (k4636): имя экземпляра, базовая роль, модель, срок жизни.
import { nowIso } from './db.mjs';

const toAgent = (row) => (row
  ? {
    name: row.name,
    baseName: row.base_name,
    model: row.model,
    createdAt: row.created_at,
    retiredAt: row.retired_at,
  }
  : null);

export function createAgentsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM agents WHERE name = ?');
  const listStmt = db.prepare('SELECT * FROM agents ORDER BY created_at, name');
  const listActiveStmt = db.prepare('SELECT * FROM agents WHERE retired_at IS NULL ORDER BY created_at, name');
  const upsertStmt = db.prepare(
    'INSERT INTO agents (name, base_name, model, created_at) VALUES (?, ?, ?, ?) '
    + 'ON CONFLICT(name) DO UPDATE SET base_name = excluded.base_name, model = excluded.model',
  );
  const retireStmt = db.prepare('UPDATE agents SET retired_at = ? WHERE name = ? AND retired_at IS NULL');
  const reviveStmt = db.prepare('UPDATE agents SET retired_at = NULL WHERE name = ?');

  return {
    /** Повторная регистрация того же имени обновляет модель/роль и не воскрешает ушедшего агента. */
    register({ name, baseName = null, model = null, createdAt = nowIso() }) {
      if (typeof name !== 'string' || !name.trim()) throw new TypeError('agents.name: непустая строка обязательна');
      upsertStmt.run(name, baseName, model, createdAt);
      return toAgent(getStmt.get(name));
    },
    get: (name) => toAgent(getStmt.get(name)),
    list: () => listStmt.all().map(toAgent),
    listActive: () => listActiveStmt.all().map(toAgent),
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
