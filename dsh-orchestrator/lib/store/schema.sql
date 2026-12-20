-- Схема БД оркестратора - единственный источник DDL (k4636, k4721, k4749, k5886):
-- Приложение O.1 спеки (tasks/orchestrator-plugin-epic.md) ссылается сюда за формой таблиц.
-- Применяется целиком из db.mjs при user_version < SCHEMA_VERSION. Таблицы IF NOT EXISTS:
-- повторное применение безопасно, старые БД добирают колонки ALTER TABLE в db.mjs.
-- Время - ISO-8601 UTC строкой: лексикографический порядок совпадает с хронологическим.
--
-- Сознательные отклонения от ранней формы O.1 (k4749; подробно - tasks/revise-v41.md):
--  1) measurements.agent/model nullable: store API пишет туда NULL по умолчанию
--     (measurements.add), v2-строки тоже содержат NULL; ужесточение требует правки API и вызовов
--     вне среза (k5085). measurements.stages_json с v5 NOT NULL: миграция отказывает при NULL.
--  2) agents.base_name/model nullable: agents.register вне среза допускает null
--     (k5085: то же ограничение среза, что у measurements.agent/model).
--  3) agents.status: live-status (§13.6) различает stale/dead; схема v4 принимает пять статусов (k4831).
-- events.payload_json хранит JSON 'null', когда payload нет: колонка NOT NULL, а контракт
-- events.append по-прежнему отдаёт null (не строку "null").
-- measurements.stages_json: DEFAULT '[]' - store читает JSON-массив этапов
-- (toMeasurement), объект '{}' ломал бы appendStage; NOT NULL с v5 (k5085).
-- measurements.segments_json (v16, k5930): сегменты работы [{startTs, endTs}] - стоп агента
-- закрывает сегмент (пауза), старт открывает следующий; замер закрывается по Done карточки.
-- collapsed_into: строка-дубль, сведённая в этот замер (калибровка её не считает).
-- PRAGMA foreign_keys здесь не ставится: это настройка соединения, её включает openDatabase;
-- файл схемы описывает только форму таблиц (иначе сырые потребители schemaSql получают чужой режим).

CREATE TABLE IF NOT EXISTS columns (
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  position  INTEGER NOT NULL UNIQUE,
  wip_limit INTEGER
);

CREATE TABLE IF NOT EXISTS releases (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  source_branch   TEXT NOT NULL,
  release_branch  TEXT NOT NULL,
  target_branch   TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'preparing'
                  CHECK (status IN ('preparing','running','blocked','pushing','done','cancelled')),
  blocked         INTEGER NOT NULL DEFAULT 0 CHECK (blocked IN (0,1)),
  block_reason    TEXT,
  scope_locked_at TEXT,
  pr_url          TEXT,
  created_at      TEXT NOT NULL,
  pushed_at       TEXT,
  CHECK (release_branch <> target_branch)
);

-- cards: column_id - семантический id (triage|todo|in_progress|review|testing|pre_release|done|archive).
-- Легаси c1..c4 мапятся миграцией (db.mjs). status_reason: manual|release_block|prev|stop.
CREATE TABLE IF NOT EXISTS cards (
  id             TEXT PRIMARY KEY,
  column_id      TEXT NOT NULL REFERENCES columns(id),
  title          TEXT NOT NULL,
  type           TEXT NOT NULL DEFAULT 'feat',
  priority       TEXT NOT NULL DEFAULT 'P2',
  status         TEXT NOT NULL DEFAULT 'waiting'
                 CHECK (status IN ('running','suspended','blocked','waiting','done','failed')),
  status_reason  TEXT CHECK (status_reason IS NULL OR status_reason IN ('manual','release_block','prev','stop')),
  blocked_reason TEXT,
  complexity     INTEGER CHECK (complexity IS NULL OR complexity BETWEEN 1 AND 5),
  estimate_min   INTEGER CHECK (estimate_min IS NULL OR estimate_min > 0),
  due_at         TEXT,
  release_id     TEXT REFERENCES releases(id),
  parent_id      TEXT REFERENCES cards(id),
  prev_id        TEXT REFERENCES cards(id),
  order_no       INTEGER CHECK (order_no IS NULL OR order_no >= 1),
  needs_images   INTEGER NOT NULL DEFAULT 0 CHECK (needs_images IN (0,1)),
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
  CHECK (parent_id IS NULL OR parent_id <> id),
  CHECK (prev_id IS NULL OR prev_id <> id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cards_epic_order ON cards(parent_id, order_no)
  WHERE parent_id IS NOT NULL AND order_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cards_column ON cards(column_id);
CREATE INDEX IF NOT EXISTS idx_cards_parent ON cards(parent_id, order_no);
CREATE INDEX IF NOT EXISTS idx_cards_release ON cards(release_id);
CREATE INDEX IF NOT EXISTS idx_cards_status ON cards(status);
CREATE INDEX IF NOT EXISTS idx_cards_prev ON cards(prev_id);

CREATE TABLE IF NOT EXISTS card_comments (
  id           TEXT PRIMARY KEY,
  card_id      TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author       TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('human','agent')),
  text         TEXT NOT NULL,
  requires_ack INTEGER NOT NULL DEFAULT 0 CHECK (requires_ack IN (0,1)),
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_card ON card_comments(card_id, created_at);

CREATE TABLE IF NOT EXISTS card_comment_acks (
  comment_id TEXT NOT NULL REFERENCES card_comments(id) ON DELETE CASCADE,
  agent      TEXT NOT NULL,
  acked_at   TEXT NOT NULL,
  PRIMARY KEY (comment_id, agent)
);

-- Вложения: файлы вне БД (.dsh/attachments/<card>/<id>-<name>), наружу отдаётся id, не путь.
CREATE TABLE IF NOT EXISTS attachments (
  id       TEXT PRIMARY KEY,
  card_id  TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  mime     TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp','image/gif')),
  size     INTEGER NOT NULL CHECK (size > 0 AND size <= 5242880),
  rel_path TEXT NOT NULL UNIQUE,
  added_by TEXT NOT NULL,
  added_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_card ON attachments(card_id);

CREATE TABLE IF NOT EXISTS events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ts            TEXT NOT NULL,
  kind          TEXT NOT NULL,
  card_id       TEXT REFERENCES cards(id),
  agent         TEXT,
  model         TEXT,
  actor         TEXT NOT NULL DEFAULT 'system',
  exp_id        TEXT,
  arm           INTEGER CHECK (arm IS NULL OR arm IN (0,1)),
  rules_version TEXT NOT NULL,
  payload_json  TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_events_card ON events(card_id, ts);
CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind, ts);
CREATE INDEX IF NOT EXISTS idx_events_exp ON events(exp_id, arm, ts) WHERE exp_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS agents (
  name              TEXT PRIMARY KEY,
  base_name         TEXT,
  model             TEXT,
  status            TEXT NOT NULL DEFAULT 'idle'
                    CHECK (status IN ('running','idle','stale','dead','retired')),
  slot              TEXT,
  last_seen_at      TEXT,
  last_action_at    TEXT,
  last_action_label TEXT,
  created_at        TEXT NOT NULL,
  retired_at        TEXT
);

-- k5932: heartbeat живых субагентов всех сессий DSH проекта; ключ (owner, name),
-- owner - корневая сессия/лид. Строка свежа TTL (AGENT_LIVE_DEFAULT_TTL_MIN).
CREATE TABLE IF NOT EXISTS agent_live (
  name        TEXT NOT NULL,
  owner       TEXT NOT NULL,
  owner_label TEXT,
  session_id  TEXT,
  status      TEXT NOT NULL DEFAULT 'inactive'
              CHECK (status IN ('running','inactive')),
  card_id     TEXT,
  model       TEXT,
  role        TEXT,
  description TEXT,
  seen_at     TEXT NOT NULL,
  PRIMARY KEY (owner, name)
);
CREATE INDEX IF NOT EXISTS idx_agent_live_name ON agent_live(name);
CREATE INDEX IF NOT EXISTS idx_agent_live_seen ON agent_live(seen_at);

CREATE TABLE IF NOT EXISTS measurements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id       TEXT REFERENCES cards(id),
  agent         TEXT,
  model         TEXT,
  start_ts      TEXT NOT NULL,
  finish_ts     TEXT,
  estimate_min  INTEGER,
  complexity    INTEGER CHECK (complexity IS NULL OR complexity BETWEEN 1 AND 5),
  stages_json   TEXT NOT NULL DEFAULT '[]',
  -- k5930: сегменты работы [{startTs, endTs}] - стоп агента закрывает сегмент (пауза),
  -- старт открывает следующий; замер закрывается только по Done/отмене карточки.
  segments_json TEXT NOT NULL DEFAULT '[]',
  -- k5930: строка-дубль, сведённая в этот замер; калибровка такие строки не считает.
  collapsed_into INTEGER REFERENCES measurements(id),
  stages_source TEXT NOT NULL DEFAULT 'agent' CHECK (stages_source IN ('agent','hooks','mixed')),
  tokens_in     INTEGER CHECK (tokens_in IS NULL OR tokens_in >= 0),
  tokens_out    INTEGER CHECK (tokens_out IS NULL OR tokens_out >= 0),
  tool_calls    INTEGER CHECK (tool_calls IS NULL OR tool_calls >= 0),
  retries       INTEGER CHECK (retries IS NULL OR retries >= 0),
  rounds        INTEGER CHECK (rounds IS NULL OR rounds >= 0)
);
CREATE INDEX IF NOT EXISTS idx_measurements_card ON measurements(card_id, start_ts);
CREATE INDEX IF NOT EXISTS idx_measurements_open ON measurements(finish_ts) WHERE finish_ts IS NULL;

CREATE TABLE IF NOT EXISTS release_check_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  release_id   TEXT NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  ok           INTEGER NOT NULL CHECK (ok IN (0,1)),
  numbers_json TEXT NOT NULL DEFAULT '{}',
  duration_sec INTEGER,
  ts           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Статус CI по ветке (k5843): runtime-состояние процесса, общее для всех worktree,
-- а не эфемерный tmp-файл. branch - PK: на ветку один актуальный статус; jobs_json -
-- JSON-массив упавших job'ов (как events.payload_json). conclusion нужен правилам:
-- cancelled/timed_out не красные, но и не зелёные.
CREATE TABLE IF NOT EXISTS ci_status (
  branch     TEXT PRIMARY KEY,
  sha        TEXT NOT NULL DEFAULT '',
  red        INTEGER NOT NULL DEFAULT 0 CHECK (red IN (0,1)),
  conclusion TEXT NOT NULL DEFAULT '',
  jobs_json  TEXT NOT NULL DEFAULT '[]',
  run_url    TEXT NOT NULL DEFAULT '',
  checked_at TEXT NOT NULL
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
  flag_key           TEXT NOT NULL,
  metric             TEXT NOT NULL,
  direction          TEXT NOT NULL CHECK (direction IN ('up','down')),
  threshold_pct      REAL NOT NULL,
  n_stop_cards       INTEGER NOT NULL,
  n_stop_events      INTEGER NOT NULL,
  status             TEXT NOT NULL DEFAULT 'running'
                     CHECK (status IN ('running','adopted','reverted','extended','set_aside')),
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

-- Уведомления центра S8 (k5812): payload - JSON-объект строкой, как events.payload_json.
-- acked_at/acked_by заполняются один раз: повторный ack не перезаписывает первый.
CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,
  card_id    TEXT,
  payload    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  acked_at   TEXT,
  acked_by   TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_unacked ON notifications(created_at) WHERE acked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_card ON notifications(card_id, created_at);
-- Гипотезы цикла улучшения (k5841): store - единственный писатель реестра,
-- tasks/improvement-cycle.md - его рендер. Наблюдения - дочерние строки: история не
-- перезаписывается, hypotheses.status хранит текущее состояние. evidence - вердиктная
-- ячейка «доказательство» из Markdown: без неё рендер терял бы текст вердикта.
CREATE TABLE IF NOT EXISTS hypotheses (
  id         TEXT PRIMARY KEY,
  text       TEXT NOT NULL,
  prediction TEXT NOT NULL DEFAULT '',
  metric     TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'проверяется',
  evidence   TEXT NOT NULL DEFAULT '',
  card_id    TEXT REFERENCES cards(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hypothesis_observations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  hypothesis_id TEXT NOT NULL REFERENCES hypotheses(id) ON DELETE CASCADE,
  iteration     INTEGER NOT NULL CHECK (iteration >= 0),
  text          TEXT NOT NULL,
  status        TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hypothesis_observations_h ON hypothesis_observations(hypothesis_id, id);

-- Журналы процесса в store (k5842): источник правды - эти таблицы, tasks/*.md|jsonl - только
-- рендер для git и людей. Имена колонок - поля рендера, поэтому строка журнала восстанавливается
-- один в один; append-only, как и сами журналы.
CREATE TABLE IF NOT EXISTS iterations (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  iteration TEXT,
  card      TEXT NOT NULL,
  date      TEXT NOT NULL,
  t_code    TEXT NOT NULL,
  t_review  TEXT NOT NULL,
  rounds    TEXT NOT NULL,
  gates     TEXT NOT NULL,
  flakes    TEXT NOT NULL,
  files     TEXT NOT NULL,
  tree      TEXT NOT NULL,
  outcome   TEXT NOT NULL,
  note      TEXT NOT NULL DEFAULT '',
  model     TEXT,
  kind      TEXT,
  ts        TEXT NOT NULL,
  -- k5891: происхождение строки - замер (measured), ручной ввод (manual) или
  -- опровергнутая ручная строка до k5891 (unreliable: числа заменены «нет данных»).
  source    TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('measured','manual','unreliable'))
);
CREATE INDEX IF NOT EXISTS idx_iterations_number ON iterations(iteration);

CREATE TABLE IF NOT EXISTS retros (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  iteration TEXT NOT NULL,
  card      TEXT NOT NULL,
  lesson    TEXT NOT NULL,
  ts        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_retros_iteration ON retros(iteration);

-- theories - реестр теорий: журнал «последняя строка по id побеждает», payload_json хранит
-- запись целиком (tasks/theories.jsonl рендерится из неё без потерь).
CREATE TABLE IF NOT EXISTS theories (
  seq          INTEGER PRIMARY KEY AUTOINCREMENT,
  id           TEXT NOT NULL,
  at           TEXT NOT NULL,
  card         TEXT,
  agent        TEXT,
  status       TEXT NOT NULL,
  evidence     TEXT NOT NULL DEFAULT '',
  path         TEXT,
  observed     TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_theories_id ON theories(id, seq);

-- experiment_journal - журнал петли экспериментов (tasks/experiments.jsonl). Это не A/B-таблица
-- experiments выше: у той пре-регистрация, у журнала - решение по правилу, одно на эксперимент.
CREATE TABLE IF NOT EXISTS experiment_journal (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  id         TEXT NOT NULL UNIQUE,
  rule_id    TEXT NOT NULL,
  decision   TEXT NOT NULL CHECK (decision IN ('adopt','revert','extend','set_aside')),
  effect_pct REAL,
  ci_json    TEXT,
  n_cards    INTEGER NOT NULL DEFAULT 0,
  n_events   INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  stopped_at TEXT,
  reason     TEXT NOT NULL DEFAULT ''
);

-- Брифы карточек (k5868): бриф живёт в store, а не в tmp-файле. Версии не перезаписываются:
-- текущая - максимальная version карточки, hash (sha256 текста) отличает версии между собой,
-- agent - для кого написан бриф (NULL - общий бриф карточки).
CREATE TABLE IF NOT EXISTS briefs (
  id         TEXT PRIMARY KEY,
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  agent      TEXT,
  version    INTEGER NOT NULL CHECK (version >= 1),
  text       TEXT NOT NULL,
  hash       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (card_id, version)
);

-- Инжект-правила брифа (k5902): рантайм-источник правил вместо scripts/inject-template.md.
-- status: active (идёт в бриф), paused (вытеснена/исключена бюджетом k5895), archived (мертва).
-- condition_json - условия применимости: { role?, type?, tags?, files?, error? }.
CREATE TABLE IF NOT EXISTS inject_rules (
  id             TEXT PRIMARY KEY,
  text           TEXT NOT NULL,
  condition_json TEXT NOT NULL DEFAULT '{}',
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  evidence       TEXT NOT NULL DEFAULT '',
  score          REAL NOT NULL DEFAULT 0,
  reason         TEXT NOT NULL DEFAULT '',
  core           INTEGER NOT NULL DEFAULT 0 CHECK (core IN (0,1)),
  included_at    TEXT,
  effect_at      TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inject_rules_status ON inject_rules(status);

-- Сигналы процесса (k5893, §14.1/§15): сервис сам копит наблюдения с числами из
-- событий, человек их не вводит. Одно наблюдение на сигнал и bucket (час): повтор
-- прохода идемпотентен. evidence_json - id событий, из которых получены числа
-- (наблюдение проверяемо), detail_json - разбивка (правила guard, причины и т.п.).
CREATE TABLE IF NOT EXISTS signal_observations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  signal        TEXT NOT NULL,
  bucket        TEXT NOT NULL,
  window_from   TEXT NOT NULL,
  window_to     TEXT NOT NULL,
  n             INTEGER NOT NULL CHECK (n >= 0),
  value         REAL,
  share         REAL,
  trend         TEXT CHECK (trend IS NULL OR trend IN ('up','down','flat')),
  unit          TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '[]',
  detail_json   TEXT NOT NULL DEFAULT '{}',
  repeatable    INTEGER NOT NULL DEFAULT 0 CHECK (repeatable IN (0,1)),
  created_at    TEXT NOT NULL,
  UNIQUE (signal, bucket)
);
CREATE INDEX IF NOT EXISTS idx_signal_observations_signal ON signal_observations(signal, window_to);

-- Кандидат улучшения: сигнал перешагнул порог повторяемости. Открытый кандидат
-- на сигнал один (частичный уникальный индекс); закрытие - статусом, не удалением.
CREATE TABLE IF NOT EXISTS signal_candidates (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  signal         TEXT NOT NULL,
  observation_id INTEGER NOT NULL REFERENCES signal_observations(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  value          REAL,
  n              INTEGER NOT NULL,
  threshold      REAL,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','closed')),
  evidence_json  TEXT NOT NULL DEFAULT '[]',
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_signal_candidates_open ON signal_candidates(signal) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_signal_candidates_status ON signal_candidates(status, created_at);

-- Отметка прохода сбора по bucket: тик не пересчитывает окно дважды за час,
-- даже если сигналов в окне не было (иначе пустой журнал сканировался бы каждую минуту).
CREATE TABLE IF NOT EXISTS signal_runs (
  bucket TEXT PRIMARY KEY,
  ran_at TEXT NOT NULL
);

-- Жизненный цикл улучшения (k5894, §15.6): у кандидата РОВНО один путь (инжект /
-- карточка / практика), пре-регистрированные метрика и окно замера, дата включения и
-- эпитафия при архиве. Кандидата открывает сервис из сигнала (signal_candidates), а не
-- человек; путь выбирает оркестратор/владелец в окне openWindow. После окна эффект
-- сравнивается «до/после» по наблюдениям сигнала: подтверждённый остаётся, неэффективный
-- и просроченный автоматически уходит в архив с эпитафией - без пути/эффекта/даты никто
-- не висит. Один живой (open/active) кандидат на сигнал - частичный уникальный индекс.
CREATE TABLE IF NOT EXISTS improvement_candidates (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  signal              TEXT NOT NULL,
  signal_candidate_id INTEGER REFERENCES signal_candidates(id) ON DELETE SET NULL,
  title               TEXT NOT NULL,
  metric              TEXT NOT NULL,
  direction           TEXT NOT NULL DEFAULT 'down' CHECK (direction IN ('up','down')),
  unit                TEXT NOT NULL DEFAULT '',
  baseline_from       TEXT,
  baseline_to         TEXT,
  window_from         TEXT,
  window_to           TEXT,
  path                TEXT CHECK (path IS NULL OR path IN ('inject','card','practice')),
  path_ref            TEXT,
  status              TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','active','confirmed','reverted','archived')),
  activated_at        TEXT,
  decided_at          TEXT,
  evidence_json       TEXT NOT NULL DEFAULT '[]',
  effect_json         TEXT NOT NULL DEFAULT '{}',
  epitaph             TEXT,
  archived_at         TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_improvement_candidates_live ON improvement_candidates(signal) WHERE status IN ('open','active');
CREATE INDEX IF NOT EXISTS idx_improvement_candidates_status ON improvement_candidates(status, window_to);
CREATE INDEX IF NOT EXISTS idx_improvement_candidates_path ON improvement_candidates(path) WHERE path IS NOT NULL;

-- k5935: временная недоступность моделей/провайдеров пула по лимитам провайдера.
-- provider + model (NULL = весь провайдер, аккаунтный/провайдерский лимит).
-- until - когда окно истекает; state unavailable|probing|ok; streak - ступень лестницы.
CREATE TABLE IF NOT EXISTS model_availability (
  provider          TEXT NOT NULL,
  model             TEXT,
  state             TEXT NOT NULL DEFAULT 'unavailable'
                    CHECK (state IN ('unavailable','probing','ok')),
  window_kind       TEXT
                    CHECK (window_kind IS NULL OR window_kind IN ('minute','5min','hour','5hour','day','week','month','custom')),
  until             TEXT,
  reason            TEXT NOT NULL DEFAULT '',
  detail            TEXT NOT NULL DEFAULT '',
  source            TEXT NOT NULL DEFAULT 'auto'
                    CHECK (source IN ('auto','probe','owner','orchestrator')),
  evidence_json     TEXT NOT NULL DEFAULT '{}',
  streak            INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  last_probe_at     TEXT,
  last_probe_result TEXT,
  last_probe_detail TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  CHECK (model IS NULL OR length(model) > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_model_availability_provider
  ON model_availability(provider) WHERE model IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_model_availability_model
  ON model_availability(provider, model) WHERE model IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_model_availability_until
  ON model_availability(until) WHERE until IS NOT NULL;

-- История сбоев и проб моделей (k5935): append-only, хранится 60 дней.
CREATE TABLE IF NOT EXISTS model_availability_history (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  provider     TEXT NOT NULL,
  model        TEXT,
  ts           TEXT NOT NULL,
  event        TEXT NOT NULL CHECK (event IN ('failure','probe_fail','probe_ok','recovered')),
  window_kind  TEXT,
  until        TEXT,
  reason       TEXT NOT NULL DEFAULT '',
  detail       TEXT NOT NULL DEFAULT '',
  source       TEXT NOT NULL DEFAULT 'auto',
  result       TEXT,
  evidence_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_model_availability_history_subject
  ON model_availability_history(provider, model, ts);
CREATE INDEX IF NOT EXISTS idx_model_availability_history_ts
  ON model_availability_history(ts);

-- k5970: автоматический сбор фактов сессии DSH без участия агента. Строка - одна
-- дочерняя сессия субагента: кто это (agent/card/model) и накопленные к последнему
-- контрольному замеру счётчики (tokens/tool_calls/retries/rounds, этапы) плюс
-- last_seq последнего обработанного события. Нужна для восстановления после
-- рестарта плагина: новая сессия-подписчик продолжает тот же замер, не теряя
-- привязку session->agent и уже собранные числа. Не источник правды замера -
-- замер (measurements) остаётся им; здесь только чекпойнт потока.
CREATE TABLE IF NOT EXISTS session_telemetry (
  session_id     TEXT PRIMARY KEY,
  agent          TEXT,
  card_id        TEXT,
  measurement_id INTEGER,
  model          TEXT,
  last_seq       INTEGER,
  tokens_in      INTEGER NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
  tokens_out     INTEGER NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
  tool_calls     INTEGER NOT NULL DEFAULT 0 CHECK (tool_calls >= 0),
  retries        INTEGER NOT NULL DEFAULT 0 CHECK (retries >= 0),
  rounds         INTEGER NOT NULL DEFAULT 0 CHECK (rounds >= 0),
  stages_json    TEXT NOT NULL DEFAULT '[]',
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_telemetry_agent ON session_telemetry(agent);
-- k6002: durable-очередь автозакрытия Done-итераций. Тик только ставит строку (card_id,
-- done_at - ключ идемпотентности), а тяжёлую работу (git-скан, guard, запись итерации)
-- делает отдельный worker-процесс под lease. status: pending|running|done|blocked|failed;
-- attempts считает выдачи задания, next_attempt_at - backoff после сбоя, lease_until -
-- срок захвата (просроченный running возвращается в pending), last_error - причина
-- последнего сбоя/блокировки (ограничена 4000 символами при записи).
CREATE TABLE IF NOT EXISTS auto_iteration_queue (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id         TEXT NOT NULL,
  done_at         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','running','done','blocked','failed')),
  attempts        INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT,
  lease_until     TEXT,
  worker_id       TEXT,
  last_error      TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  UNIQUE (card_id, done_at)
);
CREATE INDEX IF NOT EXISTS idx_auto_iteration_queue_due
  ON auto_iteration_queue(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_auto_iteration_queue_lease
  ON auto_iteration_queue(status, lease_until);
