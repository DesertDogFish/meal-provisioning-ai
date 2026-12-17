-- Схема БД оркестратора (k4636, k4721). Применяется целиком из db.mjs при user_version < SCHEMA_VERSION.
-- Время - ISO-8601 строкой UTC: лексикографический порядок совпадает с хронологическим.
-- Таблицы создаются IF NOT EXISTS: повторное применение файла безопасно.
-- v3 (k4721): семантические id колонок, поля карточки/релиза/эпика, receipts идемпотентности,
-- вложения, релизы, версии Соула и эксперименты. Существующие БД добирают колонки ALTER TABLE в db.mjs.

CREATE TABLE IF NOT EXISTS columns (
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  position  INTEGER NOT NULL,
  wip_limit INTEGER
);

-- cards: column_id - семантический id (triage|todo|in_progress|review|testing|pre_release|done|archive),
-- легаси c1..c4 мапятся миграцией (db.mjs). status_reason: manual|release_block|prev|stop.
-- order_no - позиция внутри эпика: UNIQUE(parent_id, order_no) держит репозиторий, не схема:
-- старая БД не получает табличную константу через ALTER TABLE.
CREATE TABLE IF NOT EXISTS cards (
  id             TEXT PRIMARY KEY,
  column_id      TEXT NOT NULL REFERENCES columns(id),
  title          TEXT NOT NULL,
  type           TEXT NOT NULL DEFAULT 'feat',
  priority       TEXT NOT NULL DEFAULT 'P2',
  status         TEXT NOT NULL DEFAULT 'waiting',
  status_reason  TEXT,
  blocked_reason TEXT,
  complexity     INTEGER,
  estimate_min   INTEGER,
  due_at         TEXT,
  release_id     TEXT REFERENCES releases(id),
  parent_id      TEXT REFERENCES cards(id),
  prev_id        TEXT REFERENCES cards(id),
  order_no       INTEGER,
  needs_images   INTEGER NOT NULL DEFAULT 0,
  tags_json      TEXT NOT NULL DEFAULT '[]',
  note           TEXT NOT NULL DEFAULT '',
  current_agent  TEXT,
  current_model  TEXT,
  pr_url         TEXT,
  commit_ref     TEXT,
  legacy_source  TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  done_at        TEXT,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX IF NOT EXISTS idx_cards_column ON cards(column_id);
CREATE INDEX IF NOT EXISTS idx_cards_parent ON cards(parent_id, order_no);
CREATE INDEX IF NOT EXISTS idx_cards_release ON cards(release_id);
CREATE INDEX IF NOT EXISTS idx_cards_status ON cards(status);

-- v3: id TEXT (v2 был INTEGER AUTOINCREMENT) - старую таблицу db.mjs пересобирает при миграции.
-- requires_ack: комментарий требует подтверждения агентом (card_comment_acks).
CREATE TABLE IF NOT EXISTS card_comments (
  id           TEXT PRIMARY KEY,
  card_id      TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author       TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('human', 'agent')),
  text         TEXT NOT NULL,
  requires_ack INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_card_comments_card ON card_comments(card_id, created_at);

CREATE TABLE IF NOT EXISTS card_comment_acks (
  comment_id TEXT NOT NULL REFERENCES card_comments(id) ON DELETE CASCADE,
  agent      TEXT NOT NULL,
  acked_at   TEXT NOT NULL,
  PRIMARY KEY (comment_id, agent)
);

-- Вложения: файлы лежат вне БД (.dsh/attachments/<card>/<id>-<name>), наружу отдаётся id, не путь.
CREATE TABLE IF NOT EXISTS attachments (
  id       TEXT PRIMARY KEY,
  card_id  TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  mime     TEXT NOT NULL,
  size     INTEGER NOT NULL,
  rel_path TEXT NOT NULL,
  added_by TEXT NOT NULL,
  added_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_card ON attachments(card_id);

CREATE TABLE IF NOT EXISTS releases (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  source_branch   TEXT NOT NULL,
  release_branch  TEXT NOT NULL,
  target_branch   TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'preparing',
  blocked         INTEGER NOT NULL DEFAULT 0,
  block_reason    TEXT,
  scope_locked_at TEXT,
  pr_url          TEXT,
  created_at      TEXT NOT NULL,
  pushed_at       TEXT,
  CHECK (release_branch <> target_branch)
);

CREATE TABLE IF NOT EXISTS release_check_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  release_id   TEXT NOT NULL REFERENCES releases(id),
  name         TEXT NOT NULL,
  ok           INTEGER NOT NULL,
  numbers_json TEXT NOT NULL DEFAULT '{}',
  duration_sec INTEGER,
  ts           TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_release_check_runs_release ON release_check_runs(release_id, ts);

-- kind свободный (CHECK нет намеренно: старые БД не переписать без rebuild): started/stage/
-- ready_for_accept/blocked/done, переходы колонок column_enter/column_leave (payload {from, to, reason}).
-- rules_version - хэш эффективных правил на момент события; у старых строк пустая строка.
CREATE TABLE IF NOT EXISTS events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ts            TEXT NOT NULL,
  kind          TEXT NOT NULL,
  card_id       TEXT,
  agent         TEXT,
  model         TEXT,
  actor         TEXT,
  exp_id        TEXT,
  arm           INTEGER,
  rules_version TEXT NOT NULL DEFAULT '',
  payload_json  TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_card ON events(card_id, ts);
CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind, ts);

CREATE TABLE IF NOT EXISTS agents (
  name              TEXT PRIMARY KEY,
  base_name         TEXT,
  model             TEXT,
  status            TEXT NOT NULL DEFAULT 'idle',
  slot              TEXT,
  last_seen_at      TEXT,
  last_action_at    TEXT,
  last_action_label TEXT,
  created_at        TEXT NOT NULL,
  retired_at        TEXT
);

-- Счётчики прогона (k4678): NULL значит «не мерили». complexity в v3 INTEGER (старые C1..C5
-- конвертируются миграцией, нечисловые -> NULL с событием migration).
CREATE TABLE IF NOT EXISTS measurements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id       TEXT,
  agent         TEXT,
  model         TEXT,
  start_ts      TEXT NOT NULL,
  finish_ts     TEXT,
  estimate_min  INTEGER,
  complexity    INTEGER,
  stages_json   TEXT,
  stages_source TEXT NOT NULL DEFAULT 'agent',
  tokens_in     INTEGER,
  tokens_out    INTEGER,
  tool_calls    INTEGER,
  retries       INTEGER,
  rounds        INTEGER
);
CREATE INDEX IF NOT EXISTS idx_measurements_card ON measurements(card_id, start_ts);
CREATE INDEX IF NOT EXISTS idx_measurements_agent ON measurements(agent, finish_ts);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Снапшоты Соула: откат обязателен, поэтому каждая запись - версия, а не перезапись.
CREATE TABLE IF NOT EXISTS soul_versions (
  role       TEXT NOT NULL,
  version    INTEGER NOT NULL,
  soul_text  TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  PRIMARY KEY (role, version)
);

CREATE TABLE IF NOT EXISTS experiments (
  id                 TEXT PRIMARY KEY,
  lever_id           TEXT NOT NULL,
  title              TEXT NOT NULL,
  metric             TEXT NOT NULL,
  direction          TEXT NOT NULL,
  threshold_pct      REAL NOT NULL,
  n_stop_cards       INTEGER NOT NULL,
  n_stop_events      INTEGER NOT NULL,
  status             TEXT NOT NULL DEFAULT 'running',
  priors_json        TEXT NOT NULL DEFAULT '{}',
  decision_rule_json TEXT NOT NULL DEFAULT '{}',
  result_json        TEXT,
  started_at         TEXT NOT NULL,
  stopped_at         TEXT
);

-- Идемпотентность мутаций (P18): ключ = хэш(инструмент + аргументы + актор + ключ вызова),
-- результат пишется в той же транзакции, что и мутация.
CREATE TABLE IF NOT EXISTS command_receipts (
  receipt_key TEXT PRIMARY KEY,
  tool        TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
