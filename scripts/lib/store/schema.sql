-- Схема БД оркестратора (k4636). Применяется целиком из db.mjs при user_version < SCHEMA_VERSION.
-- Время - ISO-8601 строкой UTC: лексикографический порядок совпадает с хронологическим.
-- Таблицы создаются IF NOT EXISTS: повторное применение файла безопасно.

CREATE TABLE IF NOT EXISTS columns (
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  position  INTEGER NOT NULL,
  wip_limit INTEGER
);

CREATE TABLE IF NOT EXISTS cards (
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
CREATE INDEX IF NOT EXISTS idx_cards_column ON cards(column_id);

CREATE TABLE IF NOT EXISTS card_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author     TEXT NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('human', 'agent')),
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_card_comments_card ON card_comments(card_id, created_at);

-- kind свободный (CHECK нет намеренно: старые БД не переписать без rebuild): started/stage/
-- ready_for_accept/blocked/done, переходы колонок column_enter/column_leave (payload {from, to, reason}).
CREATE TABLE IF NOT EXISTS events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL,
  kind         TEXT NOT NULL,
  card_id      TEXT,
  agent        TEXT,
  payload_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_card ON events(card_id, ts);
CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind, ts);

CREATE TABLE IF NOT EXISTS agents (
  name       TEXT PRIMARY KEY,
  base_name  TEXT,
  model      TEXT,
  created_at TEXT NOT NULL,
  retired_at TEXT
);

-- Счётчики прогона (k4678): NULL значит «не мерили». Старые БД получают эти колонки
-- ALTER TABLE из db.mjs (ensureColumns) - CREATE TABLE IF NOT EXISTS их не добавит.
CREATE TABLE IF NOT EXISTS measurements (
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
CREATE INDEX IF NOT EXISTS idx_measurements_card ON measurements(card_id, start_ts);
CREATE INDEX IF NOT EXISTS idx_measurements_agent ON measurements(agent, finish_ts);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
