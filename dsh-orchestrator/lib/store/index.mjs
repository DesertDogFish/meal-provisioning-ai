// Публичный фасад хранилища оркестратора (k4636): наружу отдаются только репозитории.
// Соединение SQLite не покидает scripts/lib/store/ - слой можно заменить на HTTP/MCP.
import { createReceiptsRepository, nowIso, openDatabase, resolveDbPath, withTransaction } from './db.mjs';
import { createCardsRepository, createColumnsRepository, createReleasesRepository } from './cards.mjs';
import { createEventsRepository } from './events.mjs';
import { createAgentsRepository } from './agents.mjs';
import { createMeasurementsRepository } from './measurements.mjs';
import { createNotificationsRepository } from './notifications.mjs';
import { createHypothesesRepository } from './hypotheses.mjs';
import { createCiStatusRepository } from './ci-status.mjs';
import { createSettingsRepository } from './settings.mjs';

// Проверка непустой строки без trim: хвостовые переводы строк в lesson - часть рендера журнала.
const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};
const cell = (value) => String(value ?? '');

// --- журналы процесса (k5842): источник правды - store, tasks/*.md|jsonl - только рендер ---
// Репозитории append-only; render собирает файл из строк store, повтор идемпотентен (тест).

/** Строка tasks/metrics-log.md в формате живого журнала. */
export function renderMetricRow(row) {
  return `| ${row.date} | ${row.card} | ${row.tCode} | ${row.tReview} | ${row.rounds} | ${row.gates} | ${row.flakes} | ${row.files} | ${row.tree} | ${row.outcome} | ${row.note} |`;
}

const toIteration = (row) => (row ? {
  id: Number(row.id), iteration: row.iteration, card: row.card, date: row.date,
  tCode: row.t_code, tReview: row.t_review, rounds: row.rounds, gates: row.gates,
  flakes: row.flakes, files: row.files, tree: row.tree, outcome: row.outcome,
  note: row.note, model: row.model, kind: row.kind, ts: row.ts,
} : null);

/** Метрики итераций: одна строка - одна итерация (iteration у прямой записи metric.mjs пустая). */
export function createIterationsRepository(db) {
  const insertStmt = db.prepare(
    'INSERT INTO iterations (iteration, card, date, t_code, t_review, rounds, gates, flakes, files, tree, outcome, note, model, kind, ts) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const getStmt = db.prepare('SELECT * FROM iterations WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM iterations ORDER BY id');
  const removeStmt = db.prepare('DELETE FROM iterations WHERE iteration = ?');
  return {
    add(entry = {}) {
      const result = insertStmt.run(
        entry.iteration == null ? null : String(entry.iteration),
        requireText(entry.card, 'iterations.card'), requireText(entry.date, 'iterations.date'),
        cell(entry.tCode), cell(entry.tReview), cell(entry.rounds), cell(entry.gates), cell(entry.flakes),
        cell(entry.files), cell(entry.tree), cell(entry.outcome), cell(entry.note),
        entry.model || null, entry.kind || null, entry.ts ?? nowIso(),
      );
      return toIteration(getStmt.get(result.lastInsertRowid));
    },
    list: () => listStmt.all().map(toIteration),
    /** Откат незакрытой итерации: её строки не должны пережить красный guard. */
    removeByIteration: (iteration) => removeStmt.run(String(iteration)).changes,
    render: () => {
      const rows = listStmt.all().map(toIteration);
      return rows.map(renderMetricRow).join('\n') + (rows.length ? '\n' : '');
    },
  };
}

/** Запись tasks/retro-log.md: заголовок итерации и её урок. */
export function renderRetroEntry(entry) {
  return `\n## Итерация ${entry.iteration} · ${entry.card}\nСнято: ${entry.ts}\n\n${entry.lesson}`;
}

const toRetro = (row) => (row
  ? { id: Number(row.id), iteration: row.iteration, card: row.card, lesson: row.lesson, ts: row.ts }
  : null);

/** Мини-ретро итерации: lesson - тело записи вместе с пометками «без H», этапов и фидбека. */
export function createRetrosRepository(db) {
  const insertStmt = db.prepare('INSERT INTO retros (iteration, card, lesson, ts) VALUES (?, ?, ?, ?)');
  const getStmt = db.prepare('SELECT * FROM retros WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM retros ORDER BY id');
  const removeStmt = db.prepare('DELETE FROM retros WHERE iteration = ?');
  return {
    add(entry = {}) {
      const result = insertStmt.run(
        requireText(entry.iteration, 'retros.iteration'), requireText(entry.card, 'retros.card'),
        requireText(entry.lesson, 'retros.lesson'), entry.ts ?? nowIso(),
      );
      return toRetro(getStmt.get(result.lastInsertRowid));
    },
    list: () => listStmt.all().map(toRetro),
    removeByIteration: (iteration) => removeStmt.run(String(iteration)).changes,
    render: () => listStmt.all().map(toRetro).map(renderRetroEntry).join(''),
  };
}

const toTheory = (row) => (row ? {
  seq: Number(row.seq), id: row.id, at: row.at, card: row.card, agent: row.agent,
  status: row.status, evidence: row.evidence, path: row.path, observed: row.observed,
  payload: JSON.parse(row.payload_json),
} : null);

/**
 * Реестр теорий - журнал: истина о теории - её последняя строка, старые не удаляются.
 * payload_json хранит запись целиком, поэтому tasks/theories.jsonl восстанавливается без потерь.
 */
export function createTheoriesRepository(db) {
  const insertStmt = db.prepare(
    'INSERT INTO theories (id, at, card, agent, status, evidence, path, observed, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const listStmt = db.prepare('SELECT * FROM theories ORDER BY seq');
  const latestStmt = db.prepare(
    'SELECT t.* FROM theories t JOIN (SELECT id, MAX(seq) AS seq FROM theories GROUP BY id) m ON m.seq = t.seq ORDER BY t.seq',
  );
  return {
    add(record) {
      if (record === null || typeof record !== 'object' || Array.isArray(record)) {
        throw new TypeError('theories: запись должна быть объектом');
      }
      insertStmt.run(
        requireText(record.id, 'theories.id'), requireText(record.at, 'theories.at'),
        record.card ?? null, record.agent ?? null, requireText(record.status, 'theories.status'),
        cell(record.evidence), record.path ?? null, cell(record.observed), JSON.stringify(record),
      );
    },
    list: () => listStmt.all().map(toTheory),
    latest: () => latestStmt.all().map(toTheory),
    render: () => {
      const rows = listStmt.all();
      return rows.map((row) => row.payload_json).join('\n') + (rows.length ? '\n' : '');
    },
  };
}

/** Порядок полей строки tasks/experiments.jsonl: стабильный дифф и предсказуемый JSON. */
const EXPERIMENT_JOURNAL_FIELDS = Object.freeze([
  'id', 'ruleId', 'decision', 'effectPct', 'ci', 'nCards', 'nEvents', 'startedAt', 'stoppedAt', 'reason',
]);
const EXPERIMENT_DECISIONS = Object.freeze(['adopt', 'revert', 'extend', 'set_aside']);

export function renderExperimentJournalEntry(entry) {
  return JSON.stringify(Object.fromEntries(EXPERIMENT_JOURNAL_FIELDS.map((key) => [key, entry[key]])));
}

const toExperimentJournalEntry = (row) => (row ? {
  id: row.id, ruleId: row.rule_id, decision: row.decision, effectPct: row.effect_pct,
  ci: row.ci_json === null ? null : JSON.parse(row.ci_json), nCards: Number(row.n_cards),
  nEvents: Number(row.n_events), startedAt: row.started_at, stoppedAt: row.stopped_at, reason: row.reason,
} : null);

/** Журнал петли экспериментов: одно решение на эксперимент, повтор id отклоняется. */
export function createExperimentJournalRepository(db) {
  const insertStmt = db.prepare(
    'INSERT INTO experiment_journal (id, rule_id, decision, effect_pct, ci_json, n_cards, n_events, started_at, stopped_at, reason) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const getStmt = db.prepare('SELECT * FROM experiment_journal WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM experiment_journal ORDER BY seq');
  return {
    add(entry = {}) {
      const id = requireText(entry.id, 'experiment_journal.id');
      if (getStmt.get(id)) throw new TypeError('experiment_journal.id: «' + id + '» уже записан - одно решение на эксперимент');
      if (!EXPERIMENT_DECISIONS.includes(entry.decision)) {
        throw new TypeError('experiment_journal.decision: одно из ' + EXPERIMENT_DECISIONS.join('|'));
      }
      const ci = entry.ci ?? null;
      if (ci !== null && (!Array.isArray(ci) || ci.length !== 2 || !ci.every((v) => typeof v === 'number' && Number.isFinite(v)))) {
        throw new TypeError('experiment_journal.ci: [low, high] из двух чисел или null');
      }
      if (entry.effectPct != null && !Number.isFinite(entry.effectPct)) {
        throw new TypeError('experiment_journal.effectPct: конечное число или null');
      }
      const nCards = entry.nCards ?? 0;
      const nEvents = entry.nEvents ?? 0;
      if (!Number.isInteger(nCards) || nCards < 0) throw new TypeError('experiment_journal.nCards: целое >= 0');
      if (!Number.isInteger(nEvents) || nEvents < 0) throw new TypeError('experiment_journal.nEvents: целое >= 0');
      insertStmt.run(
        id, requireText(entry.ruleId, 'experiment_journal.ruleId'), entry.decision, entry.effectPct ?? null,
        ci === null ? null : JSON.stringify(ci), nCards, nEvents,
        requireText(entry.startedAt, 'experiment_journal.startedAt'), entry.stoppedAt ?? null, cell(entry.reason),
      );
      return toExperimentJournalEntry(getStmt.get(id));
    },
    get: (id) => toExperimentJournalEntry(getStmt.get(id)),
    list: () => listStmt.all().map(toExperimentJournalEntry),
    render: () => {
      const rows = listStmt.all().map(toExperimentJournalEntry);
      return rows.map(renderExperimentJournalEntry).join('\n') + (rows.length ? '\n' : '');
    },
  };
}

/** Открыть хранилище в файле (по умолчанию .dsh/orchestrator.db проекта) и собрать репозитории. */
export function openStore({ file = '', root } = {}) {
  const dbFile = resolveDbPath({ root, file });
  const db = openDatabase({ file: dbFile });
  let closed = false;
  return {
    file: dbFile,
    columns: createColumnsRepository(db),
    cards: createCardsRepository(db),
    releases: createReleasesRepository(db),
    events: createEventsRepository(db),
    agents: createAgentsRepository(db),
    measurements: createMeasurementsRepository(db),
    notifications: createNotificationsRepository(db),
    hypotheses: createHypothesesRepository(db),
    ciStatus: createCiStatusRepository(db),
    settings: createSettingsRepository(db),
    journals: {
      iterations: createIterationsRepository(db),
      retros: createRetrosRepository(db),
      theories: createTheoriesRepository(db),
      experiments: createExperimentJournalRepository(db),
    },
    // Идемпотентность мутаций (P18, §6.4): тула берёт receipts.once вместо своей транзакции.
    receipts: createReceiptsRepository(db),
    transaction: (fn) => withTransaction(db, fn),
    close() {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}
