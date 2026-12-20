// SQLite-хранилище оркестратора (k4636, k4721): одна точка открытия БД, миграций и транзакций.
// Репозитории слоя получают соединение отсюда, а наружу соединение отдаёт только index.mjs:
// прямой SQL за пределами scripts/lib/store/ не нужен.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { currentProjectRoot } from '../project-root.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';

/** Версия схемы, которую понимает этот код. БД с большей версией не открывается (downgrade запрещён). */
export const SCHEMA_VERSION = 20;


export const DEFAULT_DB_RELATIVE_PATH = path.join('.dsh', 'orchestrator.db');
export const DEFAULT_BUSY_TIMEOUT_MS = 5000;
/** Сколько backup-копий БД держим перед миграциями (§6.6). */
export const BACKUP_KEEP = 7;
export const BACKUP_DIR_NAME = 'backups';

/** Канонические семантические id колонок доски (§6.2). */
export const SEMANTIC_COLUMN_IDS = Object.freeze([
  'triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done', 'archive',
]);
/** Легаси id доски -> семантический (§6.2): c5/c6 в живой доске нет, они создаются сидом. */
export const LEGACY_COLUMN_IDS = Object.freeze({
  c3467: 'triage', c1: 'todo', c2: 'in_progress', c3: 'review', c4: 'done',
});

/** БД новее кода: работать вслепую нельзя - это откат схемы, который теряет данные. */
export class SchemaDowngradeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SchemaDowngradeError';
  }
}

/**
 * Колонки, которые миграция обязана иметь в таблицах: новые БД получают их из schema.sql,
 * старые - ALTER TABLE. CREATE TABLE IF NOT EXISTS существующую таблицу не меняет.
 * NOT NULL-колонки идут с DEFAULT: у старых строк значения уже есть, а старый код,
 * который вставляет NULL явно, не должен падать на новой схеме.
 */
const REQUIRED_COLUMNS = Object.freeze({
  cards: Object.freeze({
    status: "TEXT NOT NULL DEFAULT 'waiting'",
    status_reason: 'TEXT',
    blocked_reason: 'TEXT',
    complexity: 'INTEGER',
    estimate_min: 'INTEGER',
    due_at: 'TEXT',
    release_id: 'TEXT',
    parent_id: 'TEXT',
    prev_id: 'TEXT',
    order_no: 'INTEGER',
    needs_images: 'INTEGER NOT NULL DEFAULT 0',
    tags_json: "TEXT NOT NULL DEFAULT '[]'",
    current_agent: 'TEXT',
    current_model: 'TEXT',
    pr_url: 'TEXT',
    commit_ref: 'TEXT',
    legacy_source: 'TEXT',
  }),
  card_comments: Object.freeze({ requires_ack: 'INTEGER NOT NULL DEFAULT 0' }),
  events: Object.freeze({
    model: 'TEXT',
    actor: 'TEXT',
    exp_id: 'TEXT',
    arm: 'INTEGER',
    rules_version: "TEXT NOT NULL DEFAULT ''",
  }),
  agents: Object.freeze({
    status: "TEXT NOT NULL DEFAULT 'idle'",
    slot: 'TEXT',
    last_seen_at: 'TEXT',
    last_action_at: 'TEXT',
    last_action_label: 'TEXT',
  }),
  measurements: Object.freeze({
    model: 'TEXT',
    complexity: 'INTEGER',
    stages_source: "TEXT NOT NULL DEFAULT 'agent'",
    segments_json: "TEXT NOT NULL DEFAULT '[]'",
    collapsed_into: 'INTEGER',
    tokens_in: 'INTEGER',
    tokens_out: 'INTEGER',
    tool_calls: 'INTEGER',
    retries: 'INTEGER',
    rounds: 'INTEGER',
  }),
  iterations: Object.freeze({
    source: "TEXT NOT NULL DEFAULT 'manual'",
  }),
  inject_rules: Object.freeze({
    reason: "TEXT NOT NULL DEFAULT ''",
    core: 'INTEGER NOT NULL DEFAULT 0',
    included_at: 'TEXT',
    effect_at: 'TEXT',
  }),
});

/**
 * Колонки, которые схема v5 объявляет NOT NULL (O.1), а старые БД могли создать nullable.
 * Это контракт данных, а не «добавить при отсутствии»: при NULL миграция отказывает с числами,
 * ничего не подставляя и не удаляя (k5085).
 */
const NOT_NULL_COLUMNS = Object.freeze({
  measurements: Object.freeze(['stages_json']),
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
  // k5922: ':memory:' - SQLite в памяти для чистых store/service-тестов (без файла в temp).
  if (file === ':memory:') return ':memory:';
  if (file) return path.resolve(file);
  return path.resolve(root ?? mainCheckoutRoot(process.cwd()), DEFAULT_DB_RELATIVE_PATH);
}

/**
 * Путь БД рантайма (k5877): явный файл важнее, иначе - store ГЛАВНОГО checkout
 * от текущего корня проекта. Так инструмент, CLI и worktree читают одну базу,
 * а не по копии на дерево.
 */
export function runtimeDbPath({ root = currentProjectRoot(), file = '' } = {}) {
  if (file) return path.resolve(file);
  return resolveDbPath({ root: mainCheckoutRoot(root) });
}

/** Версия схемы файла: единственный маркер, по которому решается, нужна ли миграция. */
export function schemaVersion(db) {
  return Number(db.prepare('PRAGMA user_version').get().user_version ?? 0);
}

/** Путь открытого файла БД или '' для in-memory: от него зависит backup и .dsh/.secret. */
export function databaseFile(db) {
  const row = db.prepare('PRAGMA database_list').get();
  return typeof row?.file === 'string' ? row.file : '';
}

export function tableExists(db, table) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
}

/**
 * Снимок таблицы settings из существующей БД без миграции и без создания файла (k5877):
 * рантайм читает настройки процесса отсюда, а не из scripts/process-config.json.
 * Путь - как у store (по умолчанию .dsh/orchestrator.db главного checkout). Файла нет,
 * таблицы нет или БД не открылась - null: вызывающий работает на дефолтах, а не падает.
 * Секреты не расшифровываются: значение возвращается как лежит в БД.
 */
export function readSettingsSnapshot({ file = '', root } = {}) {
  const dbFile = resolveDbPath({ file, root });
  if (!fs.existsSync(dbFile)) return null;
  let db;
  try {
    db = new DatabaseSync(dbFile, { readOnly: true });
    db.exec('PRAGMA busy_timeout = ' + DEFAULT_BUSY_TIMEOUT_MS);
    if (!tableExists(db, 'settings')) return null;
    const snapshot = {};
    for (const row of db.prepare('SELECT key, value_json FROM settings').all()) {
      try {
        snapshot[row.key] = JSON.parse(row.value_json);
      } catch {
        // битое значение не роняет снимок: остальные настройки рабочие
      }
    }
    return snapshot;
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // соединение уже закрыто - нечего делать
    }
  }
}

/** Имена колонок таблицы: по ним решается, нужен ли ALTER TABLE. */
function columnNames(db, table) {
  return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
}

/** Объявленный тип колонки ('' у выражений и отсутствующей колонки). */
function columnType(db, table, column) {
  const info = db.prepare(`PRAGMA table_info(${table})`).all().find((row) => row.name === column);
  return info ? String(info.type ?? '') : '';
}

/** NOT NULL-флаг колонки: по нему решается, нужна ли пересборка таблицы под схему v5. */
function columnNotNull(db, table, column) {
  const info = db.prepare(`PRAGMA table_info(${table})`).all().find((row) => row.name === column);
  return Boolean(info && Number(info.notnull) === 1);
}

/** Идемпотентно: колонка добавляется, только если её нет; существующие строки не переписываются. */
function ensureColumns(db, table, columns) {
  if (!tableExists(db, table)) return;
  const existing = columnNames(db, table);
  for (const [name, type] of Object.entries(columns)) {
    if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
}

/** Добрать колонки текущей схемы старым таблицам: schema.sql их в существующую таблицу не добавит. */
function applyMissingColumns(db) {
  for (const [table, columns] of Object.entries(REQUIRED_COLUMNS)) ensureColumns(db, table, columns);
}

/**
 * Перед ужесточением схемы: NOT NULL ставится только на чистые данные. NULL-строки не
 * вычищаются и не заполняются догадками - migrate() откатывает транзакцию целиком,
 * backup остаётся, а ошибка называет колонку и число строк (k5085).
 */
function assertNotNullData(db, backup = null) {
  const problems = [];
  for (const [table, columns] of Object.entries(NOT_NULL_COLUMNS)) {
    if (!tableExists(db, table)) continue;
    for (const column of columns) {
      if (columnNotNull(db, table, column)) continue;
      const n = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} IS NULL`).get().n);
      if (n > 0) problems.push(`${table}.${column}: ${n}`);
    }
  }
  if (!problems.length) return;
  throw new Error(
    'миграция v5 не применена: NULL в NOT NULL-колонках (' + problems.join(', ') + '). '
    + "Исправь данные (NULL этапов = '[]') и открой БД заново; строки не потеряны"
    + (backup ? ', backup: ' + backup : '') + '.',
  );
}

/** Каталог backup-копий рядом с БД: .dsh/backups/. */
export function backupsDir(file) {
  return path.join(path.dirname(file), BACKUP_DIR_NAME);
}

/** Оставить BACKUP_KEEP самых свежих копий: имена - ISO-время, поэтому сортируются хронологически. */
export function pruneBackups(dir, keep = BACKUP_KEEP) {
  const names = fs.readdirSync(dir).filter((name) => name.endsWith('.db')).sort().reverse();
  const limit = Number.isInteger(keep) && keep >= 1 ? keep : BACKUP_KEEP;
  const removed = names.slice(limit);
  for (const name of removed) fs.rmSync(path.join(dir, name), { force: true });
  return { kept: names.length - removed.length, removed: removed.length };
}

/**
 * Копия БД перед миграцией: VACUUM INTO даёт консистентный снимок и учитывает WAL,
 * в отличие от копирования файла на живой БД. Окно копий - BACKUP_KEEP.
 */
export function backupDatabase(db, file, { keep = BACKUP_KEEP } = {}) {
  const dir = backupsDir(file);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `${nowIso().replace(/[:.]/g, '-')}.db`);
  db.prepare('VACUUM INTO ?').run(target);
  pruneBackups(dir, keep);
  return target;
}

/**
 * Сложность из старой записи: целые 1..5 и C1..C5 сохраняются, остальное - null.
 * TEXT->INTEGER иначе не выполнить: SQLite не пересчитывает значения при ALTER TABLE.
 */
export function parseComplexity(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
  const match = /^C?\s*([1-5])$/i.exec(String(value).trim());
  return match ? Number(match[1]) : null;
}

/** v2 card_comments.id был INTEGER AUTOINCREMENT, v3 - TEXT: таблица пересобирается без потерь. */
function rebuildCardComments(db) {
  if (!tableExists(db, 'card_comments')) return false;
  if (String(columnType(db, 'card_comments', 'id')).toUpperCase() !== 'INTEGER') return false;
  const count = () => Number(db.prepare('SELECT COUNT(*) AS n FROM card_comments').get().n);
  const before = count();
  db.exec('DROP INDEX IF EXISTS idx_card_comments_card');
  db.exec('ALTER TABLE card_comments RENAME TO card_comments_v2');
  db.exec(`CREATE TABLE card_comments (
    id TEXT PRIMARY KEY,
    card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('human', 'agent')),
    text TEXT NOT NULL,
    requires_ack INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`);
  db.exec(`INSERT INTO card_comments (id, card_id, author, source, text, requires_ack, created_at)
    SELECT CAST(id AS TEXT), card_id, author, source, text, requires_ack, created_at FROM card_comments_v2`);
  if (count() !== before) throw new Error(`миграция card_comments потеряла строки: ${before} -> ${count()}`);
  db.exec('DROP TABLE card_comments_v2');
  db.exec('CREATE INDEX IF NOT EXISTS idx_card_comments_card ON card_comments(card_id, created_at)');
  return true;
}

/**
 * measurements: v2 complexity TEXT -> INTEGER (v3) и stages_json NULL -> NOT NULL (v5).
 * Обе правки - смена формы таблицы, SQLite делает её пересборкой: new table + copy + swap.
 */
function rebuildMeasurements(db, backup = null) {
  if (!tableExists(db, 'measurements')) return false;
  const needsComplexity = String(columnType(db, 'measurements', 'complexity')).toUpperCase() !== 'INTEGER';
  const needsNotNull = !columnNotNull(db, 'measurements', 'stages_json');
  if (!needsComplexity && !needsNotNull) return false;
  // NULL в колонке, которой схема требует NOT NULL, - отказ с числами до пересборки.
  assertNotNullData(db, backup);
  const count = () => Number(db.prepare('SELECT COUNT(*) AS n FROM measurements').get().n);
  const before = count();
  db.exec('DROP INDEX IF EXISTS idx_measurements_card');
  db.exec('DROP INDEX IF EXISTS idx_measurements_agent');
  db.exec('DROP INDEX IF EXISTS idx_measurements_open');
  db.exec('ALTER TABLE measurements RENAME TO measurements_v2');
  db.exec(schemaSql());
  db.exec(`INSERT INTO measurements (id, card_id, agent, model, start_ts, finish_ts, estimate_min, complexity,
      stages_json, segments_json, collapsed_into, stages_source, tokens_in, tokens_out, tool_calls, retries, rounds)
    SELECT id, card_id, agent, model, start_ts, finish_ts, estimate_min, CAST(complexity AS INTEGER),
      stages_json, COALESCE(segments_json, '[]'), collapsed_into, COALESCE(stages_source, 'agent'),
      tokens_in, tokens_out, tool_calls, retries, rounds
    FROM measurements_v2`);
  if (count() !== before) throw new Error('миграция measurements потеряла строки: ' + before + ' -> ' + count());
  db.exec('DROP TABLE measurements_v2');
  return true;
}

/**
 * k5930: у старых замеров сегментов нет - работа восстанавливается из start_ts/finish_ts
 * (один отрезок, у открытого конец null). Уже записанные сегменты не трогаются.
 */
function backfillMeasurementSegments(db) {
  if (!tableExists(db, 'measurements')) return 0;
  const rows = db.prepare('SELECT id, start_ts, finish_ts, segments_json FROM measurements').all();
  const update = db.prepare('UPDATE measurements SET segments_json = ? WHERE id = ?');
  let filled = 0;
  for (const row of rows) {
    if (row.segments_json && row.segments_json !== '[]') continue;
    const start = Date.parse(String(row.start_ts ?? ''));
    if (!Number.isFinite(start)) continue;
    const finish = row.finish_ts === null ? null : Date.parse(String(row.finish_ts));
    const segments = [{ startTs: new Date(start).toISOString(), endTs: finish === null || !Number.isFinite(finish) ? null : new Date(Math.max(start, finish)).toISOString() }];
    update.run(JSON.stringify(segments), row.id);
    filled += 1;
  }
  return filled;
}

/**
 * v3 agents.status CHECK (running|idle|retired) не вмещает stale/dead из live-status (§13.6):
 * таблица пересобирается по schema.sql v4 с переносом строк (k4831). Старые значения входят
 * в новый набор, поэтому перенос прямой; потеря строк проверяется счётчиком.
 */
function rebuildAgents(db) {
  if (!tableExists(db, 'agents')) return false;
  const sql = String(db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'agents'").get()?.sql ?? '');
  if (sql.includes("'stale'") && sql.includes("'dead'")) return false;
  const count = () => Number(db.prepare('SELECT COUNT(*) AS n FROM agents').get().n);
  const before = count();
  db.exec('ALTER TABLE agents RENAME TO agents_v3');
  db.exec(schemaSql());
  db.exec(`INSERT INTO agents (name, base_name, model, status, slot, last_seen_at, last_action_at, last_action_label, created_at, retired_at)
    SELECT name, base_name, model, status, slot, last_seen_at, last_action_at, last_action_label, created_at, retired_at
    FROM agents_v3`);
  if (count() !== before) throw new Error('миграция agents потеряла строки: ' + before + ' -> ' + count());
  db.exec('DROP TABLE agents_v3');
  return true;
}

/**
 * k5891: ручные строки итераций k5880..k5889 (без замера) содержали выдуманные
 * числа t_code/t_review/rounds/gates — заменяем их честным «нет данных» и
 * помечаем source='unreliable' (в store и рендере журнала).
 */
const UNRELIABLE_MANUAL_CARDS = Object.freeze([
  'k5880', 'k5881', 'k5883', 'k5884', 'k5885', 'k5888', 'k5889', 'k5890',
]);
const UNRELIABLE_NOTE = '[недостоверно: ручной ввод, замер не вёлся до k5891]';
const UNRELIABLE_VALUE = 'нет данных: ручной ввод, замер не вёлся (k5891)';

function sanitizeUnreliableIterations(db) {
  if (!tableExists(db, 'iterations')) return 0;
  const placeholders = UNRELIABLE_MANUAL_CARDS.map(() => '?').join(', ');
  const rows = db.prepare(
    'SELECT id, note, source FROM iterations WHERE card IN (' + placeholders + ')',
  ).all(...UNRELIABLE_MANUAL_CARDS);
  if (!rows.length) return 0;
  const update = db.prepare(
    'UPDATE iterations SET t_code = ?, t_review = ?, rounds = ?, gates = ?, source = ?, note = ? WHERE id = ?',
  );
  let changed = 0;
  for (const row of rows) {
    const note = String(row.note ?? '').includes(UNRELIABLE_NOTE)
      ? row.note
      : String(row.note ?? '').trim() + (String(row.note ?? '').trim() ? ' ' : '') + UNRELIABLE_NOTE;
    if (row.source === 'unreliable' && row.note === note) continue;
    update.run(
      UNRELIABLE_VALUE, UNRELIABLE_VALUE, UNRELIABLE_VALUE, UNRELIABLE_VALUE,
      'unreliable', note, row.id,
    );
    changed += 1;
  }
  return changed;
}

/** Легаси-колонки доски -> семантические: карточки переносятся, старые записи колонок убираются. */
function migrateColumnIds(db) {
  let mapped = 0;
  for (const [legacy, semantic] of Object.entries(LEGACY_COLUMN_IDS)) {
    const legacyColumn = tableExists(db, 'columns') && db.prepare('SELECT 1 FROM columns WHERE id = ?').get(legacy);
    const legacyCards = tableExists(db, 'cards') && db.prepare('SELECT 1 FROM cards WHERE column_id = ? LIMIT 1').get(legacy);
    if (!legacyColumn && !legacyCards) continue;
    if (tableExists(db, 'cards')) db.prepare('UPDATE cards SET column_id = ? WHERE column_id = ?').run(semantic, legacy);
    if (legacyColumn) {
      const target = db.prepare('SELECT 1 FROM columns WHERE id = ?').get(semantic);
      if (target) db.prepare('DELETE FROM columns WHERE id = ?').run(legacy);
      else db.prepare('UPDATE columns SET id = ? WHERE id = ?').run(semantic, legacy);
    }
    mapped += 1;
  }
  const canonical = new Set(SEMANTIC_COLUMN_IDS);
  const unmapped = tableExists(db, 'columns')
    ? db.prepare('SELECT id FROM columns ORDER BY position, id').all().map((row) => row.id).filter((id) => !canonical.has(id))
    : [];
  return { legacyColumnsMapped: mapped, unmappedColumns: unmapped };
}

/** complexity TEXT -> INTEGER с событием migration: сколько сконвертировано и сколько обнулено. */
function migrateComplexity(db) {
  if (!tableExists(db, 'measurements')) return { complexityConverted: 0, complexityNulled: 0 };
  const rows = db.prepare('SELECT id, complexity FROM measurements').all();
  const update = db.prepare('UPDATE measurements SET complexity = ? WHERE id = ?');
  let converted = 0;
  let nulled = 0;
  for (const row of rows) {
    const next = parseComplexity(row.complexity);
    const unchanged = next === row.complexity
      || (next !== null && row.complexity !== null && String(next) === String(row.complexity));
    if (unchanged) continue;
    update.run(next, row.id);
    if (next === null) nulled += 1;
    else converted += 1;
  }
  if (converted || nulled) {
    // Отчёт миграции - лог, не событие: kind 'migration' не из реестра O.2.
    console.log('миграция measurements.complexity: конвертировано ' + converted + ', обнулено ' + nulled);
  }
  return { complexityConverted: converted, complexityNulled: nulled };
}

/**
 * Применить schema.sql, если версия схемы в файле отстаёт: одной транзакцией, с backup до неё.
 * Повторный вызов ничего не делает; при сбое БД остаётся прежней (транзакция откатывается).
 * БД новее кода - SchemaDowngradeError, а не молчаливая работа (исправление поведения v2).
 */
export function migrate(db) {
  const version = schemaVersion(db);
  if (version > SCHEMA_VERSION) {
    throw new SchemaDowngradeError(
      `БД новее кода: схема v${version}, код поддерживает v${SCHEMA_VERSION}. Обнови плагин или откати backup.`,
    );
  }
  if (version === SCHEMA_VERSION) return { applied: false, version };

  const file = databaseFile(db);
  const backup = version > 0 && file ? backupDatabase(db, file) : null;
  const foreignKeys = Number(db.prepare('PRAGMA foreign_keys').get().foreign_keys) === 1;
  // Перекладывание колонок и пересборка card_comments идут без FK-проверок: старые ключи
  // не знают новых семантических id, а целостность строк проверяется по счётчикам.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    const summary = withTransaction(db, () => {
      applyMissingColumns(db);
      db.exec(schemaSql());
      const commentsRebuilt = rebuildCardComments(db);
      const columns = migrateColumnIds(db);
      const complexity = migrateComplexity(db);
      const measurementsRebuilt = rebuildMeasurements(db, backup);
      const segmentsFilled = backfillMeasurementSegments(db);
      const agentsRebuilt = rebuildAgents(db);
      const unreliableMarked = sanitizeUnreliableIterations(db);
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      return { commentsRebuilt, measurementsRebuilt, segmentsFilled, agentsRebuilt, unreliableMarked, ...columns, ...complexity };
    });
    return { applied: true, version: SCHEMA_VERSION, backup, ...summary };
  } finally {
    db.exec(`PRAGMA foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
  }
}

/** Открыть (или создать) БД: WAL для параллельных читателей, busy_timeout вместо мгновенного SQLITE_BUSY. */
export function openDatabase({ file = '', root, busyTimeoutMs = DEFAULT_BUSY_TIMEOUT_MS } = {}) {
  const dbFile = resolveDbPath({ root, file });
  if (dbFile !== ':memory:') fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const timeout = Number.isFinite(busyTimeoutMs) && busyTimeoutMs > 0 ? Math.trunc(busyTimeoutMs) : DEFAULT_BUSY_TIMEOUT_MS;
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`PRAGMA busy_timeout = ${timeout}`);
  db.exec('PRAGMA foreign_keys = ON');
  try {
    migrate(db);
  } catch (error) {
    // Открытое соединение не течёт: БД новее кода - ошибка открытия, а не полуоткрытый store.
    db.close();
    throw error;
  }
  return db;
}

/** Глубина транзакции на соединение: внешняя - BEGIN, вложенные - SAVEPOINT (§7.3). */
const transactionDepth = new WeakMap();

/**
 * Одна транзакция на вызов; вложенность - через SAVEPOINT (§7.3): репозиторий внутри
 * чужой транзакции не открывает вторую BEGIN, а ставит точку сохранения. Внешняя
 * транзакция коммитится один раз, при ошибке внутренней откатывается только её часть.
 */
export function withTransaction(db, fn) {
  const depth = transactionDepth.get(db) ?? 0;
  if (depth > 0) {
    const savepoint = 'sp_' + depth;
    db.exec('SAVEPOINT ' + savepoint);
    transactionDepth.set(db, depth + 1);
    try {
      const result = fn();
      db.exec('RELEASE ' + savepoint);
      transactionDepth.set(db, depth);
      return result;
    } catch (error) {
      db.exec('ROLLBACK TO ' + savepoint);
      db.exec('RELEASE ' + savepoint);
      transactionDepth.set(db, depth);
      throw error;
    }
  }
  db.exec('BEGIN IMMEDIATE');
  transactionDepth.set(db, 1);
  try {
    const result = fn();
    db.exec('COMMIT');
    transactionDepth.set(db, 0);
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // COMMIT уже завершил транзакцию - откатывать нечего, исходная ошибка важнее
    }
    transactionDepth.set(db, 0);
    throw error;
  }
}

/** Стабильная JSON-сериализация: порядок ключей объекта не меняет ключ идемпотентности. */
export function stableStringify(value) {
  if (Array.isArray(value)) return '[' + value.map((item) => stableStringify(item)).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort()
      .map((key) => JSON.stringify(key) + ':' + stableStringify(value[key]))
      .join(',') + '}';
  }
  return JSON.stringify(value) ?? 'null';
}

/** Ключ идемпотентности: хэш инструмента, аргументов, актора и ключа вызова (§6.4). */
export function receiptKey({ tool, args = null, actor = '', idemKey = '' } = {}) {
  if (typeof tool !== 'string' || !tool.trim()) throw new TypeError('receipts.tool: непустая строка обязательна');
  const material = stableStringify({ tool, args: args ?? null, actor: actor ?? '', idemKey: idemKey ?? '' });
  return crypto.createHash('sha256').update(material).digest('hex');
}

/**
 * Receipts мутаций (P18): результат пишется в той же транзакции, что и мутация, повтор
 * с тем же ключом возвращает сохранённый результат без второго выполнения.
 * execute не должен открывать собственную транзакцию - она уже открыта здесь.
 */
export function createReceiptsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM command_receipts WHERE receipt_key = ?');
  const insertStmt = db.prepare('INSERT INTO command_receipts (receipt_key, tool, result_json, created_at) VALUES (?, ?, ?, ?)');
  const toReceipt = (row) => (row
    ? { key: row.receipt_key, tool: row.tool, result: JSON.parse(row.result_json), createdAt: row.created_at }
    : null);

  return {
    key: receiptKey,
    get: (key) => toReceipt(getStmt.get(key)),
    once({ tool, args = null, actor = '', idemKey = '', execute } = {}) {
      if (typeof execute !== 'function') throw new TypeError('receipts.execute: функция мутации обязательна');
      const key = receiptKey({ tool, args, actor, idemKey });
      return withTransaction(db, () => {
        const existing = getStmt.get(key);
        if (existing) return { replayed: true, receipt: toReceipt(existing) };
        const result = execute();
        insertStmt.run(key, tool, JSON.stringify(result ?? null), nowIso());
        return { replayed: false, receipt: toReceipt(getStmt.get(key)) };
      });
    },
  };
}