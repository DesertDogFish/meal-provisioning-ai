// SQLite-хранилище оркестратора (k4636): одна точка открытия БД, миграций и транзакций.
// Репозитории слоя получают соединение отсюда, а наружу соединение отдаёт только index.mjs:
// прямой SQL за пределами scripts/lib/store/ не нужен.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { mainCheckoutRoot } from '../session-files.mjs';

export const SCHEMA_VERSION = 2;
export const DEFAULT_DB_RELATIVE_PATH = path.join('.dsh', 'orchestrator.db');
export const DEFAULT_BUSY_TIMEOUT_MS = 5000;

/**
 * Колонки, которые миграция обязана иметь в таблицах: новые БД получают их из schema.sql,
 * старые - ALTER TABLE. CREATE TABLE IF NOT EXISTS существующую таблицу не меняет.
 */
const REQUIRED_COLUMNS = Object.freeze({
  measurements: Object.freeze({
    model: 'TEXT',
    complexity: 'TEXT',
    tokens_in: 'INTEGER',
    tokens_out: 'INTEGER',
    tool_calls: 'INTEGER',
    retries: 'INTEGER',
    rounds: 'INTEGER',
  }),
});

const SCHEMA_URL = new URL('./schema.sql', import.meta.url);

/** Единый формат времени в хранилище: ISO-8601 UTC. */
export const nowIso = () => new Date().toISOString();

export function schemaSql() {
  return fs.readFileSync(SCHEMA_URL, 'utf8');
}

/**
 * Путь к БД: явный файл важнее корня. По умолчанию - .dsh/orchestrator.db главного checkout,
 * чтобы из worktree не появлялась вторая база (тот же приём, что у доски).
 */
export function resolveDbPath({ root, file = '' } = {}) {
  if (file) return path.resolve(file);
  return path.resolve(root ?? mainCheckoutRoot(process.cwd()), DEFAULT_DB_RELATIVE_PATH);
}

/** Имена колонок таблицы: по ним решается, нужен ли ALTER TABLE. */
function columnNames(db, table) {
  return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
}

/** Идемпотентно: колонка добавляется, только если её нет; существующие строки не переписываются. */
function ensureColumns(db, table, columns) {
  const existing = columnNames(db, table);
  for (const [name, type] of Object.entries(columns)) {
    if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
}

/**
 * Применить schema.sql, если версия схемы в файле отстаёт, и добрать колонки старым таблицам.
 * Повторный вызов ничего не делает; миграция целиком в транзакции - при сбое БД остаётся прежней.
 */
export function migrate(db) {
  const version = Number(db.prepare('PRAGMA user_version').get().user_version ?? 0);
  if (version >= SCHEMA_VERSION) return { applied: false, version };
  withTransaction(db, () => {
    db.exec(schemaSql());
    for (const [table, columns] of Object.entries(REQUIRED_COLUMNS)) ensureColumns(db, table, columns);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
  return { applied: true, version: SCHEMA_VERSION };
}

/** Открыть (или создать) БД: WAL для параллельных читателей, busy_timeout вместо мгновенного SQLITE_BUSY. */
export function openDatabase({ file = '', root, busyTimeoutMs = DEFAULT_BUSY_TIMEOUT_MS } = {}) {
  const dbFile = resolveDbPath({ root, file });
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const timeout = Number.isFinite(busyTimeoutMs) && busyTimeoutMs > 0 ? Math.trunc(busyTimeoutMs) : DEFAULT_BUSY_TIMEOUT_MS;
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`PRAGMA busy_timeout = ${timeout}`);
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}

/**
 * Одна транзакция на вызов. Вложенность не поддерживается намеренно: репозитории сами её не
 * открывают, а обернуть несколько их вызовов можно снаружи один раз.
 */
export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // COMMIT уже завершил транзакцию - откатывать нечего, исходная ошибка важнее
    }
    throw error;
  }
}
