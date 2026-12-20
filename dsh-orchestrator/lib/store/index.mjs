// Публичный фасад хранилища оркестратора (k4636): наружу отдаются только репозитории.
// Соединение SQLite не покидает scripts/lib/store/ - слой можно заменить на HTTP/MCP.
import { createHash, randomUUID } from 'node:crypto';

import { createReceiptsRepository, nowIso, openDatabase, resolveDbPath, withTransaction } from './db.mjs';
import { createCardsRepository, createColumnsRepository } from './cards.mjs';
import { createReleasesRepository } from './releases.mjs';
import { createEventsRepository } from './events.mjs';
import { createAgentsRepository } from './agents.mjs';
import { createAgentLiveRepository } from './agent-live.mjs';
import { createModelAvailabilityRepository } from './model-availability.mjs';
import { createMeasurementsRepository } from './measurements.mjs';
import { createSessionTelemetryRepository } from './session-telemetry.mjs';
import { createNotificationsRepository } from './notifications.mjs';
import { createHypothesesRepository } from './hypotheses.mjs';
import { createCiStatusRepository } from './ci-status.mjs';
import { createAutoIterationQueueRepository } from './auto-iteration-queue.mjs';
import { createSettingsRepository } from './settings.mjs';
import { createInjectsRepository } from './injects.mjs';
import { createMetricsRepository } from './metrics.mjs';

import { createSignalsRepository } from './signals.mjs';
import { createImprovementsRepository } from './improvements.mjs';


// Проверка непустой строки без trim: хвостовые переводы строк в lesson - часть рендера журнала.
const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};
const cell = (value) => String(value ?? '');

/** id журнальной строки: INTEGER PRIMARY KEY, поэтому строго целое > 0. */
const requireRowId = (value, name) => {
  const id = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isInteger(id) || id <= 0) throw new TypeError(name + ': целый id > 0');
  return id;
};

/** Необязательная текстовая колонка журнала: пустая строка - это null, а не «». */
const optionalRowText = (value, name) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new TypeError(name + ': строка или null');
  return value || null;
};

/** Происхождение строки метрики: CHECK схемы повторяется здесь понятной ошибкой. */
const metricSource = (value) => {
  const source = value ?? 'manual';
  if (!['measured', 'manual', 'unreliable'].includes(source)) {
    throw new TypeError('iterations.source: одно из measured|manual|unreliable');
  }
  return source;
};

// --- журналы процесса (k5842): источник правды - store, tasks/*.md|jsonl - только рендер ---
// Репозитории append-only; render собирает файл из строк store, повтор идемпотентен (тест).

/** Строка tasks/metrics-log.md в формате живого журнала; недостоверные помечены в note. */
export function renderMetricRow(row) {
  const note = row.source === 'unreliable' && !String(row.note ?? '').includes('[недостоверно')
    ? String(row.note ?? '').trim() + ' [недостоверно: ручной ввод]'
    : row.note;
  return `| ${row.date} | ${row.card} | ${row.tCode} | ${row.tReview} | ${row.rounds} | ${row.gates} | ${row.flakes} | ${row.files} | ${row.tree} | ${row.outcome} | ${note} |`;
}

/** Поля строки iterations, которые можно менять по id (k5906): те же, что пишет add. */
export const ITERATION_FIELDS = Object.freeze([
  'iteration', 'card', 'date', 'tCode', 'tReview', 'rounds', 'gates', 'flakes', 'files',
  'tree', 'outcome', 'note', 'model', 'kind', 'ts', 'source',
]);

const toIteration = (row) => (row ? {
  id: Number(row.id), iteration: row.iteration, card: row.card, date: row.date,
  tCode: row.t_code, tReview: row.t_review, rounds: row.rounds, gates: row.gates,
  flakes: row.flakes, files: row.files, tree: row.tree, outcome: row.outcome,
  note: row.note, model: row.model, kind: row.kind, ts: row.ts,
  source: row.source ?? 'manual', unreliable: (row.source ?? 'manual') === 'unreliable',
} : null);

/** Метрики итераций: одна строка - одна итерация (iteration у прямой записи metric.mjs пустая). */
export function createIterationsRepository(db) {
  const insertStmt = db.prepare(
    'INSERT INTO iterations (iteration, card, date, t_code, t_review, rounds, gates, flakes, files, tree, outcome, note, model, kind, ts, source) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const getStmt = db.prepare('SELECT * FROM iterations WHERE id = ?');
  // Хронология, а не порядок вставки: импорт истории дописывает старые строки после новых,
  // а читатели берут последние N - по id они получили бы древние.
  const listStmt = db.prepare('SELECT * FROM iterations ORDER BY date, ts, id');
  // k6015: чтение журнала одной карточки - фильтр в SQL, а не материализация всей таблицы.
  const listByCardStmt = db.prepare('SELECT * FROM iterations WHERE card = ? ORDER BY date, ts, id');
  const removeStmt = db.prepare('DELETE FROM iterations WHERE iteration = ?');
  // k5906: правка/удаление одной строки по id - ключ строки, а не пара card+date.
  const updateStmt = db.prepare(
    'UPDATE iterations SET iteration = ?, card = ?, date = ?, t_code = ?, t_review = ?, rounds = ?, gates = ?, flakes = ?, files = ?, tree = ?, outcome = ?, note = ?, model = ?, kind = ?, ts = ?, source = ? WHERE id = ?',
  );
  const removeByIdStmt = db.prepare('DELETE FROM iterations WHERE id = ?');
  const insert = (entry) => insertStmt.run(
    entry.iteration == null ? null : String(entry.iteration),
    requireText(entry.card, 'iterations.card'), requireText(entry.date, 'iterations.date'),
    cell(entry.tCode), cell(entry.tReview), cell(entry.rounds), cell(entry.gates), cell(entry.flakes),
    cell(entry.files), cell(entry.tree), cell(entry.outcome), cell(entry.note),
    entry.model || null, entry.kind || null, entry.ts ?? nowIso(),
    ['measured', 'manual', 'unreliable'].includes(entry.source) ? entry.source : 'manual',
  );
  return {
    add(entry = {}) {
      return toIteration(getStmt.get(insert(entry).lastInsertRowid));
    },
    /** Строки журнала по возрастанию даты; card - только строки этой карточки (k6015). */
    list: ({ card } = {}) => (card === undefined ? listStmt.all() : listByCardStmt.all(card)).map(toIteration),
    /** Одна строка по id или null (k5906). */
    get: (id) => toIteration(getStmt.get(requireRowId(id, 'iterations.id'))),
    /** Откат незакрытой итерации: её строки не должны пережить красный guard. */
    removeByIteration: (iteration) => removeStmt.run(String(iteration)).changes,
    /**
     * Исправление строки по id (k5906): patch - только поля, которые пишет add.
     * Строки нет - null; неизвестное поле или мусор - TypeError до записи.
     */
    update(id, patch = {}) {
      const key = requireRowId(id, 'iterations.id');
      const current = toIteration(getStmt.get(key));
      if (!current) return null;
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new TypeError('iterations.update: patch - объект');
      }
      for (const field of Object.keys(patch)) {
        if (!ITERATION_FIELDS.includes(field)) throw new TypeError('iterations.update: неизвестное поле «' + field + '»');
      }
      const next = { ...current, ...patch };
      updateStmt.run(
        next.iteration == null || next.iteration === '' ? null : String(next.iteration),
        requireText(next.card, 'iterations.card'), requireText(next.date, 'iterations.date'),
        cell(next.tCode), cell(next.tReview), cell(next.rounds), cell(next.gates), cell(next.flakes),
        cell(next.files), cell(next.tree), cell(next.outcome), cell(next.note),
        optionalRowText(next.model, 'iterations.model'), optionalRowText(next.kind, 'iterations.kind'),
        requireText(next.ts, 'iterations.ts'), metricSource(next.source), key,
      );
      return toIteration(getStmt.get(key));
    },
    /** Удаление строки по id (k5906): удалённая строка или null. */
    remove(id) {
      const key = requireRowId(id, 'iterations.id');
      const current = toIteration(getStmt.get(key));
      if (!current) return null;
      removeByIdStmt.run(key);
      return current;
    },
    render: () => {
      const rows = listStmt.all().map(toIteration);
      return rows.map(renderMetricRow).join('\n') + (rows.length ? '\n' : '');
    },
    /**
     * Импорт строк markdown-журнала (k5887): ключ идемпотентности - сама отрендеренная строка,
     * поэтому повтор не дублирует запись, а точные повторы файла импортируются столько раз,
     * сколько их было (мультимножество, не множество).
     * @returns {{imported: number, skipped: number, invalid: number}}
     */
    importRows(entries = []) {
      const known = new Map();
      for (const row of listStmt.all().map(toIteration)) {
        const text = renderMetricRow(row);
        known.set(text, (known.get(text) ?? 0) + 1);
      }
      const result = { imported: 0, skipped: 0, invalid: 0 };
      withTransaction(db, () => {
        for (const entry of entries) {
          if (!entry || typeof entry.card !== 'string' || !entry.card.trim()
            || typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date.trim())) {
            result.invalid += 1;
            continue;
          }
          const text = renderMetricRow(entry);
          const left = known.get(text) ?? 0;
          if (left > 0) {
            known.set(text, left - 1);
            result.skipped += 1;
            continue;
          }
          insert(entry);
          result.imported += 1;
        }
      });
      return result;
    },
  };
}

/** Запись tasks/retro-log.md: заголовок итерации и её урок. */
export function renderRetroEntry(entry) {
  // Исторические записи без штампа: строка «Снято» не выдумывается.
  return `\n## Итерация ${entry.iteration} · ${entry.card}\n`
    + (entry.ts ? `Снято: ${entry.ts}\n\n` : '') + entry.lesson;
}

const toRetro = (row) => (row
  ? { id: Number(row.id), iteration: row.iteration, card: row.card, lesson: row.lesson, ts: row.ts }
  : null);

/** Поля записи retros, которые можно менять по id (k5906). */
export const RETRO_FIELDS = Object.freeze(['iteration', 'card', 'lesson', 'ts']);

/** Мини-ретро итерации: lesson - тело записи вместе с пометками «без H», этапов и фидбека. */
export function createRetrosRepository(db) {
  const insertStmt = db.prepare('INSERT INTO retros (iteration, card, lesson, ts) VALUES (?, ?, ?, ?)');
  const getStmt = db.prepare('SELECT * FROM retros WHERE id = ?');
  // Хронология по штампу «Снято», id - добор при равном времени: импорт истории не встаёт в начало.
  const listStmt = db.prepare('SELECT * FROM retros ORDER BY ts, id');
  const removeStmt = db.prepare('DELETE FROM retros WHERE iteration = ?');
  const updateStmt = db.prepare('UPDATE retros SET iteration = ?, card = ?, lesson = ?, ts = ? WHERE id = ?');
  const removeByIdStmt = db.prepare('DELETE FROM retros WHERE id = ?');
  const insert = (entry) => insertStmt.run(
    requireText(entry.iteration, 'retros.iteration'), requireText(entry.card, 'retros.card'),
    requireText(entry.lesson, 'retros.lesson'), entry.ts ?? nowIso(),
  );
  return {
    add(entry = {}) {
      return toRetro(getStmt.get(insert(entry).lastInsertRowid));
    },
    list: () => listStmt.all().map(toRetro),
    /** Одна запись по id или null (k5906). */
    get: (id) => toRetro(getStmt.get(requireRowId(id, 'retros.id'))),
    removeByIteration: (iteration) => removeStmt.run(String(iteration)).changes,
    /** Исправление записи по id (k5906): только поля RETRO_FIELDS; нет записи - null. */
    update(id, patch = {}) {
      const key = requireRowId(id, 'retros.id');
      const current = toRetro(getStmt.get(key));
      if (!current) return null;
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new TypeError('retros.update: patch - объект');
      }
      for (const field of Object.keys(patch)) {
        if (!RETRO_FIELDS.includes(field)) throw new TypeError('retros.update: неизвестное поле «' + field + '»');
      }
      const next = { ...current, ...patch };
      updateStmt.run(
        requireText(next.iteration, 'retros.iteration'), requireText(next.card, 'retros.card'),
        requireText(next.lesson, 'retros.lesson'), requireText(next.ts, 'retros.ts'), key,
      );
      return toRetro(getStmt.get(key));
    },
    /** Удаление записи по id (k5906): удалённая запись или null. */
    remove(id) {
      const key = requireRowId(id, 'retros.id');
      const current = toRetro(getStmt.get(key));
      if (!current) return null;
      removeByIdStmt.run(key);
      return current;
    },
    render: () => listStmt.all().map(toRetro).map(renderRetroEntry).join(''),
    /**
     * Импорт записей markdown-журнала (k5887): ключ идемпотентности - итерация+карточка.
     * Расхождение тела при том же ключе считается конфликтом и не перезаписывает store.
     * @returns {{imported: number, skipped: number, invalid: number, conflicts: number}}
     */
    importEntries(entries = []) {
      const known = new Map(listStmt.all().map((row) => [String(row.iteration) + '\u0000' + String(row.card), row.lesson]));
      const result = { imported: 0, skipped: 0, invalid: 0, conflicts: 0 };
      withTransaction(db, () => {
        for (const entry of entries) {
          if (!entry || typeof entry.iteration !== 'string' || !entry.iteration.trim()
            || typeof entry.card !== 'string' || !entry.card.trim()
            || typeof entry.lesson !== 'string' || !entry.lesson.trim()) {
            result.invalid += 1;
            continue;
          }
          const key = entry.iteration.trim() + '\u0000' + entry.card.trim();
          if (known.has(key)) {
            result.skipped += 1;
            if (known.get(key) !== entry.lesson) result.conflicts += 1;
            continue;
          }
          insert({ iteration: entry.iteration.trim(), card: entry.card.trim(), lesson: entry.lesson, ts: entry.ts });
          known.set(key, entry.lesson);
          result.imported += 1;
        }
      });
      return result;
    },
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
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM theories');
  const latestStmt = db.prepare(
    'SELECT t.* FROM theories t JOIN (SELECT id, MAX(seq) AS seq FROM theories GROUP BY id) m ON m.seq = t.seq ORDER BY t.seq',
  );
  const insert = (record) => insertStmt.run(
    requireText(record.id, 'theories.id'), requireText(record.at, 'theories.at'),
    record.card ?? null, record.agent ?? null, requireText(record.status, 'theories.status'),
    cell(record.evidence), record.path ?? null, cell(record.observed), JSON.stringify(record),
  );
  return {
    count: () => Number(countStmt.get().n),
    add(record) {
      if (record === null || typeof record !== 'object' || Array.isArray(record)) {
        throw new TypeError('theories: запись должна быть объектом');
      }
      insert(record);
    },
    list: () => listStmt.all().map(toTheory),
    latest: () => latestStmt.all().map(toTheory),
    render: () => {
      const rows = listStmt.all();
      return rows.map((row) => row.payload_json).join('\n') + (rows.length ? '\n' : '');
    },
    /**
     * Импорт строк tasks/theories.jsonl (k5887): ключ идемпотентности - канонический JSON
     * записи. Это журнал, а не реестр: разные версии одной теории (T-0001 ждёт → подтверждена)
     * остаются обе, а точный повтор строки не дублируется.
     * @returns {{imported: number, skipped: number, invalid: number}}
     */
    importRows(records = []) {
      const known = new Map();
      for (const row of listStmt.all()) {
        const key = JSON.stringify(JSON.parse(row.payload_json));
        known.set(key, (known.get(key) ?? 0) + 1);
      }
      const result = { imported: 0, skipped: 0, invalid: 0 };
      withTransaction(db, () => {
        for (const record of records) {
          if (record === null || typeof record !== 'object' || Array.isArray(record)
            || typeof record.id !== 'string' || !record.id.trim()
            || typeof record.at !== 'string' || !record.at.trim()
            || typeof record.status !== 'string' || !record.status.trim()) {
            result.invalid += 1;
            continue;
          }
          const key = JSON.stringify(record);
          const left = known.get(key) ?? 0;
          if (left > 0) {
            known.set(key, left - 1);
            result.skipped += 1;
            continue;
          }
          insert(record);
          result.imported += 1;
        }
      });
      return result;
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

// --- вердикты ревью (k5840): журнал review_verdict - единственный реестр approve/block ---
// Строка tasks/reviews.jsonl - рендер события. Поля файла, которых нет в контракте O.2
// (minutes, reviewDir, treeHash, tests), едут в payload: рендер и t-review без них теряли бы данные.

/** Вердикт файла -> канонический вердикт O.2: block и reject - один отказ. */
const REVIEW_VERDICT_TO_O2 = Object.freeze({ approve: 'approve', block: 'reject', reject: 'reject' });
/** Обратно для рендера: журнал хранит O.2, файл и его потребители знают approve/block. */
const O2_VERDICT_TO_FILE = Object.freeze({ approve: 'approve', reject: 'block' });
/** Поля строки файла: остальные сохраняются в payload как метаданные ревью. */
const REVIEW_ROW_FIELDS = Object.freeze(['at', 'card', 'reviewer', 'verdict', 'notes', 'commit']);
/** Поля payload события: остальное - метаданные строки файла. */
const REVIEW_PAYLOAD_FIELDS = Object.freeze(['verdict', 'commitRef', 'notes', 'card']);

/**
 * Строка reviews.jsonl -> данные события review_verdict.
 * Обязательны card, commit и verdict (approve|block|reject); at - время вердикта.
 * null - строка неполная: импорт её считает и не пишет.
 */
export function reviewRowToEvent(row = {}) {
  const card = typeof row.card === 'string' ? row.card.trim() : '';
  const commit = typeof row.commit === 'string' ? row.commit.trim() : '';
  const verdict = REVIEW_VERDICT_TO_O2[String(row.verdict ?? '').trim()];
  if (!card || !commit || !verdict) return null;
  const payload = { verdict, commitRef: commit };
  if (typeof row.notes === 'string' && row.notes.trim()) payload.notes = row.notes;
  for (const [key, value] of Object.entries(row)) {
    if (!REVIEW_ROW_FIELDS.includes(key)) payload[key] = value;
  }
  const ts = typeof row.at === 'string' && !Number.isNaN(Date.parse(row.at)) ? row.at : undefined;
  return { ts, card, agent: typeof row.reviewer === 'string' && row.reviewer.trim() ? row.reviewer : null, payload };
}

/** Событие review_verdict -> строка в форме прежнего reviews.jsonl. */
function toReviewRow(event) {
  const payload = event.payload ?? {};
  const row = {
    at: event.ts,
    card: event.cardId ?? payload.card ?? '',
    reviewer: event.agent ?? '',
    verdict: O2_VERDICT_TO_FILE[payload.verdict] ?? payload.verdict,
    notes: payload.notes ?? '',
    commit: payload.commitRef ?? '',
  };
  for (const [key, value] of Object.entries(payload)) {
    if (!REVIEW_PAYLOAD_FIELDS.includes(key)) row[key] = value;
  }
  return row;
}

const reviewKey = (card, commit, verdict) => [card ?? '', commit ?? '', verdict ?? ''].join('\u0000');

/**
 * Вердикты ревью в журнале событий. list отдаёт строки в форме файла (потребители
 * переходят на них без правки разбора), approved - единственная проверка spawn-guard,
 * importRows переносит файл в store идемпотентно, render собирает архив обратно.
 *
 * correct/remove (k6009) - адресная правка ошибочного вердикта по id события: строка
 * меняется в store, а событие аудита review_row_changed (before/after) пишется той же
 * транзакцией. Править можно только события kind=review_verdict: чужой журнал не наш.
 */
export function createReviewsRepository(db, events = null) {
  const allStmt = db.prepare("SELECT * FROM events WHERE kind = 'review_verdict' ORDER BY ts, id");
  const byCardStmt = db.prepare(
    "SELECT * FROM events WHERE kind = 'review_verdict' AND (card_id = ? OR json_extract(payload_json, '$.card') = ?) ORDER BY ts, id",
  );
  const byIdStmt = db.prepare('SELECT * FROM events WHERE id = ?');
  const updatePayloadStmt = db.prepare('UPDATE events SET payload_json = ? WHERE id = ?');
  const deleteStmt = db.prepare('DELETE FROM events WHERE id = ?');
  const cardStmt = db.prepare('SELECT 1 FROM cards WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO events (ts, kind, card_id, agent, actor, rules_version, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  // Строка журнала -> событие в форме events.list: репозиторий ревью читает только эти поля.
  const toEvent = (row) => ({
    id: Number(row.id),
    ts: row.ts, cardId: row.card_id, agent: row.agent,
    payload: row.payload_json === null ? null : JSON.parse(row.payload_json),
  });
  /** payload события объектом: у вердикта это поля вердикта, у мусора - пустой объект. */
  const rowPayload = (row) => {
    const payload = row.payload_json === null ? null : JSON.parse(row.payload_json);
    return payload !== null && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  };
  /** Строка вердикта в форме файла: before/after аудита не теряют метаданные ревью. */
  const rowAsReview = (row) => toReviewRow({
    ts: row.ts, cardId: row.card_id, agent: row.agent, payload: rowPayload(row),
  });
  /**
   * Событие вердикта по id: отсутствие - null, чужой вид события - отказ.
   * Править можно только вердикты ревью: остальные события журнала - не наш журнал.
   */
  const verdictRow = (eventId) => {
    const id = requireRowId(eventId, 'reviews.eventId');
    const row = byIdStmt.get(id);
    if (!row) return null;
    if (row.kind !== 'review_verdict') {
      throw new TypeError('reviews.eventId: событие #' + id + ' - не вердикт ревью (kind=' + row.kind + ')');
    }
    return row;
  };
  /**
   * Событие аудита правки: card_id ставится, только если карточка ещё есть в доске
   * (FK), иначе id карточки остаётся в payload.card - как у importRows.
   */
  const writeAudit = (row, action, before, after, actor) => {
    if (typeof events?.append !== 'function') {
      throw new TypeError('reviews: журнал событий не подключён - правка без аудита не пишется');
    }
    const card = row.card_id ?? rowPayload(row).card ?? null;
    // payload.card в контракте O.2 - строка или null: число из старой строки приводим к тексту.
    const cardText = card === null || card === undefined ? null : String(card);
    const cardExists = cardText !== null && Boolean(cardStmt.get(cardText));
    return events.append({
      kind: 'review_row_changed',
      cardId: cardExists ? cardText : null,
      actor,
      payload: { reviewEventId: Number(row.id), card: cardText, action, before, after },
    });
  };
  /**
   * eventIds: true - строка получает eventId (адрес для correct/remove); по умолчанию
   * список в форме файла, как его читают guard и рендер.
   */
  const list = ({ card, eventIds = false } = {}) => (card ? byCardStmt.all(card, card) : allStmt.all())
    .map(toEvent)
    .map((event) => (eventIds ? { ...toReviewRow(event), eventId: event.id } : toReviewRow(event)));
  return {
    list,
    /** Approve по карточке: есть ли среди её вердиктов хотя бы один approve. */
    approved: (card) => list({ card }).some((row) => row.verdict === 'approve'),
    /**
     * Импорт строк файла: ключ идемпотентности - card+commit+verdict, повтор только
     * считает skipped. Карточки может уже не быть в доске - тогда card_id пустой
     * (FK на cards не нарушается), а id карточки остаётся в payload.card.
     */
    importRows(rows = []) {
      const known = new Set(allStmt.all().map((event) => {
        const payload = JSON.parse(event.payload_json) ?? {};
        return reviewKey(event.card_id ?? payload.card, payload.commitRef, payload.verdict);
      }));
      const result = { imported: 0, skipped: 0, invalid: 0 };
      withTransaction(db, () => {
        for (const row of rows) {
          const event = reviewRowToEvent(row);
          if (!event) { result.invalid += 1; continue; }
          const key = reviewKey(event.card, event.payload.commitRef, event.payload.verdict);
          if (known.has(key)) { result.skipped += 1; continue; }
          const cardExists = Boolean(cardStmt.get(event.card));
          const payload = cardExists ? event.payload : { card: event.card, ...event.payload };
          insertStmt.run(event.ts ?? nowIso(), 'review_verdict', cardExists ? event.card : null, event.agent, 'agent', '', JSON.stringify(payload));
          known.add(key);
          result.imported += 1;
        }
      });
      return result;
    },
    /** tasks/reviews.jsonl из журнала: файл - архив/шим, а не второй источник правды. */
    render: () => {
      const rows = allStmt.all().map(toEvent).map(toReviewRow);
      return rows.map((row) => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : '');
    },
    /**
     * Правка commitRef ошибочного вердикта по id события (k6009): guard снова видит
     * вердикт с коммитом, остальные вердикты не меняются. Повтор с тем же значением -
     * unchanged без второго события аудита. Нет события - unchanged: правка адресная,
     * но уже достигнутое состояние не ошибка.
     * @returns {{ok: boolean, action: 'update'|'unchanged', reviewEventId: number,
     *   before: object|null, after: object|null, auditEventId: number|null}}
     */
    correct(eventId, { commitRef, actor = 'lead' } = {}) {
      const commit = typeof commitRef === 'string' ? commitRef.trim() : '';
      if (!commit) throw new TypeError('reviews.correct.commitRef: непустая строка обязательна');
      const row = verdictRow(eventId);
      if (!row) {
        return { ok: true, action: 'unchanged', reviewEventId: Number(eventId), before: null, after: null, auditEventId: null };
      }
      const payload = rowPayload(row);
      const before = rowAsReview(row);
      if (payload.commitRef === commit) {
        return { ok: true, action: 'unchanged', reviewEventId: Number(row.id), before, after: before, auditEventId: null };
      }
      const next = { ...payload, commitRef: commit };
      const after = toReviewRow({ ts: row.ts, cardId: row.card_id, agent: row.agent, payload: next });
      return withTransaction(db, () => {
        updatePayloadStmt.run(JSON.stringify(next), row.id);
        const audit = writeAudit(row, 'update', before, after, actor);
        return { ok: true, action: 'update', reviewEventId: Number(row.id), before, after, auditEventId: audit.id };
      });
    },
    /**
     * Удаление ошибочного вердикта по id события (k6009): строка исчезает из журнала
     * ревью, аудит review_row_changed сохраняет before. Повтор - unchanged.
     * @returns {{ok: boolean, action: 'remove'|'unchanged', reviewEventId: number,
     *   before: object|null, after: null, auditEventId: number|null}}
     */
    remove(eventId, { actor = 'lead' } = {}) {
      const row = verdictRow(eventId);
      if (!row) {
        return { ok: true, action: 'unchanged', reviewEventId: Number(eventId), before: null, after: null, auditEventId: null };
      }
      const before = rowAsReview(row);
      return withTransaction(db, () => {
        deleteStmt.run(row.id);
        const audit = writeAudit(row, 'remove', before, null, actor);
        return { ok: true, action: 'remove', reviewEventId: Number(row.id), before, after: null, auditEventId: audit.id };
      });
    },
  };
}

// --- брифы карточек (k5868): бриф живёт в store, а не в tmp-файле ---

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

const toBrief = (row) => (row ? {
  id: row.id, cardId: row.card_id, agent: row.agent, version: Number(row.version),
  text: row.text, hash: row.hash, createdAt: row.created_at,
} : null);

/**
 * Версии брифа карточки: бриф - история, текущая версия - максимальная.
 * hash считается здесь: он описывает сохранённый текст, а не то, что передал вызывающий.
 */
export function createBriefsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM briefs WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM briefs WHERE card_id = ? ORDER BY version DESC');
  const currentStmt = db.prepare('SELECT * FROM briefs WHERE card_id = ? ORDER BY version DESC LIMIT 1');
  const cardStmt = db.prepare('SELECT 1 FROM cards WHERE id = ?');
  // Версия вычисляется в том же INSERT: два читателя не получат один номер.
  const insertStmt = db.prepare(
    'INSERT INTO briefs (id, card_id, agent, version, text, hash, created_at) '
    + 'SELECT ?, ?, ?, COALESCE(MAX(version), 0) + 1, ?, ?, ? FROM briefs WHERE card_id = ?',
  );

  const requireCardId = (cardId) => {
    requireText(cardId, 'briefs.cardId');
    if (!cardStmt.get(cardId)) throw new TypeError('briefs.cardId: карточка «' + cardId + '» не найдена');
    return cardId;
  };

  return {
    /** Новая версия брифа; agent - для кого бриф, null - общий бриф карточки. */
    add({ id = randomUUID(), cardId, agent = null, text, createdAt = nowIso() } = {}) {
      requireCardId(cardId);
      requireText(text, 'briefs.text');
      if (agent !== null) requireText(agent, 'briefs.agent');
      requireText(id, 'briefs.id');
      requireText(createdAt, 'briefs.createdAt');
      insertStmt.run(id, cardId, agent, text, sha256(text), createdAt, cardId);
      return toBrief(getStmt.get(id));
    },
    /** Текущая версия карточки или null. */
    current: (cardId) => toBrief(currentStmt.get(requireCardId(cardId))),
    /** Все версии, новые первыми. */
    list: (cardId) => listStmt.all(requireCardId(cardId)).map(toBrief),
  };
}

/** Открыть хранилище в файле (по умолчанию .dsh/orchestrator.db проекта) и собрать репозитории. */
export function openStore({ file = '', root } = {}) {
  const dbFile = resolveDbPath({ root, file });
  const db = openDatabase({ file: dbFile });
  let closed = false;
  const events = createEventsRepository(db);
  const store = {
    file: dbFile,
    columns: createColumnsRepository(db),
    cards: createCardsRepository(db),
    events,
    // Аудит правки вердикта (review_row_changed) пишется через тот же журнал событий.
    reviews: createReviewsRepository(db, events),
    briefs: createBriefsRepository(db),
    agents: createAgentsRepository(db),
    // k5932: heartbeat живых субагентов всех сессий проекта (общий источник liveness).
    agentLive: createAgentLiveRepository(db),
    // k5935: временная недоступность моделей/провайдеров пула по лимитам провайдера.
    modelAvailability: createModelAvailabilityRepository(db),
    measurements: createMeasurementsRepository(db),
    // k5970: чекпойнты фактов сессии DSH (session -> agent, счётчики, этапы) для рестарта.
    sessionTelemetry: createSessionTelemetryRepository(db),
    // k5912: SQL-метрики §14.2/§15.1 (queries.mjs) через именованный запрос, без выдачи соединения.
    metrics: createMetricsRepository(db),
    notifications: createNotificationsRepository(db),
    injects: createInjectsRepository(db),
    hypotheses: createHypothesesRepository(db),
    ciStatus: createCiStatusRepository(db),
    // k6002: durable-очередь автозакрытия Done-итераций - тик ставит, воркер выполняет.
    autoIterationQueue: createAutoIterationQueueRepository(db),
    settings: createSettingsRepository(db),
    // k5893: авто-наблюдения сигналов и кандидаты улучшения - пишет сервис, читают guard/UX.
    signals: createSignalsRepository(db),
    // k5894: жизненный цикл улучшения - ровно один путь, эффект, авто-архив (§15.6).
    improvements: createImprovementsRepository(db),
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
  // store.releases - доменный фасад §12 поверх базового CRUD cards.releases:
  // createReleaseRuntime требует полный контракт (addCards, block, setStatus, checks,
  // scopeLocked, active, cards, lockScope).
  store.releases = createReleasesRepository(store);
  return store;
}
