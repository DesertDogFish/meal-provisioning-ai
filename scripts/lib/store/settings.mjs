// Настройки оркестратора (k4636): пул, ветка, лимиты, свитчи - JSON-значения по ключу.
import { nowIso } from './db.mjs';

export function createSettingsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM settings WHERE key = ?');
  const allStmt = db.prepare('SELECT * FROM settings ORDER BY key');
  const upsertStmt = db.prepare(
    'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) '
    + 'ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at',
  );
  const removeStmt = db.prepare('DELETE FROM settings WHERE key = ?');

  return {
    /** Значение любого JSON-типа; отсутствующий ключ даёт fallback. */
    get(key, fallback = null) {
      const row = getStmt.get(key);
      return row ? JSON.parse(row.value_json) : fallback;
    },
    has: (key) => Boolean(getStmt.get(key)),
    set(key, value, updatedAt = nowIso()) {
      if (typeof key !== 'string' || !key.trim()) throw new TypeError('settings.key: непустая строка обязательна');
      const json = JSON.stringify(value);
      if (json === undefined) throw new TypeError('settings.value: значение должно быть сериализуемо в JSON');
      upsertStmt.run(key, json, updatedAt);
      return JSON.parse(json);
    },
    all: () => Object.fromEntries(allStmt.all().map((row) => [row.key, JSON.parse(row.value_json)])),
    remove: (key) => removeStmt.run(key).changes > 0,
  };
}
