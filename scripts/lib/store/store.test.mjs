// k4636, k4721, k4831: слой хранилища оркестратора - схема v4, миграции и репозитории на временной БД.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BACKUP_KEEP, DEFAULT_BUSY_TIMEOUT_MS, DEFAULT_DB_RELATIVE_PATH, SCHEMA_VERSION,
  SchemaDowngradeError, createReceiptsRepository, migrate, openDatabase, parseComplexity,
  resolveDbPath, schemaVersion, withTransaction,
} from '../../../dsh-orchestrator/lib/store/db.mjs';
import { openStore } from '../../../dsh-orchestrator/lib/store/index.mjs';
import {
  authorizeDataRequest, dataAuthFromSettings, decryptSecret, encryptSecret, hashDataToken,
  isEncryptedSecret, isLoopbackAddress, settingWarnings,
} from '../../../dsh-orchestrator/lib/store/settings.mjs';

const SCHEMA_TABLES = [
  'agents', 'attachments', 'card_comment_acks', 'card_comments', 'cards', 'columns',
  'command_receipts', 'events', 'experiments', 'hypotheses', 'hypothesis_observations',
  'measurements', 'notifications', 'release_check_runs', 'releases', 'settings', 'soul_versions',
  'ci_status', 'command_receipts', 'events', 'experiments', 'measurements', 'notifications',
  'release_check_runs', 'releases', 'settings', 'soul_versions',
];
const METRIC_COLUMNS = ['tokens_in', 'tokens_out', 'tool_calls', 'retries', 'rounds'];

// Схема v1 (k4636) как её видят старые БД: measurements без счётчиков метрик.
const V1_SCHEMA = `
CREATE TABLE measurements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id      TEXT,
  agent        TEXT,
  model        TEXT,
  start_ts     TEXT NOT NULL,
  finish_ts    TEXT,
  estimate_min INTEGER,
  complexity   TEXT,
  stages_json  TEXT
);
CREATE TABLE events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL,
  kind         TEXT NOT NULL,
  card_id      TEXT,
  agent        TEXT,
  payload_json TEXT
);
`;

// Схема v2 (k4636/k4678) целиком: фикстура миграции v2 -> v3.
const V2_SCHEMA = `
CREATE TABLE columns (
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  position  INTEGER NOT NULL,
  wip_limit INTEGER
);
CREATE TABLE cards (
  id         TEXT PRIMARY KEY,
  column_id  TEXT NOT NULL REFERENCES columns(id),
  title      TEXT NOT NULL,
  type       TEXT,
  priority   TEXT,
  note       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  done_at    TEXT
);
CREATE INDEX idx_cards_column ON cards(column_id);
CREATE TABLE card_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author     TEXT NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('human', 'agent')),
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_card_comments_card ON card_comments(card_id, created_at);
CREATE TABLE events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL,
  kind         TEXT NOT NULL,
  card_id      TEXT,
  agent        TEXT,
  payload_json TEXT
);
CREATE INDEX idx_events_card ON events(card_id, ts);
CREATE INDEX idx_events_kind ON events(kind, ts);
CREATE TABLE agents (
  name       TEXT PRIMARY KEY,
  base_name  TEXT,
  model      TEXT,
  created_at TEXT NOT NULL,
  retired_at TEXT
);
CREATE TABLE measurements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id      TEXT,
  agent        TEXT,
  model        TEXT,
  start_ts     TEXT NOT NULL,
  finish_ts    TEXT,
  estimate_min INTEGER,
  complexity   TEXT,
  stages_json  TEXT,
  tokens_in    INTEGER,
  tokens_out   INTEGER,
  tool_calls   INTEGER,
  retries      INTEGER,
  rounds       INTEGER
);
CREATE INDEX idx_measurements_card ON measurements(card_id, start_ts);
CREATE INDEX idx_measurements_agent ON measurements(agent, finish_ts);
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

/** БД v1: минимальная схема, живые данные и user_version = 1. */
function createV1Database(dbFile) {
  const db = new DatabaseSync(dbFile);
  db.exec(V1_SCHEMA);
  db.prepare(
    'INSERT INTO measurements (card_id, agent, model, start_ts, finish_ts, estimate_min, complexity, stages_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run('k1', 'coder-1', 'subq-savant-1.4', '2026-01-01T00:00:00.000Z', '2026-01-01T00:10:00.000Z', 30, 'C2', JSON.stringify([{ name: 'study', sec: 5 }]));
  db.prepare(
    `INSERT INTO events (ts, kind, card_id, agent, payload_json) VALUES ('2026-01-01T00:00:00.000Z', 'started', 'k1', 'coder-1', '{"round":1}')`,
  ).run();
  db.exec('PRAGMA user_version = 1');
  db.close();
}

/** БД v2 с данными по всем таблицам: на ней проверяется миграция без потерь. */
function createV2Database(dbFile, { nullStages = false } = {}) {
  const db = new DatabaseSync(dbFile);
  db.exec(V2_SCHEMA);
  const column = db.prepare('INSERT INTO columns (id, title, position, wip_limit) VALUES (?, ?, ?, ?)');
  [['c3467', 'Triage', 0, null], ['c1', 'Todo', 1, 10], ['c2', 'In Progress', 2, 3], ['c3', 'Review', 3, 3], ['c4', 'Done', 4, null]]
    .forEach((row) => column.run(...row));
  const card = db.prepare('INSERT INTO cards (id, column_id, title, type, priority, note, created_at, updated_at, done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  card.run('k1', 'c2', 'Работа', 'feat', 'P1', 'заметка', '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z', null);
  card.run('k2', 'c1', 'Ждёт', 'bug', 'P2', null, '2026-01-03T00:00:00.000Z', '2026-01-03T00:00:00.000Z', '2026-01-04T00:00:00.000Z');
  card.run('k3', 'c4', 'Готово', null, null, null, '2026-01-05T00:00:00.000Z', '2026-01-05T00:00:00.000Z', null);
  const comment = db.prepare('INSERT INTO card_comments (card_id, author, source, text, created_at) VALUES (?, ?, ?, ?, ?)');
  comment.run('k1', 'lead', 'agent', 'первый', '2026-01-01T01:00:00.000Z');
  comment.run('k1', 'owner', 'human', 'второй', '2026-01-01T02:00:00.000Z');
  const event = db.prepare('INSERT INTO events (ts, kind, card_id, agent, payload_json) VALUES (?, ?, ?, ?, ?)');
  event.run('2026-01-01T00:00:00.000Z', 'started', 'k1', 'coder-1', '{"round":1}');
  event.run('2026-01-01T00:05:00.000Z', 'stage', 'k1', 'coder-1', null);
  const agent = db.prepare('INSERT INTO agents (name, base_name, model, created_at, retired_at) VALUES (?, ?, ?, ?, ?)');
  agent.run('coder-1h', 'coder-1', 'subq-savant-1.4', '2026-01-01T00:00:00.000Z', null);
  agent.run('coder-0', 'coder-0', 'other', '2025-12-01T00:00:00.000Z', '2025-12-02T00:00:00.000Z');
  const measurement = db.prepare(
    'INSERT INTO measurements (card_id, agent, model, start_ts, finish_ts, estimate_min, complexity, stages_json, tokens_in, tokens_out, tool_calls, retries, rounds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  measurement.run('k1', 'coder-1', 'subq-savant-1.4', '2026-01-01T00:00:00.000Z', '2026-01-01T00:20:00.000Z', 30, 'C3', '[{"name":"study","sec":5}]', 100, 50, 3, 1, 2);
  const stages = nullStages ? null : '[]';
  measurement.run('k2', 'coder-2', 'other', '2026-01-02T00:00:00.000Z', null, null, 'не число', stages, null, null, null, null, null);
  measurement.run(null, 'coder-3', null, '2026-01-03T00:00:00.000Z', null, null, null, stages, null, null, null, null, null);
  const setting = db.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)');
  setting.run('pool', JSON.stringify({ models: [{ model: 'm', count: 2 }] }), '2026-01-01T00:00:00.000Z');
  setting.run('role.soul.coder', JSON.stringify('Ты кодер.'), '2026-01-01T00:00:00.000Z');
  db.exec('PRAGMA user_version = 2');
  db.close();
}

/** Снимок данных v2 до миграции: с ним сверяется всё, что миграция обязана сохранить. */
function readV2Snapshot(dbFile) {
  const db = new DatabaseSync(dbFile);
  const all = (sql) => db.prepare(sql).all().map((row) => ({ ...row }));
  const snapshot = {
    columns: all('SELECT * FROM columns ORDER BY position, id'),
    cards: all('SELECT * FROM cards ORDER BY id'),
    comments: all('SELECT * FROM card_comments ORDER BY id'),
    events: all('SELECT ts, kind, card_id, agent, payload_json FROM events ORDER BY id'),
    agents: all('SELECT * FROM agents ORDER BY name'),
    measurements: all('SELECT * FROM measurements ORDER BY id'),
    settings: all('SELECT * FROM settings ORDER BY key'),
  };
  db.close();
  return snapshot;
}

// Схема v3 (k4796): agents.status CHECK (running|idle|retired) - фикстура миграции v3 -> v4.
const V3_AGENTS_SCHEMA = `
CREATE TABLE agents (
  name              TEXT PRIMARY KEY,
  base_name         TEXT,
  model             TEXT,
  status            TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('running','idle','retired')),
  slot              TEXT,
  last_seen_at      TEXT,
  last_action_at    TEXT,
  last_action_label TEXT,
  created_at        TEXT NOT NULL,
  retired_at        TEXT
);
`;

/** БД v3: agents со старым CHECK, строки всех трёх статусов и user_version = 3. */
function createV3Database(dbFile) {
  const db = new DatabaseSync(dbFile);
  db.exec(V3_AGENTS_SCHEMA);
  const agent = db.prepare(
    'INSERT INTO agents (name, base_name, model, status, slot, last_seen_at, last_action_at, last_action_label, created_at, retired_at)'
    + ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  agent.run('live', 'coder', 'm1', 'running', 's1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:01:00.000Z', 'tool:bash', '2026-01-01T00:00:00.000Z', null);
  agent.run('waiting', 'reviewer', 'm2', 'idle', null, null, null, null, '2026-01-02T00:00:00.000Z', null);
  agent.run('gone', 'coder', 'm1', 'retired', null, '2026-01-03T00:00:00.000Z', null, null, '2026-01-03T00:00:00.000Z', '2026-01-03T00:00:00.000Z');
  db.exec('PRAGMA user_version = 3');
  db.close();
}

let dir;
let file;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
  file = path.join(dir, 'orchestrator.db');
  store = openStore({ file });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
  file = null;
});

describe('db: путь и открытие', () => {
  it('по умолчанию .dsh/orchestrator.db в корне проекта', () => {
    const resolved = resolveDbPath({ root: dir });
    expect(resolved).toBe(path.resolve(dir, DEFAULT_DB_RELATIVE_PATH));
    expect(resolved.replace(/\\/g, '/').endsWith('.dsh/orchestrator.db')).toBe(true);
  });

  it('явный файл важнее корня', () => {
    expect(resolveDbPath({ root: dir, file })).toBe(path.resolve(file));
  });

  it('openDatabase создаёт каталог и включает WAL, busy_timeout и внешние ключи', () => {
    const nested = path.join(dir, 'nested', 'deep', 'db.sqlite');
    const db = openDatabase({ file: nested });
    try {
      expect(fs.existsSync(nested)).toBe(true);
      expect(db.prepare('PRAGMA journal_mode').get().journal_mode).toBe('wal');
      expect(db.prepare('PRAGMA busy_timeout').get().timeout).toBe(DEFAULT_BUSY_TIMEOUT_MS);
      expect(db.prepare('PRAGMA foreign_keys').get().foreign_keys).toBe(1);
    } finally {
      db.close();
    }
  });

  it('close идемпотентен', () => {
    expect(store.file).toBe(path.resolve(file));
    store.close();
    expect(() => store.close()).not.toThrow();
  });
});

describe('db: миграция схемы', () => {
  it('с нуля создаёт все таблицы схемы и не делает backup', () => {
    const db = openDatabase({ file: path.join(dir, 'fresh.db') });
    try {
      const names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
      expect(names).toEqual(expect.arrayContaining(SCHEMA_TABLES));
      expect(schemaVersion(db)).toBe(SCHEMA_VERSION);
      const columns = db.prepare('PRAGMA table_info(measurements)').all();
      expect(columns.map((row) => row.name)).toEqual(expect.arrayContaining(['model', 'complexity', 'stages_source', ...METRIC_COLUMNS]));
      expect(columns.find((row) => row.name === 'stages_json').notnull).toBe(1);
      const cardColumns = db.prepare('PRAGMA table_info(cards)').all().map((row) => row.name);
      expect(cardColumns).toEqual(expect.arrayContaining([
        'status', 'status_reason', 'blocked_reason', 'complexity', 'estimate_min', 'due_at',
        'release_id', 'parent_id', 'prev_id', 'order_no', 'needs_images', 'tags_json',
        'current_agent', 'current_model', 'pr_url', 'commit_ref', 'legacy_source',
      ]));
      const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((row) => row.name);
      expect(indexes).toEqual(expect.arrayContaining([
        'idx_events_card', 'idx_events_kind', 'idx_measurements_card', 'idx_cards_parent', 'idx_cards_release', 'idx_cards_status',
      ]));
      expect(fs.existsSync(path.join(dir, 'backups'))).toBe(false);
    } finally {
      db.close();
    }
  });

  it('идемпотентна: повторный migrate ничего не меняет, данные живы', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k4636', columnId: 'todo', title: 'Схема' });
    store.close();
    const db = openDatabase({ file });
    try {
      expect(migrate(db)).toEqual({ applied: false, version: SCHEMA_VERSION });
      expect(db.prepare('SELECT title FROM cards WHERE id = ?').get('k4636').title).toBe('Схема');
    } finally {
      db.close();
    }
  });

  it('поверх старой схемы v1: колонки добавлены, данные не потеряны', () => {
    const oldFile = path.join(dir, 'old.db');
    createV1Database(oldFile);
    const db = openDatabase({ file: oldFile });
    try {
      expect(schemaVersion(db)).toBe(SCHEMA_VERSION);
      const columns = db.prepare('PRAGMA table_info(measurements)').all().map((row) => row.name);
      expect(columns).toEqual(expect.arrayContaining(METRIC_COLUMNS));
      const row = db.prepare('SELECT * FROM measurements WHERE card_id = ?').get('k1');
      // C-сложность v3 - число: 'C2' -> 2 (иначе INTEGER-поле хранит текст).
      expect(row).toMatchObject({ estimate_min: 30, complexity: 2, stages_json: JSON.stringify([{ name: 'study', sec: 5 }]) });
      for (const column of METRIC_COLUMNS) expect(row[column]).toBeNull();
      const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((item) => item.name);
      expect(indexes).toEqual(expect.arrayContaining(['idx_events_card', 'idx_events_kind', 'idx_measurements_card']));
      expect(db.prepare("SELECT kind FROM events WHERE kind = 'started'").get().kind).toBe('started');
      expect(migrate(db)).toEqual({ applied: false, version: SCHEMA_VERSION });
    } finally {
      db.close();
    }
  });

  it('v2 -> текущая: семантические колонки, новые таблицы, данные без потерь', () => {
    const v2File = path.join(dir, 'v2.db');
    createV2Database(v2File);
    const before = readV2Snapshot(v2File);

    const db = openDatabase({ file: v2File });
    try {
      expect(schemaVersion(db)).toBe(SCHEMA_VERSION);

      // c1..c4 -> семантические id, порядок сохранён
      expect(db.prepare('SELECT id FROM columns ORDER BY position').all().map((row) => row.id))
        .toEqual(['triage', 'todo', 'in_progress', 'review', 'done']);
      expect(db.prepare('SELECT title, position FROM columns ORDER BY position').all())
        .toEqual(before.columns.map((row) => ({ title: row.title, position: row.position })));
      expect(db.prepare('SELECT column_id FROM cards WHERE id = ?').get('k1').column_id).toBe('in_progress');
      expect(db.prepare('SELECT column_id FROM cards WHERE id = ?').get('k2').column_id).toBe('todo');
      expect(db.prepare('SELECT column_id FROM cards WHERE id = ?').get('k3').column_id).toBe('done');

      // старые поля карточек живы, новые - с дефолтами
      expect(db.prepare('SELECT * FROM cards ORDER BY id').all().map((row) => ({
        id: row.id, title: row.title, type: row.type, priority: row.priority, note: row.note,
        created_at: row.created_at, updated_at: row.updated_at, done_at: row.done_at,
      }))).toEqual(before.cards.map((row) => ({
        id: row.id, title: row.title, type: row.type, priority: row.priority, note: row.note,
        created_at: row.created_at, updated_at: row.updated_at, done_at: row.done_at,
      })));
      expect(db.prepare('SELECT * FROM cards WHERE id = ?').get('k1'))
        .toMatchObject({ status: 'waiting', needs_images: 0, tags_json: '[]' });

      // card_comments пересобрана в TEXT id, строки те же
      expect(db.prepare('SELECT id, card_id, author, source, text, created_at FROM card_comments ORDER BY id').all())
        .toEqual(before.comments.map((row) => ({ ...row, id: String(row.id) })));
      expect(db.prepare('PRAGMA table_info(card_comments)').all().find((row) => row.name === 'id').type).toBe('TEXT');
      expect(db.prepare('PRAGMA table_info(measurements)').all().find((row) => row.name === 'stages_json').notnull).toBe(1);

      // журнал: старые события те же, событие 'migration' не пишется (его kind нет в O.2)
      const events = db.prepare('SELECT ts, kind, card_id, agent, payload_json FROM events ORDER BY id').all();
      expect(events).toEqual(before.events);
      expect(db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'migration'").get().n).toBe(0);

      // агенты и метрики замеров: старые значения сохранены
      expect(db.prepare('SELECT name, base_name, model, created_at, retired_at FROM agents ORDER BY name').all()).toEqual(before.agents);
      const measurements = db.prepare('SELECT * FROM measurements ORDER BY id').all();
      expect(measurements.map((row) => ({
        id: row.id, card_id: row.card_id, agent: row.agent, model: row.model, start_ts: row.start_ts,
        finish_ts: row.finish_ts, estimate_min: row.estimate_min, stages_json: row.stages_json,
        tokens_in: row.tokens_in, tokens_out: row.tokens_out, tool_calls: row.tool_calls,
        retries: row.retries, rounds: row.rounds,
      }))).toEqual(before.measurements.map((row) => ({
        id: row.id, card_id: row.card_id, agent: row.agent, model: row.model, start_ts: row.start_ts,
        finish_ts: row.finish_ts, estimate_min: row.estimate_min, stages_json: row.stages_json,
        tokens_in: row.tokens_in, tokens_out: row.tokens_out, tool_calls: row.tool_calls,
        retries: row.retries, rounds: row.rounds,
      })));
      expect(measurements.map((row) => row.complexity)).toEqual([3, null, null]);

      // настройки не тронуты
      expect(db.prepare('SELECT * FROM settings ORDER BY key').all()).toEqual(before.settings);

      // backup: снимок v2 рядом с БД, открывается и содержит данные
      const backups = fs.readdirSync(path.join(dir, 'backups')).filter((name) => name.endsWith('.db'));
      expect(backups).toHaveLength(1);
      const backup = new DatabaseSync(path.join(dir, 'backups', backups[0]));
      try {
        expect(backup.prepare('PRAGMA user_version').get().user_version).toBe(2);
        expect(backup.prepare('SELECT COUNT(*) AS n FROM cards').get().n).toBe(before.cards.length);
        expect(backup.prepare("SELECT id FROM columns WHERE id = 'c1'").get().id).toBe('c1');
      } finally {
        backup.close();
      }
    } finally {
      db.close();
    }
  });

  it('v3 -> v4: agents пересобрана под пять статусов, строки перенесены', () => {
    const v3File = path.join(dir, 'v3.db');
    createV3Database(v3File);
    const raw = new DatabaseSync(v3File);
    const before = raw.prepare('SELECT * FROM agents ORDER BY name').all().map((row) => ({ ...row }));
    raw.close();

    const db = openDatabase({ file: v3File });
    try {
      expect(schemaVersion(db)).toBe(SCHEMA_VERSION);
      expect(db.prepare('SELECT * FROM agents ORDER BY name').all().map((row) => ({ ...row }))).toEqual(before);

      // новый CHECK принимает stale/dead: на старом эти значения падали
      db.prepare("UPDATE agents SET status = 'stale' WHERE name = 'live'").run();
      db.prepare("UPDATE agents SET status = 'dead' WHERE name = 'waiting'").run();
      expect(db.prepare('SELECT name, status FROM agents ORDER BY name').all().map((row) => [row.name, row.status]))
        .toEqual([['gone', 'retired'], ['live', 'stale'], ['waiting', 'dead']]);
      expect(() => db.prepare("UPDATE agents SET status = 'busy' WHERE name = 'live'").run()).toThrow(/CHECK/);

      expect(migrate(db)).toEqual({ applied: false, version: SCHEMA_VERSION });
    } finally {
      db.close();
    }
  });

  it('легаси c1 при уже существующей todo: карточки переносятся, дубль колонки убирается', () => {
    const v2File = path.join(dir, 'v2-dup.db');
    createV2Database(v2File);
    const raw = new DatabaseSync(v2File);
    raw.prepare("INSERT INTO columns (id, title, position) VALUES ('todo', 'Todo (v3)', 99)").run();
    raw.close();
    const db = openDatabase({ file: v2File });
    try {
      expect(db.prepare("SELECT COUNT(*) AS n FROM columns WHERE id = 'todo'").get().n).toBe(1);
      expect(db.prepare("SELECT COUNT(*) AS n FROM columns WHERE id = 'c1'").get().n).toBe(0);
      expect(db.prepare('SELECT column_id FROM cards WHERE id = ?').get('k2').column_id).toBe('todo');
    } finally {
      db.close();
    }
  });

  it('окно backup: остаются BACKUP_KEEP самых свежих копий', () => {
    const backups = path.join(dir, 'backups');
    fs.mkdirSync(backups, { recursive: true });
    for (let i = 1; i <= 9; i += 1) fs.writeFileSync(path.join(backups, `2020-01-01T00-00-0${i}Z.db`), 'old');
    const v2File = path.join(dir, 'window.db');
    createV2Database(v2File);
    openDatabase({ file: v2File }).close();
    const names = fs.readdirSync(backups).filter((name) => name.endsWith('.db')).sort();
    expect(names).toHaveLength(BACKUP_KEEP);
    expect(names.filter((name) => name.startsWith('2020-'))).toEqual([
      '2020-01-01T00-00-04Z.db', '2020-01-01T00-00-05Z.db', '2020-01-01T00-00-06Z.db',
      '2020-01-01T00-00-07Z.db', '2020-01-01T00-00-08Z.db', '2020-01-01T00-00-09Z.db',
    ]);
  });

  it('v5: NULL в NOT NULL-колонке - отказ с числом строк, база не изменена, backup есть', () => {
    const dirty = path.join(dir, 'v2-null.db');
    createV2Database(dirty, { nullStages: true });
    expect(() => openDatabase({ file: dirty })).toThrow(/measurements\.stages_json: 2/);

    // Данные не потеряны: версия и строки прежние, NULL остались на месте.
    const raw = new DatabaseSync(dirty);
    try {
      expect(raw.prepare('PRAGMA user_version').get().user_version).toBe(2);
      expect(raw.prepare('SELECT COUNT(*) AS n FROM measurements').get().n).toBe(3);
      expect(raw.prepare('SELECT COUNT(*) AS n FROM measurements WHERE stages_json IS NULL').get().n).toBe(2);
    } finally {
      raw.close();
    }
    expect(fs.readdirSync(path.join(dir, 'backups')).filter((name) => name.endsWith('.db'))).toHaveLength(1);
  });

  it('v5 -> v7: notifications и журналы добавлены, строки N->N, backup остаётся версии 5', () => {
    // v5-эквивалент: полная схема текущего кода без новой таблицы и с user_version = 5.
    const v5File = path.join(dir, 'v5.db');
    const seed = openStore({ file: v5File });
    try {
      seed.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      seed.cards.create({ id: 'k1', columnId: 'todo', title: 'Живая карточка' });
      seed.cards.addComment({ cardId: 'k1', author: 'lead', source: 'agent', text: 'коммент' });
      seed.events.append({
        kind: 'started', cardId: 'k1', agent: 'coder-1', actor: 'agent', rulesVersion: '1', payload: { agent: 'coder-1' },
      });
    } finally {
      seed.close();
    }
    const raw = new DatabaseSync(v5File);
    for (const table of ['notifications', 'iterations', 'retros', 'theories', 'experiment_journal']) raw.exec('DROP TABLE ' + table);
    raw.exec('PRAGMA user_version = 5');
    const before = {
      version: raw.prepare('PRAGMA user_version').get().user_version,
      cards: raw.prepare('SELECT COUNT(*) AS n FROM cards').get().n,
      comments: raw.prepare('SELECT COUNT(*) AS n FROM card_comments').get().n,
      events: raw.prepare('SELECT COUNT(*) AS n FROM events').get().n,
    };
    raw.close();
    expect(before).toEqual({ version: 5, cards: 1, comments: 1, events: 1 });

    const db = openDatabase({ file: v5File });
    try {
      expect(schemaVersion(db)).toBe(SCHEMA_VERSION);
      expect(SCHEMA_VERSION).toBe(18);
      expect(db.prepare("SELECT type, name FROM sqlite_master WHERE name = 'notifications' OR name LIKE 'idx_notifications%' ORDER BY name").all()
        .map((row) => ({ type: row.type, name: row.name }))).toEqual([
        { type: 'index', name: 'idx_notifications_card' },
        { type: 'index', name: 'idx_notifications_unacked' },
        { type: 'table', name: 'notifications' },
      ]);
      expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('iterations','retros','theories','experiment_journal') ORDER BY name").all()
        .map((row) => row.name)).toEqual(['experiment_journal', 'iterations', 'retros', 'theories']);
      expect({
        cards: db.prepare('SELECT COUNT(*) AS n FROM cards').get().n,
        comments: db.prepare('SELECT COUNT(*) AS n FROM card_comments').get().n,
        events: db.prepare('SELECT COUNT(*) AS n FROM events').get().n,
      }).toEqual({ cards: before.cards, comments: before.comments, events: before.events });
      expect(migrate(db)).toEqual({ applied: false, version: SCHEMA_VERSION });
    } finally {
      db.close();
    }

    const backups = fs.readdirSync(path.join(dir, 'backups')).filter((name) => name.endsWith('.db'));
    expect(backups).toHaveLength(1);
    const backup = new DatabaseSync(path.join(dir, 'backups', backups[0]));
    try {
      expect(backup.prepare('PRAGMA user_version').get().user_version).toBe(5);
      expect(backup.prepare("SELECT name FROM sqlite_master WHERE name = 'notifications'").get()).toBeUndefined();
      expect(backup.prepare('SELECT COUNT(*) AS n FROM cards').get().n).toBe(before.cards);
    } finally {
      backup.close();
    }
  });

  it('копия реальной БД (ORCH_REAL_DB): миграция v5 -> v6 не теряет строки', (ctx) => {
    const source = process.env.ORCH_REAL_DB;
    if (!source || !fs.existsSync(source)) return ctx.skip();
    const copy = path.join(dir, 'real-copy.db');
    fs.copyFileSync(source, copy);
    if (fs.existsSync(source + '-wal')) fs.copyFileSync(source + '-wal', copy + '-wal');

    const countRows = (db) => ({
      cards: db.prepare('SELECT COUNT(*) AS n FROM cards').get().n,
      comments: db.prepare('SELECT COUNT(*) AS n FROM card_comments').get().n,
      events: db.prepare('SELECT COUNT(*) AS n FROM events').get().n,
    });
    const probe = new DatabaseSync(copy);
    let before;
    try {
      before = { version: probe.prepare('PRAGMA user_version').get().user_version, ...countRows(probe) };
    } finally {
      probe.close();
    }
    // Уже мигрированную БД не трогаем: этот drill - про переход v5 -> v6.
    if (before.version !== 5) return ctx.skip();

    let after;
    const db = openDatabase({ file: copy });
    try {
      expect(schemaVersion(db)).toBe(SCHEMA_VERSION);
      after = { version: schemaVersion(db), ...countRows(db) };
      expect(countRows(db)).toEqual({ cards: before.cards, comments: before.comments, events: before.events });
    } finally {
      db.close();
    }
    const backups = fs.readdirSync(path.join(dir, 'backups')).filter((name) => name.endsWith('.db'));
    expect(backups).toHaveLength(1);
    const backup = new DatabaseSync(path.join(dir, 'backups', backups[0]));
    try {
      expect(backup.prepare('PRAGMA user_version').get().user_version).toBe(5);
    } finally {
      backup.close();
    }
    console.log('real DB copy:', JSON.stringify({ before, after }));
  });

  it('downgrade запрещён: БД новее кода - понятная ошибка, а не работа вслепую', () => {
    const newer = path.join(dir, 'newer.db');
    openDatabase({ file: newer }).close();
    const raw = new DatabaseSync(newer);
    raw.exec('PRAGMA user_version = ' + (SCHEMA_VERSION + 1));
    raw.close();
    expect(() => openDatabase({ file: newer })).toThrow(SchemaDowngradeError);
    expect(() => openDatabase({ file: newer })).toThrow(/новее кода.*Обнови плагин или откати backup/);
  });

  it('parseComplexity: C1..C5 и 1..5 -> число, остальное -> null', () => {
    expect([parseComplexity('C1'), parseComplexity('C5'), parseComplexity(3), parseComplexity(' 4 '), parseComplexity('c2')])
      .toEqual([1, 5, 3, 4, 2]);
    expect([parseComplexity(null), parseComplexity(''), parseComplexity('C9'), parseComplexity('не число'), parseComplexity(0)]).toEqual([null, null, null, null, null]);
  });
});

describe('cards: доска', () => {
  it('вставка, выборка, перенос, завершение и удаление', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1, wipLimit: 5 });
    store.columns.save({ id: 'doing', title: 'In Progress', position: 2 });
    expect(store.columns.list().map((column) => column.id)).toEqual(['todo', 'doing']);
    expect(store.columns.get('todo').wipLimit).toBe(5);

    const card = store.cards.create({ id: 'k4636', columnId: 'todo', title: 'Схема БД' });
    expect(card).toMatchObject({ id: 'k4636', columnId: 'todo', title: 'Схема БД', doneAt: null, status: 'waiting' });
    expect(store.cards.listByColumn('todo').map((item) => item.id)).toEqual(['k4636']);
    expect(store.cards.countByColumn('todo')).toBe(1);

    expect(store.cards.move('k4636', 'doing').columnId).toBe('doing');
    expect(store.cards.countByColumn('todo')).toBe(0);

    expect(store.cards.update('k4636', { title: 'Схема и слой', priority: 'P1' }))
      .toMatchObject({ title: 'Схема и слой', priority: 'P1' });
    expect(store.cards.update('k4636', {}).title).toBe('Схема и слой');

    expect(store.cards.complete('k4636').doneAt).toBeTruthy();
    expect(store.cards.get('k4636').status).toBe('done');

    expect(store.cards.remove('k4636')).toBe(true);
    expect(store.cards.get('k4636')).toBeNull();
  });

  it('неизвестная колонка отклоняется внешним ключом', () => {
    expect(() => store.cards.create({ id: 'k1', columnId: 'нет-такой', title: 'x' })).toThrow(/FOREIGN KEY/);
  });

  it('обязательные поля проверяются до SQL', () => {
    expect(() => store.cards.create({ id: '', columnId: 'todo', title: 'x' })).toThrow(/cards.id/);
    expect(() => store.cards.create({ id: 'k1', columnId: 'todo', title: '' })).toThrow(/cards.title/);
  });

  it('поля v3: статус, сложность, теги, эпик и порядок', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.releases.create({ id: 'r1', name: 'R1', sourceBranch: 'dev', releaseBranch: 'release-1', targetBranch: 'main' });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'эпик' });
    const child = store.cards.create({
      id: 'k2', columnId: 'todo', title: 'шаг', parentId: 'k1', orderNo: store.cards.nextOrderNo('k1'),
      status: 'running', complexity: 3, estimateMin: 45, dueAt: '2026-12-20', tags: ['ui', 'db'],
      needsImages: true, releaseId: 'r1',
    });
    expect(child).toMatchObject({
      parentId: 'k1', orderNo: 1, status: 'running', complexity: 3, estimateMin: 45,
      tags: ['ui', 'db'], needsImages: true, releaseId: 'r1',
    });
    expect(store.cards.listChildren('k1').map((card) => card.id)).toEqual(['k2']);
    expect(store.cards.setStatus('k2', 'suspended', 'manual')).toMatchObject({ status: 'suspended', statusReason: 'manual' });
    expect(store.cards.update('k2', { tags: ['x'], complexity: null })).toMatchObject({ tags: ['x'], complexity: null });
    expect(() => store.cards.update('k2', { priority: 'high' })).toThrow(/priority/);
    expect(() => store.cards.update('k2', { status: 'nope' })).toThrow(/status/);
    expect(() => store.cards.update('k2', { complexity: 6 })).toThrow(/complexity/);
    expect(() => store.cards.update('k2', { parentId: 'k2' })).toThrow(/родителем/);
  });

  it('комментарии: source, TEXT id, requires_ack и подтверждения', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'x' });
    const comment = store.cards.addComment({ cardId: 'k1', author: 'coder-1h', source: 'agent', text: 'готово', requiresAck: true });
    expect(comment).toMatchObject({ cardId: 'k1', author: 'coder-1h', source: 'agent', text: 'готово', requiresAck: true });
    expect(typeof comment.id).toBe('string');
    expect(store.cards.listComments('k1')).toHaveLength(1);
    expect(() => store.cards.addComment({ cardId: 'k1', author: 'x', source: 'robot', text: 'y' })).toThrow(/human.*agent/);

    expect(store.cards.listUnacked('coder-2', 'k1')).toHaveLength(1);
    expect(store.cards.ackComment(comment.id, 'coder-2')).toHaveLength(1);
    expect(store.cards.listUnacked('coder-2', 'k1')).toHaveLength(0);
    expect(store.cards.ackComment(comment.id, 'coder-2')).toHaveLength(1);

    store.cards.remove('k1');
    expect(store.cards.listComments('k1')).toEqual([]);
  });

  it('колонку с карточками нельзя удалить молча', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'x' });
    expect(() => store.columns.remove('todo')).toThrow(/FOREIGN KEY/);
    expect(store.columns.get('todo')).not.toBeNull();
  });

  it('вложения: лимиты §6.5, служебный путь и удаление записи', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'x' });
    const first = store.cards.addAttachment({ cardId: 'k1', name: 'мой файл (1).png', mime: 'image/png', size: 1000, addedBy: 'lead' });
    expect(first.relPath.startsWith('.dsh/attachments/k1/')).toBe(true);
    expect(first.relPath.endsWith('.png')).toBe(true);
    expect(first.relPath).not.toContain('мой файл');
    expect(store.cards.listAttachments('k1')).toHaveLength(1);
    for (let i = 1; i < 10; i += 1) {
      store.cards.addAttachment({ cardId: 'k1', name: 'f' + i + '.png', mime: 'image/png', size: 10, addedBy: 'lead' });
    }
    expect(() => store.cards.addAttachment({ cardId: 'k1', name: '11.png', mime: 'image/png', size: 10, addedBy: 'lead' }))
      .toThrow(/не больше 10/);
    expect(() => store.cards.addAttachment({ cardId: 'k1', name: 'big.png', mime: 'image/png', size: 6 * 1024 * 1024, addedBy: 'lead' }))
      .toThrow(/size/);
    expect(() => store.cards.addAttachment({ cardId: 'k1', name: 'doc.pdf', mime: 'application/pdf', size: 10, addedBy: 'lead' }))
      .toThrow(/mime/);
    expect(store.cards.removeAttachment(first.id)).toBe(true);
    expect(store.cards.listAttachments('k1')).toHaveLength(9);
  });

  it('релизы: ветки различаются, проверки пишутся', () => {
    expect(() => store.cards.releases.create({ id: 'r0', name: 'bad', sourceBranch: 'dev', releaseBranch: 'main', targetBranch: 'main' }))
      .toThrow(/различаться/);
    store.cards.releases.create({ id: 'r1', name: 'R1', sourceBranch: 'dev', releaseBranch: 'release-1', targetBranch: 'main' });
    expect(store.cards.releases.get('r1').status).toBe('preparing');
    expect(store.cards.releases.update('r1', { status: 'running', blocked: true, blockReason: 'CI' }))
      .toMatchObject({ status: 'running', blocked: true, blockReason: 'CI' });
    expect(() => store.cards.releases.update('r1', { status: 'nope' })).toThrow(/status/);
    expect(() => store.cards.releases.update('r1', { releaseBranch: 'main' })).toThrow(/различаться/);
    const check = store.cards.releases.addCheckRun({ releaseId: 'r1', name: 'tests', ok: true, numbers: { passed: 10 }, durationSec: 5 });
    expect(check).toMatchObject({ name: 'tests', ok: true, numbers: { passed: 10 }, durationSec: 5 });
    expect(store.cards.releases.listCheckRuns('r1')).toHaveLength(1);
  });
});

describe('events: журнал', () => {
  it('payload туда-обратно и фильтры по карточке и виду', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    for (const id of ['k1', 'k2']) store.cards.create({ id, columnId: 'todo', title: id });
    const first = store.events.append({ kind: 'started', cardId: 'k1', agent: 'coder-1', payload: { model: 'm', round: 1 } });
    store.events.append({ kind: 'done', cardId: 'k2' });
    store.events.append({ kind: 'started', cardId: 'k2' });

    expect(store.events.get(first.id).payload).toEqual({ model: 'm', round: 1 });
    expect(store.events.get(9999)).toBeNull();

    const started = store.events.list({ kind: 'started' });
    expect(started).toHaveLength(2);
    expect(started.find((event) => event.cardId === 'k1').agent).toBe('coder-1');
    expect(store.events.list({ cardId: 'k2' })).toHaveLength(2);
    expect(store.events.list({ limit: 1 })).toHaveLength(1);
  });

  it('columnMove пишет column_leave и column_enter с общим временем и payload', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k4678', columnId: 'todo', title: 'x' });
    const ts = '2026-12-17T10:00:00.000Z';
    const [leave, enter] = store.events.columnMove({ cardId: 'k4678', from: 'c1', to: 'c2', reason: 'план одобрен', agent: 'coder-2k', ts });
    expect(leave).toMatchObject({ kind: 'column_leave', cardId: 'k4678', agent: 'coder-2k', ts, payload: { from: 'c1', to: 'c2', reason: 'план одобрен' } });
    expect(enter).toMatchObject({ kind: 'column_enter', payload: { from: 'c1', to: 'c2', reason: 'план одобрен' } });
    expect(store.events.list({ cardId: 'k4678' }).map((event) => event.kind)).toEqual(['column_enter', 'column_leave']);
    expect(store.events.list({ kind: 'column_enter' })).toHaveLength(1);
  });

  it('columnMove: карточка и колонки обязательны, reason - строка или null', () => {
    expect(() => store.events.columnMove({ cardId: '', from: 'c1', to: 'c2' })).toThrow(/cardId/);
    expect(() => store.events.columnMove({ cardId: 'k1', from: '', to: 'c2' })).toThrow(/from/);
    expect(() => store.events.columnMove({ cardId: 'k1', from: 'c1', to: 'c2', reason: 5 })).toThrow(/reason/);
    expect(store.events.list()).toHaveLength(0);
  });

  it('фильтр по диапазону времени', () => {
    store.events.append({ kind: 'started', ts: '2026-01-01T00:00:00.000Z' });
    store.events.append({ kind: 'done', ts: '2026-01-02T00:00:00.000Z' });
    expect(store.events.list({ since: '2026-01-02T00:00:00.000Z' }).map((event) => event.kind)).toEqual(['done']);
    expect(store.events.list({ until: '2026-01-01T00:00:00.000Z' }).map((event) => event.kind)).toEqual(['started']);
  });

  it('без payload поле null, а не строка "null" (в колонке - JSON-литерал null)', () => {
    const event = store.events.append({ kind: 'stage' });
    expect(event.payload).toBeNull();
    expect(event.cardId).toBeNull();
    const raw = new DatabaseSync(file);
    try {
      expect(raw.prepare('SELECT payload_json FROM events WHERE id = ?').get(event.id).payload_json).toBe('null');
    } finally {
      raw.close();
    }
  });

  it('непустой kind обязателен', () => {
    expect(() => store.events.append({ kind: ' ' })).toThrow(/events.kind/);
  });

  it('атрибуция A/B: actor, model, exp_id, arm и rules_version пишутся и фильтруются (§7.2, §15.5)', () => {
    const event = store.events.append({
      kind: 'stage', agent: 'coder-1', model: 'subq-savant-1.4', actor: 'lead',
      expId: 'e1', arm: 1, rulesVersion: 'v7', payload: { stage: 'study' },
    });
    expect(event).toMatchObject({
      actor: 'lead', model: 'subq-savant-1.4', expId: 'e1', arm: 1, rulesVersion: 'v7',
    });
    expect(store.events.list({ actor: 'lead' })).toHaveLength(1);
    expect(store.events.list({ expId: 'e1', arm: 1 })).toHaveLength(1);
    expect(store.events.list({ expId: 'e1', arm: 0 })).toEqual([]);
    expect(store.events.list({ model: 'subq-savant-1.4' })).toHaveLength(1);
    expect(store.events.list({ agent: 'coder-1' })).toHaveLength(1);
    expect(() => store.events.append({ kind: 'stage', actor: 'root' })).toThrow(/actor/);
    expect(() => store.events.append({ kind: 'stage', arm: 2 })).toThrow(/arm/);
    expect(() => store.events.list({ arm: 2 })).toThrow(/arm/);
  });
});

describe('agents: реестр', () => {
  it('регистрация, обновление модели, retire/revive', () => {
    const agent = store.agents.register({ name: 'coder-1h', baseName: 'coder-1', model: 'subq-savant-1.4' });
    expect(agent).toMatchObject({ name: 'coder-1h', baseName: 'coder-1', model: 'subq-savant-1.4', retiredAt: null, status: 'idle' });

    store.agents.register({ name: 'coder-1h', baseName: 'coder-1', model: 'other-model' });
    expect(store.agents.list()).toHaveLength(1);
    expect(store.agents.get('coder-1h').model).toBe('other-model');

    expect(store.agents.retire('coder-1h').retiredAt).toBeTruthy();
    expect(store.agents.listActive()).toEqual([]);
    expect(store.agents.list()).toHaveLength(1);

    expect(store.agents.revive('coder-1h').retiredAt).toBeNull();
    expect(store.agents.listActive().map((item) => item.name)).toEqual(['coder-1h']);
  });
});

describe('agents: живой статус (k4796)', () => {
  const T = (min) => new Date(Date.parse('2026-12-17T12:00:00.000Z') - min * 60000).toISOString();

  it('recordLive пишет статус, времена и метку действия', () => {
    store.agents.register({ name: 'coder-1h', baseName: 'coder-1', model: 'm' });
    const live = store.agents.recordLive({
      name: 'coder-1h', status: 'running', lastSeenAt: T(1), lastActionAt: T(2), lastActionLabel: 'stage:implement',
    });
    expect(live).toMatchObject({
      name: 'coder-1h', status: 'running', lastSeenAt: T(1), lastActionAt: T(2), lastActionLabel: 'stage:implement', retiredAt: null,
    });
    expect(store.agents.get('coder-1h')).toEqual(live);
    expect(store.agents.byStatus('running').map((agent) => agent.name)).toEqual(['coder-1h']);
  });

  it('recordLive без времени не стирает прошлые значения', () => {
    store.agents.register({ name: 'a' });
    store.agents.recordLive({ name: 'a', status: 'running', lastActionAt: T(5), lastActionLabel: 'tool:bash' });
    expect(store.agents.recordLive({ name: 'a', status: 'idle' }))
      .toMatchObject({ status: 'idle', lastActionAt: T(5), lastActionLabel: 'tool:bash' });
  });

  it('dead пишется как есть (без проекции), retired терминален для recordLive', () => {
    store.agents.register({ name: 'a' });
    const dead = store.agents.recordLive({ name: 'a', status: 'dead', lastSeenAt: T(90) });
    expect(dead).toMatchObject({ status: 'dead', retiredAt: null, lastSeenAt: T(90) });
    expect(store.agents.byStatus('dead').map((agent) => agent.name)).toEqual(['a']);
    expect(store.agents.listActive().map((agent) => agent.name)).toEqual(['a']);

    store.agents.retire('a', T(0));
    expect(store.agents.recordLive({ name: 'a', status: 'running', lastActionAt: T(1) }))
      .toMatchObject({ status: 'retired', retiredAt: T(0), lastActionAt: null });
  });

  it('мусор отклоняется до SQL: имя, статус, время', () => {
    store.agents.register({ name: 'a' });
    expect(() => store.agents.recordLive({ status: 'running' })).toThrow(/agents\.name/);
    expect(() => store.agents.recordLive({ name: ' ', status: 'running' })).toThrow(/agents\.name/);
    expect(() => store.agents.recordLive({ name: 'a', status: 'busy' })).toThrow(/agents\.status/);
    expect(() => store.agents.recordLive({ name: 'a' })).toThrow(/agents\.status/);
    expect(() => store.agents.recordLive({ name: 'a', status: 'running', lastSeenAt: 'вчера' })).toThrow(/lastSeenAt/);
    expect(() => store.agents.recordLive({ name: 'a', status: 'running', lastActionAt: '2026-12-17' })).toThrow(/lastActionAt/);
    expect(() => store.agents.recordLive({ name: 'a', status: 'running', lastActionAt: 5 })).toThrow(/lastActionAt/);
    expect(store.agents.get('a')).toMatchObject({ status: 'idle', lastSeenAt: null, lastActionAt: null });
  });

  it('неизвестное имя не создаёт строку: null, как у get/retire', () => {
    expect(store.agents.recordLive({ name: 'нет-такого', status: 'idle' })).toBeNull();
    expect(store.agents.get('нет-такого')).toBeNull();
    expect(store.agents.byStatus('idle')).toEqual([]);
  });

  it('byStatus фильтрует по живому статусу; мусор отклоняется', () => {
    for (const name of ['a', 'b', 'c']) store.agents.register({ name });
    store.agents.recordLive({ name: 'a', status: 'running' });
    store.agents.recordLive({ name: 'b', status: 'idle' });
    store.agents.recordLive({ name: 'c', status: 'dead' });
    expect(store.agents.byStatus('running').map((agent) => agent.name)).toEqual(['a']);
    expect(store.agents.byStatus('idle').map((agent) => agent.name)).toEqual(['b']);
    expect(store.agents.byStatus('dead').map((agent) => agent.name)).toEqual(['c']);
    expect(() => store.agents.byStatus('busy')).toThrow(/agents\.status/);
  });

  it('все пять статусов хранятся как есть: четыре живых через recordLive, retired через retire', () => {
    const byStatus = { running: 'r', idle: 'i', stale: 's', dead: 'd', retired: 'x' };
    for (const name of Object.values(byStatus)) store.agents.register({ name });
    for (const status of ['running', 'idle', 'stale', 'dead']) {
      expect(store.agents.recordLive({ name: byStatus[status], status }).status).toBe(status);
    }
    expect(store.agents.retire(byStatus.retired, T(0))).toMatchObject({ status: 'retired', retiredAt: T(0) });
    for (const [status, name] of Object.entries(byStatus)) {
      expect(store.agents.byStatus(status).map((agent) => agent.name)).toEqual([name]);
    }
  });

  it('stale(olderThanMin) отбирает живых без активности дольше порога', () => {
    for (const name of ['old', 'fresh', 'gone']) store.agents.register({ name });
    store.agents.recordLive({ name: 'old', status: 'running', lastSeenAt: T(5), lastActionAt: T(120) });
    store.agents.recordLive({ name: 'fresh', status: 'running', lastActionAt: T(10) });
    store.agents.recordLive({ name: 'gone', status: 'dead', lastActionAt: T(180) });
    // dead - живой факт, терминальный retired ставит applyLiveStatus по failure; здесь то же retire().
    store.agents.retire('gone', T(0));
    expect(store.agents.stale(10, { now: T(0) }).map((agent) => agent.name)).toEqual(['old']);
    expect(store.agents.stale(130, { now: T(0) })).toEqual([]);
    expect(store.agents.stale(1, { now: T(0) }).map((agent) => agent.name)).toEqual(['old', 'fresh']);
    expect(() => store.agents.stale(0)).toThrow(/agents\.stale/);
    expect(() => store.agents.stale(Number.NaN)).toThrow(/agents\.stale/);
  });

  it('retire помечает retired, revive возвращает в idle', () => {
    store.agents.register({ name: 'a' });
    store.agents.recordLive({ name: 'a', status: 'running' });
    expect(store.agents.retire('a').status).toBe('retired');
    expect(store.agents.byStatus('retired').map((agent) => agent.name)).toEqual(['a']);
    expect(store.agents.revive('a')).toMatchObject({ status: 'idle', retiredAt: null });
    expect(store.agents.byStatus('idle').map((agent) => agent.name)).toEqual(['a']);
  });
});

describe('measurements: замеры', () => {
  it('старт, этапы, финиш и активный замер агента', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k4636', columnId: 'todo', title: 'x' });
    const measurement = store.measurements.add({
      cardId: 'k4636',
      agent: 'coder-1h',
      model: 'subq-savant-1.4',
      estimateMin: 40,
      complexity: 'C3',
      stages: [{ name: 'implement', sec: 60 }],
    });
    expect(measurement).toMatchObject({ cardId: 'k4636', agent: 'coder-1h', estimateMin: 40, complexity: 3, stagesSource: 'agent', finishTs: null });
    expect(measurement.stages).toEqual([{ name: 'implement', sec: 60 }]);
    expect(store.measurements.activeFor('coder-1h').id).toBe(measurement.id);

    const withStage = store.measurements.appendStage(measurement.id, { name: 'tests', sec: 30 });
    expect(withStage.stages.map((stage) => stage.name)).toEqual(['implement', 'tests']);

    const finished = store.measurements.finish(measurement.id, { stages: [...withStage.stages, { name: 'report', sec: 5 }] });
    expect(finished.finishTs).toBeTruthy();
    expect(finished.stages).toHaveLength(3);

    expect(store.measurements.activeFor('coder-1h')).toBeNull();
    expect(store.measurements.list({ cardId: 'k4636' })).toHaveLength(1);
    expect(store.measurements.finish(9999)).toBeNull();
  });

  it('финиш без stages сохраняет уже записанные этапы', () => {
    const measurement = store.measurements.add({ agent: 'a', stages: [{ name: 'study', sec: 10 }] });
    expect(store.measurements.finish(measurement.id).stages).toEqual([{ name: 'study', sec: 10 }]);
  });

  it('поля метрик пишутся и читаются; не переданные - null', () => {
    store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
    store.cards.create({ id: 'k4678', columnId: 'todo', title: 'x' });
    const measurement = store.measurements.add({
      cardId: 'k4678', agent: 'coder-2k', model: 'subq-savant-1.4',
      tokensIn: 1200, tokensOut: 340, toolCalls: 7, retries: 2, rounds: 3,
    });
    expect(measurement).toMatchObject({
      cardId: 'k4678', model: 'subq-savant-1.4', tokensIn: 1200, tokensOut: 340, toolCalls: 7, retries: 2, rounds: 3, finishTs: null,
    });
    expect(store.measurements.get(measurement.id)).toEqual(measurement);
    expect(store.measurements.add({ agent: 'a' }))
      .toMatchObject({ tokensIn: null, tokensOut: null, toolCalls: null, retries: null, rounds: null });
  });

  it('stages_source: agent|hooks|mixed, мусор отклоняется (§10.4)', () => {
    expect(store.measurements.add({ agent: 'a', stagesSource: 'hooks' }).stagesSource).toBe('hooks');
    expect(store.measurements.add({ agent: 'a' }).stagesSource).toBe('agent');
    expect(() => store.measurements.add({ agent: 'a', stagesSource: 'manual' })).toThrow(/stagesSource/);
  });

  it('счётчики метрик - целые >= 0 или null', () => {
    expect(() => store.measurements.add({ retries: -1 })).toThrow(/measurements.retries/);
    expect(() => store.measurements.add({ rounds: 1.5 })).toThrow(/measurements.rounds/);
  });

  it('open-фильтр отдаёт только незакрытые замеры: лимит не режет их после JS-фильтра', () => {
    const open = store.measurements.add({ agent: 'a', startTs: '2026-01-01T00:00:00.000Z' });
    store.measurements.add({ agent: 'b', startTs: '2026-01-02T00:00:00.000Z', finishTs: '2026-01-02T00:10:00.000Z' });
    store.measurements.add({ agent: 'c', startTs: '2026-01-03T00:00:00.000Z', finishTs: '2026-01-03T00:10:00.000Z' });
    expect(store.measurements.list({ open: true, limit: 1 }).map((item) => item.id)).toEqual([open.id]);
    expect(store.measurements.list({ open: false }).map((item) => item.agent)).toEqual(['c', 'b']);
  });

  it('фильтры чтения: модель и диапазон start_ts', () => {
    store.measurements.add({ agent: 'a', model: 'm1', startTs: '2026-01-01T00:00:00.000Z' });
    store.measurements.add({ agent: 'a', model: 'm2', startTs: '2026-01-02T00:00:00.000Z' });
    expect(store.measurements.list({ model: 'm2' })).toHaveLength(1);
    expect(store.measurements.list({ since: '2026-01-02T00:00:00.000Z' }).map((item) => item.model)).toEqual(['m2']);
    expect(store.measurements.list({ until: '2026-01-01T00:00:00.000Z' }).map((item) => item.model)).toEqual(['m1']);
  });
});

describe('settings: настройки и реестр', () => {
  it('JSON-значения, fallback, all и удаление', () => {
    store.settings.set('pool.models', [{ model: 'm', count: 2 }]);
    store.settings.set('board.intakeOpen', true);
    store.settings.set('board.doneLimit', 3);

    expect(store.settings.get('pool.models')).toEqual([{ model: 'm', count: 2 }]);
    expect(store.settings.get('board.intakeOpen')).toBe(true);
    expect(store.settings.get('board.doneLimit')).toBe(3);
    expect(store.settings.get('board.theme', 'fallback')).toBe('fallback');
    expect(store.settings.all()).toMatchObject({ 'board.intakeOpen': true, 'board.doneLimit': 3 });
    expect(store.settings.has('pool.models')).toBe(true);

    expect(store.settings.remove('pool.models')).toBe(true);
    expect(store.settings.remove('pool.models')).toBe(false);
    expect(store.settings.get('pool.models')).toBeNull();
  });

  it('невалидные значения и неизвестные ключи отклоняются до SQL', () => {
    const invalid = [
      ['pool.models', []],
      ['pool.models', [{ model: 'm', count: 0 }]],
      ['pool.models', [{ count: 1 }]],
      ['tick.intervalSec', -5],
      ['tick.intervalSec', '30'],
      ['board.mode', 'nope'],
      ['automation.sandboxWrite', 'everything'],
      ['storage.maxDbBytes', 1024],
      ['notifications.volume', 1.5],
      ['access.tokenHash', 'not-a-hash'],
      ['no.such.key', 1],
    ];
    for (const [key, value] of invalid) {
      expect(() => store.settings.set(key, value), key + '=' + JSON.stringify(value)).toThrow();
    }
    expect(store.settings.all()).toEqual({});
  });

  it('реестр O.6 v4.1: канонические ключи принимаются, прежние имена отклоняются', () => {
    const accepted = [
      ['review.wipLimit', 3],
      ['release.pushBy', 'orchestrator'],
      ['pool.slotSemantics', 'pair'],
      ['agents.stalePingMin', 10],
      ['automation.leadCanChangeSettings', true],
      ['automation.errorBudgetWindowCards', 20],
      ['automation.errorBudgetMaxRedPct', 30],
      ['prev.waitRemindMin', 120],
      ['stages.required', false],
      ['slice.maxFiles', 5],
      ['retry.backoff', '30/60/120'],
      ['brief.injectLimit', 'full'],
      ['integrate.preCheck', true],
      ['worktree.syncBeforeCommit', true],
      ['agent.reuse', false],
      ['storage.eventsDays', 180],
      ['storage.measurementDays', 365],
      ['experiments.calibrationWindow', 30],
      ['flow.types', [{ name: 'feat', color: '#123456', preset: 'standard', testing: true, needsImages: true }]],
      ['release.checks', [{ name: 'tests', command: 'npm test', required: true, timeoutMin: 10, when: 'pre-push' }]],
      ['migration.complete', true],
      ['migration.at', '2026-12-18T00:00:00.000Z'],
      ['migration.counts', { cards: 5, comments: 3, measurements: 2 }],
    ];
    for (const [key, value] of accepted) store.settings.set(key, value);
    expect(store.settings.get('review.wipLimit')).toBe(3);
    expect(store.settings.get('release.pushBy')).toBe('orchestrator');
    expect(store.settings.get('experiments.calibrationWindow')).toBe(30);

    const rejected = [
      ['pool.reviewWipLimit', 3],
      ['retention.eventsDays', 180],
      ['metrics.calibrationWindow', 30],
      ['release.pushBy', 'agent'],
      ['storage.maxDbBytes', 2 * 1024 * 1024 * 1024],
      ['migration.complete', 'yes'],
      ['migration.at', 'вчера'],
      ['migration.counts', { cards: 1 }],
    ];
    for (const [key, value] of rejected) {
      expect(() => store.settings.set(key, value), key + '=' + JSON.stringify(value)).toThrow();
    }
  });

  it('role.* и легаси-алиас свитча принимаются: пространство имён из реестра', () => {
    store.settings.set('role.soul.coder', '');
    store.settings.set('role.insertions.coder', [{ author: 'lead', text: 'x', ts: 't' }, null]);
    store.settings.set('agentCannotChangeSettings', true);
    expect(store.settings.get('role.soul.coder')).toBe('');
    expect(store.settings.get('role.insertions.coder')).toHaveLength(2);
  });

  it('singleOrchestrator=false принимается, но с предупреждением', () => {
    store.settings.set('orchestration.singleOrchestrator', false);
    expect(settingWarnings('orchestration.singleOrchestrator', false)).toHaveLength(1);
    expect(settingWarnings('orchestration.singleOrchestrator', true)).toEqual([]);
  });

  it('значение не по схеме ключа отклоняется, а не сериализуется молча', () => {
    expect(() => store.settings.set('role.soul.coder', () => 1)).toThrow(/строка/);
    expect(() => store.settings.set('role.soul.coder', 42)).toThrow(/строка/);
  });
});

describe('settings: секреты и ключ шифрования', () => {
  it('git.token шифруется AES-GCM, на диске нет открытого текста', () => {
    store.settings.set('git.token', 'ghp_super_secret');
    const raw = new DatabaseSync(file);
    try {
      const stored = JSON.parse(raw.prepare('SELECT value_json FROM settings WHERE key = ?').get('git.token').value_json);
      expect(isEncryptedSecret(stored)).toBe(true);
      expect(stored).not.toContain('ghp_super_secret');
    } finally {
      raw.close();
    }
    expect(store.settings.get('git.token')).toBe('ghp_super_secret');

    const secretFile = path.join(dir, '.secret');
    expect(fs.readFileSync(secretFile)).toHaveLength(32);
    expect(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8')).toContain('.secret');
  });

  it('после переоткрытия секрет читается тем же .secret', () => {
    store.settings.set('secret.github', 'token-value');
    store.close();
    store = openStore({ file });
    expect(store.settings.get('secret.github')).toBe('token-value');
  });

  it('другой ключ: секрет не расшифровывается, отдаётся fallback с предупреждением', () => {
    store.settings.set('git.token', 'ghp_super_secret');
    store.close();
    fs.writeFileSync(path.join(dir, '.secret'), Buffer.alloc(32, 7));
    store = openStore({ file });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(store.settings.get('git.token', 'нет')).toBe('нет');
      expect(warn.mock.calls.join(' ')).toMatch(/не расшифровывается/);
    } finally {
      warn.mockRestore();
    }
  });

  it('ключ из переменной окружения важнее .secret', () => {
    const saved = process.env.DSH_SECRET_KEY;
    process.env.DSH_SECRET_KEY = 'env-pass';
    try {
      store.settings.set('secret.github', 'tok');
      expect(fs.existsSync(path.join(dir, '.secret'))).toBe(false);
      expect(store.settings.get('secret.github')).toBe('tok');
      const raw = new DatabaseSync(file);
      try {
        expect(isEncryptedSecret(JSON.parse(raw.prepare('SELECT value_json FROM settings WHERE key = ?').get('secret.github').value_json))).toBe(true);
      } finally {
        raw.close();
      }
    } finally {
      if (saved === undefined) delete process.env.DSH_SECRET_KEY;
      else process.env.DSH_SECRET_KEY = saved;
    }
  });

  it('encryptSecret/decryptSecret: формат enc:v1, случайные salt/iv, чужой ключ не расшифровывает', () => {
    const first = encryptSecret('token', 'key-1');
    const second = encryptSecret('token', 'key-1');
    expect(first.startsWith('enc:v1:')).toBe(true);
    expect(first).not.toBe(second);
    expect(decryptSecret(first, 'key-1')).toBe('token');
    expect(() => decryptSecret(first, 'key-2')).toThrow();
    expect(decryptSecret('plain', 'key-1')).toBe('plain');
  });
});

describe('data-интерфейс: token-контракт §6.8', () => {
  it('hashDataToken: sha256 hex, непустой токен обязателен', () => {
    expect(hashDataToken('secret')).toMatch(/^[a-f0-9]{64}$/);
    expect(hashDataToken('secret')).toBe(hashDataToken('secret'));
    expect(hashDataToken('secret')).not.toBe(hashDataToken('other'));
    expect(() => hashDataToken('')).toThrow(/token/);
  });

  it('loopback распознаётся, внешний адрес - нет', () => {
    for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '127.8.9.10', 'localhost']) {
      expect(isLoopbackAddress(address), address).toBe(true);
    }
    for (const address of ['10.0.0.5', '192.168.1.2', '', 'example.com']) {
      expect(isLoopbackAddress(address), address).toBe(false);
    }
  });

  it('loopback без токена можно, внешний адрес - только с верным токеном', () => {
    const tokenHash = hashDataToken('t0ken');
    expect(authorizeDataRequest({ remoteAddress: '127.0.0.1' })).toEqual({ allowed: true, reason: 'loopback' });
    expect(authorizeDataRequest({ remoteAddress: '127.0.0.1', requireToken: true }).allowed).toBe(false);
    expect(authorizeDataRequest({ remoteAddress: '10.0.0.5' }).allowed).toBe(false);
    expect(authorizeDataRequest({ remoteAddress: '10.0.0.5', tokenHash }).allowed).toBe(false);
    expect(authorizeDataRequest({ remoteAddress: '10.0.0.5', tokenHash, token: 'wrong' }))
      .toMatchObject({ allowed: false, reason: 'неверный токен' });
    expect(authorizeDataRequest({ remoteAddress: '10.0.0.5', tokenHash, token: 't0ken' })).toEqual({ allowed: true, reason: 'token' });
  });

  it('свитч и хэш токена живут в settings', () => {
    store.settings.set('access.dataAuth', true);
    store.settings.set('access.tokenHash', hashDataToken('t0ken'));
    expect(dataAuthFromSettings(store.settings)).toEqual({ requireToken: true, tokenHash: hashDataToken('t0ken') });
    expect(authorizeDataRequest({ ...dataAuthFromSettings(store.settings), remoteAddress: '127.0.0.1' }).allowed).toBe(false);
    expect(authorizeDataRequest({ ...dataAuthFromSettings(store.settings), remoteAddress: '127.0.0.1', token: 't0ken' }).allowed).toBe(true);
  });
});

describe('receipts: идемпотентность мутаций', () => {
  it('once выполняет мутацию один раз и отдаёт сохранённый результат', () => {
    const db = openDatabase({ file: path.join(dir, 'receipts.db') });
    try {
      const receipts = createReceiptsRepository(db);
      let calls = 0;
      const execute = () => { calls += 1; return { id: 'k1', n: calls }; };
      const first = receipts.once({ tool: 'cards.create', args: { id: 'k1' }, actor: 'lead', idemKey: 'x', execute });
      expect(first.replayed).toBe(false);
      expect(first.receipt.result).toEqual({ id: 'k1', n: 1 });

      const second = receipts.once({ tool: 'cards.create', args: { id: 'k1' }, actor: 'lead', idemKey: 'x', execute });
      expect(second.replayed).toBe(true);
      expect(second.receipt.result).toEqual({ id: 'k1', n: 1 });
      expect(calls).toBe(1);

      receipts.once({ tool: 'cards.create', args: { id: 'k2' }, actor: 'lead', idemKey: 'x', execute });
      expect(calls).toBe(2);
      expect(receipts.key({ tool: 't', args: { a: 1, b: 2 } })).toBe(receipts.key({ tool: 't', args: { b: 2, a: 1 } }));
    } finally {
      db.close();
    }
  });

  it('упавшая мутация не оставляет receipt: повтор выполняется заново', () => {
    const db = openDatabase({ file: path.join(dir, 'receipts-fail.db') });
    try {
      const receipts = createReceiptsRepository(db);
      expect(() => receipts.once({ tool: 't', execute: () => { throw new Error('бум'); } })).toThrow('бум');
      expect(receipts.get(receipts.key({ tool: 't' }))).toBeNull();
      expect(receipts.once({ tool: 't', execute: () => 42 }).receipt.result).toBe(42);
    } finally {
      db.close();
    }
  });

  it('ключ: вложенные массивы стабильны, актор и idemKey различают вызовы, контракт проверяется', () => {
    const db = openDatabase({ file: path.join(dir, 'receipts-key.db') });
    try {
      const receipts = createReceiptsRepository(db);
      const left = { tool: 'cards.update', args: { tags: ['a', { b: 2, a: 1 }] } };
      const right = { tool: 'cards.update', args: { tags: ['a', { a: 1, b: 2 }] } };
      expect(receipts.key(left)).toBe(receipts.key(right));
      expect(receipts.key({ ...left, actor: 'lead' })).not.toBe(receipts.key({ ...left, actor: 'user' }));
      expect(receipts.key({ ...left, idemKey: 'x' })).not.toBe(receipts.key({ ...left, idemKey: 'y' }));
      expect(() => receipts.key({ tool: '  ' })).toThrow(/receipts\.tool/);
      expect(() => receipts.once({ tool: 't' })).toThrow(/receipts\.execute/);
    } finally {
      db.close();
    }
  });
});

describe('soul_versions и experiments', () => {
  it('версии Соула копятся, latest и откат по номеру', () => {
    expect(store.settings.souls.add({ role: 'coder', soulText: 'первый', changedBy: 'owner' }))
      .toMatchObject({ role: 'coder', version: 1, soulText: 'первый' });
    expect(store.settings.souls.add({ role: 'coder', soulText: 'второй', changedBy: 'lead' }).version).toBe(2);
    expect(store.settings.souls.latest('coder').version).toBe(2);
    expect(store.settings.souls.get('coder', 1).soulText).toBe('первый');
    expect(store.settings.souls.list('coder').map((version) => version.version)).toEqual([2, 1]);
  });

  it('эксперимент: пре-регистрация, результат и статус', () => {
    const experiment = store.settings.experiments.create({
      id: 'e1', leverId: 'l1', title: 'Правила', flagKey: 'brief.injectLimit',
      metric: 'minutes', direction: 'down', thresholdPct: 10,
      nStopCards: 15, nStopEvents: 50, decisionRule: { fixOwner: 'lead' },
    });
    expect(experiment).toMatchObject({ id: 'e1', flagKey: 'brief.injectLimit', status: 'running', result: null, decisionRule: { fixOwner: 'lead' } });
    expect(store.settings.experiments.get('e1').flagKey).toBe('brief.injectLimit');
    expect(store.settings.experiments.list()).toHaveLength(1);
    expect(() => store.settings.experiments.create({
      id: 'e2', leverId: 'l1', title: 'Без флага', metric: 'minutes', direction: 'down', thresholdPct: 10,
      nStopCards: 15, nStopEvents: 50,
    })).toThrow(/flagKey/);
    expect(store.settings.experiments.update('e1', { status: 'adopted', result: { delta: -12 }, stoppedAt: '2026-01-01T00:00:00.000Z' }))
      .toMatchObject({ status: 'adopted', result: { delta: -12 } });
    expect(() => store.settings.experiments.update('e1', { status: 'nope' })).toThrow(/status/);
  });
});

describe('transaction', () => {
  it('коммит сохраняет, ошибка откатывает всё', () => {
    store.settings.set('board.mode', 'kanban');
    store.transaction(() => {
      store.settings.set('board.density', 'compact');
    });
    expect(store.settings.get('board.density')).toBe('compact');

    expect(() => store.transaction(() => {
      store.settings.set('board.theme', 'dark');
      throw new Error('бум');
    })).toThrow('бум');
    expect(store.settings.get('board.theme')).toBeNull();
    expect(store.settings.get('board.mode')).toBe('kanban');
  });

  it('вложенная транзакция - SAVEPOINT: откат внутренней не откатывает внешнюю (§7.3)', () => {
    store.settings.set('board.mode', 'kanban');
    store.transaction(() => {
      store.settings.set('board.theme', 'dark');
      expect(() => store.transaction(() => {
        store.settings.set('board.density', 'compact');
        throw new Error('внутренняя');
      })).toThrow('внутренняя');
    });
    expect(store.settings.get('board.theme')).toBe('dark');
    expect(store.settings.get('board.density')).toBeNull();

    // Неперехваченная внутренняя ошибка откатывает и внешнюю транзакцию целиком.
    expect(() => store.transaction(() => {
      store.settings.set('board.density', 'compact');
      store.transaction(() => { throw new Error('наружу'); });
    })).toThrow('наружу');
    expect(store.settings.get('board.density')).toBeNull();
  });

  it('withTransaction возвращает результат функции', () => {
    const db = openDatabase({ file: path.join(dir, 'tx.db') });
    try {
      expect(withTransaction(db, () => 'результат')).toBe('результат');
    } finally {
      db.close();
    }
  });
});

describe('schema v4: ограничения схемы на свежей БД', () => {
  // Репозитории валидируют входящее раньше и мягче, чем схема; здесь проверяем сам DDL O.1
  // (k4749): прямой SQL в отдельное файло-хранилище, без store-обёрток.
  let db;
  const ts = '2026-12-17T00:00:00.000Z';
  const insertCard = (values = {}) => db.prepare(
    'INSERT INTO cards (id, column_id, title, status, complexity, estimate_min, prev_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    values.id ?? 'k1', values.columnId ?? 'todo', 'Карточка', values.status ?? 'waiting',
    values.complexity ?? null, values.estimateMin ?? null, values.prevId ?? null, ts, ts,
  );

  beforeEach(() => {
    db = openDatabase({ file: path.join(dir, 'o1.db') });
    db.prepare('INSERT INTO columns (id, title, position) VALUES (?, ?, ?)').run('todo', 'Todo', 1);
  });
  afterEach(() => {
    db?.close();
    db = null;
  });

  it('columns.position уникален', () => {
    expect(() => db.prepare('INSERT INTO columns (id, title, position) VALUES (?, ?, ?)').run('other', 'Другая', 1))
      .toThrow(/UNIQUE/);
  });

  it('cards: CHECK статуса, сложности, оценки и prev не равен id', () => {
    insertCard();
    expect(() => insertCard({ id: 'k2', status: 'летит' })).toThrow(/CHECK/);
    expect(() => insertCard({ id: 'k3', complexity: 6 })).toThrow(/CHECK/);
    expect(() => insertCard({ id: 'k4', estimateMin: 0 })).toThrow(/CHECK/);
    expect(() => insertCard({ id: 'k5', prevId: 'k5' })).toThrow(/CHECK/);
  });

  it('cards: order_no уникален внутри эпика', () => {
    db.prepare('INSERT INTO cards (id, column_id, title, order_no, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('epic', 'todo', 'Эпик', null, ts, ts);
    const child = (id, orderNo) => db.prepare(
      'INSERT INTO cards (id, column_id, title, parent_id, order_no, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, 'todo', 'Дитя', 'epic', orderNo, ts, ts);
    child('c1', 1);
    expect(() => child('c2', 1)).toThrow(/UNIQUE/);
  });

  it('attachments: mime и rel_path ограничены схемой', () => {
    insertCard();
    const insert = (id, mime, relPath, size = 10) => db.prepare(
      'INSERT INTO attachments (id, card_id, name, mime, size, rel_path, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(id, 'k1', 'f', mime, size, relPath, 'lead', ts);
    insert('a1', 'image/png', '.dsh/attachments/k1/a1.png');
    expect(() => insert('a2', 'application/pdf', '.dsh/attachments/k1/a2.pdf')).toThrow(/CHECK/);
    expect(() => insert('a3', 'image/png', '.dsh/attachments/k1/a1.png')).toThrow(/UNIQUE/);
    expect(() => insert('a4', 'image/png', '.dsh/attachments/k1/a4.png', 6 * 1024 * 1024)).toThrow(/CHECK/);
  });

  it('releases: CHECK статуса и разных веток', () => {
    const insert = (id, status, releaseBranch = 'release-1', targetBranch = 'main') => db.prepare(
      'INSERT INTO releases (id, name, source_branch, release_branch, target_branch, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, 'R', 'dev', releaseBranch, targetBranch, status, ts);
    insert('r1', 'running');
    expect(() => insert('r2', 'летит')).toThrow(/CHECK/);
    expect(() => insert('r3', 'running', 'main', 'main')).toThrow(/CHECK/);
  });

  it('events: rules_version обязателен, actor по умолчанию system, arm только 0/1', () => {
    expect(() => db.prepare('INSERT INTO events (ts, kind) VALUES (?, ?)').run(ts, 'tick')).toThrow(/rules_version/);
    db.prepare('INSERT INTO events (ts, kind, rules_version) VALUES (?, ?, ?)').run(ts, 'tick', 'v1');
    expect(db.prepare('SELECT actor, payload_json FROM events').get()).toEqual({ actor: 'system', payload_json: '{}' });
    expect(() => db.prepare('INSERT INTO events (ts, kind, rules_version, arm) VALUES (?, ?, ?, ?)').run(ts, 'tick', 'v1', 2)).toThrow(/CHECK/);
  });

  it('measurements и agents: CHECK счётчиков и статуса', () => {
    expect(() => db.prepare('INSERT INTO measurements (agent, start_ts, retries) VALUES (?, ?, ?)').run('a', ts, -1)).toThrow(/CHECK/);
    expect(() => db.prepare('INSERT INTO measurements (agent, start_ts, complexity) VALUES (?, ?, ?)').run('a', ts, 6)).toThrow(/CHECK/);
    const agent = db.prepare('INSERT INTO agents (name, status, created_at) VALUES (?, ?, ?)');
    for (const status of ['running', 'idle', 'stale', 'dead', 'retired']) agent.run('a-' + status, status, ts);
    expect(() => agent.run('a-busy', 'busy', ts)).toThrow(/CHECK/);
  });

  it('experiments: flag_key обязателен, CHECK направления и статуса', () => {
    const insert = (id, direction, status) => db.prepare(
      'INSERT INTO experiments (id, lever_id, title, flag_key, metric, direction, threshold_pct, n_stop_cards, n_stop_events, status, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(id, 'l1', 'T', 'brief.injectLimit', 'minutes', direction, 10, 5, 20, status, ts);
    insert('e1', 'down', 'running');
    expect(() => insert('e2', 'sideways', 'running')).toThrow(/CHECK/);
    expect(() => insert('e3', 'up', 'летит')).toThrow(/CHECK/);
    expect(() => db.prepare(
      'INSERT INTO experiments (id, lever_id, title, metric, direction, threshold_pct, n_stop_cards, n_stop_events, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run('e4', 'l1', 'T', 'minutes', 'up', 10, 5, 20, ts)).toThrow(/NOT NULL/);
  });

  it('индексы O.1 на месте', () => {
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((row) => row.name);
    expect(indexes).toEqual(expect.arrayContaining([
      'idx_cards_epic_order', 'idx_cards_prev', 'idx_events_exp', 'idx_measurements_open', 'idx_comments_card',
    ]));
  });
});

describe('hypotheses: реестр гипотез в store (k5841)', () => {
  const TS = '2026-01-01T00:00:00.000Z';

  it('create и list: H по номерам, поля по умолчанию и наблюдения', () => {
    store.hypotheses.create({ id: 'H10', text: 'десятая', createdAt: TS, updatedAt: TS });
    store.hypotheses.create({ id: 'H9', text: 'девятая', metric: 't_code', createdAt: '2026-01-02T00:00:00.000Z' });
    expect(store.hypotheses.list().map((h) => h.id)).toEqual(['H9', 'H10']);
    expect(store.hypotheses.get('H9')).toMatchObject({ text: 'девятая', metric: 't_code', status: 'проверяется', observations: [] });
    expect(store.hypotheses.get('H99')).toBeNull();
  });

  it('наблюдение меняет статус H, не стирая доказательство, и не перезаписывает историю', () => {
    store.hypotheses.create({ id: 'H1', text: 'гипотеза', createdAt: TS, updatedAt: TS });
    store.hypotheses.setStatus('H1', { status: 'проверяется', evidence: 'пока без чисел', updatedAt: TS });
    store.hypotheses.addObservation({ hypothesisId: 'H1', iteration: 5, text: 'первое', createdAt: TS });
    const observed = store.hypotheses.addObservation({ hypothesisId: 'H1', iteration: 6, text: 'второе: 3 из 4', status: 'подтверждена', createdAt: TS });
    expect(observed).toMatchObject({ status: 'подтверждена', evidence: 'пока без чисел' });
    expect(observed.observations.map((o) => [o.iteration, o.text])).toEqual([[5, 'первое'], [6, 'второе: 3 из 4']]);
  });

  it('наблюдение без H или без итерации отвергается', () => {
    expect(() => store.hypotheses.addObservation({ hypothesisId: 'H1', iteration: 1, text: 'x' })).toThrow(/нет в store/);
    store.hypotheses.create({ id: 'H1', text: 'г', createdAt: TS, updatedAt: TS });
    expect(() => store.hypotheses.addObservation({ hypothesisId: 'H1', text: 'x' })).toThrow(/iteration/);
  });

  it('вердикт пишет статус и доказательство; replaceAll заменяет реестр целиком', () => {
    store.hypotheses.create({ id: 'H1', text: 'г', createdAt: TS, updatedAt: TS });
    store.hypotheses.setStatus('H1', { status: 'опровергнута', evidence: 'n=4, 0 из 4', updatedAt: TS });
    expect(store.hypotheses.get('H1')).toMatchObject({ status: 'опровергнута', evidence: 'n=4, 0 из 4' });
    const imported = store.hypotheses.replaceAll([
      { id: 'H2', text: 'импорт', createdAt: TS, updatedAt: TS, observations: [{ iteration: 7, text: 'наблюдение', createdAt: TS }] },
    ]);
    expect(imported).toBe(1);
    expect(store.hypotheses.list().map((h) => h.id)).toEqual(['H2']);
    expect(store.hypotheses.get('H2').observations.map((o) => o.iteration)).toEqual([7]);
  });

  it('validation: H-номер и текст обязательны', () => {
    expect(() => store.hypotheses.create({ id: 'k1', text: 'г' })).toThrow(/H-номер/);
    expect(() => store.hypotheses.create({ id: 'H1', text: '  ' })).toThrow(/text/);
  });
});
describe('journals: журналы процесса в store (k5842)', () => {
  const METRIC = {
    iteration: '13b', card: 'k1', date: '2026-12-19', tCode: '10', tReview: '5', rounds: '1',
    gates: '2', flakes: '0 из 2', files: '2', tree: '1', outcome: 'PASS', note: '[модель: m/x]',
    model: 'm/x', kind: 'tech',
  };

  it('iterations: metrics-log.md рендерится из store, повторный рендер идемпотентен', () => {
    const row = store.journals.iterations.add(METRIC);
    expect(row.iteration).toBe('13b');
    const line = '| 2026-12-19 | k1 | 10 | 5 | 1 | 2 | 0 из 2 | 2 | 1 | PASS | [модель: m/x] |';
    expect(store.journals.iterations.render()).toBe(line + '\n');
    expect(store.journals.iterations.render()).toBe(store.journals.iterations.render());
    expect(store.journals.iterations.removeByIteration('13b')).toBe(1);
    expect(store.journals.iterations.render()).toBe('');
    // прямая запись metric.mjs идёт без номера итерации - строка всё равно сохраняется
    expect(store.journals.iterations.add({ ...METRIC, iteration: null }).iteration).toBeNull();
    expect(store.journals.iterations.list()).toHaveLength(1);
  });

  it('iterations/retros: строка правится и удаляется по id (k5906)', () => {
    const row = store.journals.iterations.add(METRIC);
    expect(store.journals.iterations.get(row.id)).toMatchObject({ id: row.id, card: 'k1' });
    const updated = store.journals.iterations.update(row.id, { tCode: '0', note: 'проверка' });
    expect(updated).toMatchObject({ id: row.id, tCode: '0', note: 'проверка', card: 'k1' });
    expect(store.journals.iterations.render()).toContain('| 0 |');
    expect(() => store.journals.iterations.update(row.id, { id: 5 })).toThrow(/неизвестное поле/);
    expect(store.journals.iterations.update(row.id + 100, { note: 'x' })).toBeNull();
    expect(store.journals.iterations.remove(row.id)).toMatchObject({ id: row.id });
    expect(store.journals.iterations.remove(row.id)).toBeNull();
    expect(store.journals.iterations.list()).toHaveLength(0);

    const retro = store.journals.retros.add({ iteration: '7', card: 'k1', lesson: 'урок\n', ts: '2026-12-19T10:00:00.000Z' });
    expect(store.journals.retros.update(retro.id, { lesson: 'исправлено\n' }).lesson).toBe('исправлено\n');
    expect(store.journals.retros.render()).toContain('исправлено');
    expect(store.journals.retros.remove(retro.id).id).toBe(retro.id);
    expect(store.journals.retros.list()).toHaveLength(0);
  });

  it('retros: запись рендерится в блок retro-log.md, повтор идемпотентен', () => {
    store.journals.retros.add({
      iteration: '13', card: 'k1', ts: '2026-12-19T10:00:00.000Z', lesson: 'урок\n\n- Фидбек: применено за итерацию 13: 0\n',
    });
    const block = '\n## Итерация 13 · k1\nСнято: 2026-12-19T10:00:00.000Z\n\nурок\n\n- Фидбек: применено за итерацию 13: 0\n';
    expect(store.journals.retros.render()).toBe(block);
  });

  it('theories: последняя строка по id - истина, JSONL восстанавливается из payload', () => {
    const first = { id: 'T-0001', at: '2026-12-18T10:00:00.000Z', card: 'k1', agent: 'a', status: 'ждёт проверки', observed: 'x' };
    const second = { ...first, at: '2026-12-19T10:00:00.000Z', status: 'подтверждена', evidence: '5 из 5', path: 'card' };
    store.journals.theories.add(first);
    store.journals.theories.add(second);
    expect(store.journals.theories.latest().map((r) => r.status)).toEqual(['подтверждена']);
    expect(store.journals.theories.render()).toBe(JSON.stringify(first) + '\n' + JSON.stringify(second) + '\n');
  });

  it('experiment_journal: канонический порядок полей, дубль id отклонён, рендер идемпотентен', () => {
    const entry = {
      id: 'e1', ruleId: 'H1', decision: 'adopt', effectPct: 12.5, ci: [3, 20], nCards: 4, nEvents: 9,
      startedAt: '2026-12-18T10:00:00.000Z', stoppedAt: '2026-12-19T10:00:00.000Z', reason: 'сработало',
    };
    store.journals.experiments.add(entry);
    const line = '{"id":"e1","ruleId":"H1","decision":"adopt","effectPct":12.5,"ci":[3,20],"nCards":4,"nEvents":9,'
      + '"startedAt":"2026-12-18T10:00:00.000Z","stoppedAt":"2026-12-19T10:00:00.000Z","reason":"сработало"}';
    expect(store.journals.experiments.render()).toBe(line + '\n');
    expect(store.journals.experiments.get('e1').ci).toEqual([3, 20]);
    expect(() => store.journals.experiments.add(entry)).toThrow(/уже записан/);
  });

  it('experiment_journal: решение вне набора отклоняется до записи', () => {
    expect(() => store.journals.experiments.add({ id: 'e2', ruleId: 'H1', decision: 'maybe', startedAt: '2026-12-18T10:00:00.000Z' }))
      .toThrow(/decision/);
    expect(store.journals.experiments.list()).toHaveLength(0);
  });
});

describe('reviews: вердикты ревью в журнале событий (k5840)', () => {
  const TS = '2026-12-13T08:00:13.264Z';
  const row = (over = {}) => ({
    at: TS, card: 'k1', reviewer: 'reviewer-1', verdict: 'approve', notes: 'ок', commit: 'abc123', ...over,
  });
  // Карточка в доске нужна, чтобы card_id события ссылался на существующую строку (FK).
  const seedCard = (id) => {
    const db = openDatabase({ file });
    try {
      db.prepare('INSERT OR IGNORE INTO columns (id, title, position) VALUES (?, ?, ?)').run('todo', 'Todo', 1);
      db.prepare('INSERT INTO cards (id, column_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, 'todo', 'c', TS, TS);
    } finally {
      db.close();
    }
  };

  it('импорт идемпотентен: ключ card+commit+verdict, повтор только считает', () => {
    seedCard('k1');
    const rows = [row(), row({ card: 'k9', commit: 'def456', verdict: 'block' })];
    expect(store.reviews.importRows(rows)).toEqual({ imported: 2, skipped: 0, invalid: 0 });
    expect(store.reviews.importRows(rows)).toEqual({ imported: 0, skipped: 2, invalid: 0 });
    expect(store.events.list({ kind: 'review_verdict' })).toHaveLength(2);
  });

  it('list отдаёт строки в форме файла, approved - approve по карточке', () => {
    seedCard('k1');
    store.reviews.importRows([row(), row({ commit: 'zzz', verdict: 'block', notes: 'не ок' })]);
    expect(store.reviews.list({ card: 'k1' }).map((r) => [r.card, r.reviewer, r.verdict, r.commit]))
      .toEqual([['k1', 'reviewer-1', 'approve', 'abc123'], ['k1', 'reviewer-1', 'block', 'zzz']]);
    expect(store.reviews.approved('k1')).toBe(true);
    expect(store.reviews.approved('k2')).toBe(false);
  });

  it('карточки нет в доске: card_id пустой, а строка и рендер не теряются', () => {
    expect(store.reviews.importRows([row({ card: 'k2244' })])).toEqual({ imported: 1, skipped: 0, invalid: 0 });
    expect(store.events.list({ kind: 'review_verdict' })[0].cardId).toBeNull();
    expect(store.reviews.approved('k2244')).toBe(true);
    expect(JSON.parse(store.reviews.render().trim())).toMatchObject({ card: 'k2244', verdict: 'approve', commit: 'abc123' });
  });

  it('неполная строка не пишется и считается', () => {
    expect(store.reviews.importRows([{ card: 'k1', verdict: 'approve' }])).toEqual({ imported: 0, skipped: 0, invalid: 1 });
    expect(store.reviews.list()).toHaveLength(0);
  });

  it('метаданные ревью (minutes) переживают импорт и рендер', () => {
    seedCard('k1');
    store.reviews.importRows([row({ minutes: 7 })]);
    expect(store.reviews.list({ card: 'k1' })[0].minutes).toBe(7);
    expect(JSON.parse(store.reviews.render().trim()).minutes).toBe(7);
  });
});



