// Замеры работы агентов (k4636, k4678): старт/финиш, оценка, сложность, этапы и счётчики прогона.
import { nowIso, parseComplexity, withTransaction } from './db.mjs';

const toMeasurement = (row) => (row
  ? {
    id: Number(row.id),
    cardId: row.card_id,
    agent: row.agent,
    model: row.model,
    startTs: row.start_ts,
    finishTs: row.finish_ts,
    estimateMin: row.estimate_min,
    complexity: row.complexity,
    stages: row.stages_json === null ? [] : JSON.parse(row.stages_json),
    stagesSource: row.stages_source,
    // У строк, записанных до миграции k4678, новых полей нет: null значит «не мерили», а не ноль.
    tokensIn: row.tokens_in,
    tokensOut: row.tokens_out,
    toolCalls: row.tool_calls,
    retries: row.retries,
    rounds: row.rounds,
  }
  : null);

export const STAGES_SOURCES = Object.freeze(['agent', 'hooks', 'mixed']);

/** Сложность в v3 - INTEGER 1..5: «C3» и 3 означают одно, мусор отклоняется, а не хранится текстом. */
const complexityValue = (value) => {
  if (value === null || value === undefined) return null;
  const parsed = parseComplexity(value);
  if (parsed === null) throw new TypeError('measurements.complexity: C1..C5, 1..5 или null');
  return parsed;
};

const stagesJson = (stages) => {
  if (!Array.isArray(stages)) throw new TypeError('measurements.stages: массив обязателен');
  return JSON.stringify(stages);
};

/** Счётчик метрики: null/undefined - не мерили; иначе целое >= 0. */
const counter = (value, name) => {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 0) throw new TypeError(name + ': целое число >= 0 или null');
  return value;
};

export function createMeasurementsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM measurements WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO measurements (card_id, agent, model, start_ts, finish_ts, estimate_min, complexity, stages_json, stages_source, tokens_in, tokens_out, tool_calls, retries, rounds)'
    + ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const finishStmt = db.prepare(
    'UPDATE measurements SET finish_ts = ?, stages_json = COALESCE(?, stages_json),'
    + ' stages_source = COALESCE(?, stages_source), tokens_in = COALESCE(?, tokens_in),'
    + ' tokens_out = COALESCE(?, tokens_out), tool_calls = COALESCE(?, tool_calls),'
    + ' retries = COALESCE(?, retries), rounds = COALESCE(?, rounds) WHERE id = ?',
  );
  const stagesStmt = db.prepare('UPDATE measurements SET stages_json = ? WHERE id = ?');
  const activeStmt = db.prepare(
    'SELECT * FROM measurements WHERE agent = ? AND finish_ts IS NULL ORDER BY start_ts DESC, id DESC LIMIT 1',
  );
  const byStartStmt = db.prepare(
    "SELECT * FROM measurements WHERE start_ts = ? AND COALESCE(agent, '') = ? ORDER BY id DESC LIMIT 1",
  );
  const enrichStmt = db.prepare(
    'UPDATE measurements SET card_id = COALESCE(card_id, ?), model = COALESCE(model, ?),'
    + ' estimate_min = COALESCE(estimate_min, ?), complexity = COALESCE(complexity, ?) WHERE id = ?',
  );

  /** Запись замера: finishTs не передан - замер открыт (таймер идёт), метрики необязательны. */
  const add = ({
    cardId = null, agent = null, model = null, startTs = nowIso(), finishTs = null, estimateMin = null,
    complexity = null, stages = [], stagesSource = 'agent', tokensIn = null, tokensOut = null,
    toolCalls = null, retries = null, rounds = null,
  } = {}) => {
    if (!STAGES_SOURCES.includes(stagesSource)) {
      throw new TypeError('measurements.stagesSource: одно из ' + STAGES_SOURCES.join('|'));
    }
    const result = insertStmt.run(
      cardId, agent, model, startTs, finishTs, estimateMin, complexityValue(complexity), stagesJson(stages), stagesSource,
      counter(tokensIn, 'measurements.tokensIn'), counter(tokensOut, 'measurements.tokensOut'),
      counter(toolCalls, 'measurements.toolCalls'), counter(retries, 'measurements.retries'),
      counter(rounds, 'measurements.rounds'),
    );
    return toMeasurement(getStmt.get(result.lastInsertRowid));
  };
  /**
   * Финиш закрывает замер; stages/счётчики не переданы - поля остаются как были.
   * Счётчики - целое >= 0 или null (null значит «не мерили», не ноль).
   */
  const finish = (id, {
    finishTs = nowIso(), stages, stagesSource, tokensIn, tokensOut, toolCalls, retries, rounds,
  } = {}) => {
    const validateSource = stagesSource === undefined || stagesSource === null
      ? null
      : (STAGES_SOURCES.includes(stagesSource) ? stagesSource : (() => { throw new TypeError('measurements.stagesSource: одно из ' + STAGES_SOURCES.join('|')); })());
    finishStmt.run(
      finishTs,
      stages === undefined ? null : stagesJson(stages),
      validateSource,
      tokensIn === undefined ? null : counter(tokensIn, 'measurements.tokensIn'),
      tokensOut === undefined ? null : counter(tokensOut, 'measurements.tokensOut'),
      toolCalls === undefined ? null : counter(toolCalls, 'measurements.toolCalls'),
      retries === undefined ? null : counter(retries, 'measurements.retries'),
      rounds === undefined ? null : counter(rounds, 'measurements.rounds'),
      id,
    );
    return toMeasurement(getStmt.get(id));
  };

  /**
   * Идемпотентная запись по ключу (agent, startTs): нет строки - добавить, открытая -
   * дозаполнить и при finishTs закрыть, закрытая - не трогать. Повтор записи журнала
   * не плодит дублей и не переписывает уже записанный финиш.
   */
  const upsert = ({
    cardId = null, agent = null, model = null, startTs, finishTs = null, estimateMin = null,
    complexity = null, stages = [],
  } = {}) => {
    if (!startTs) throw new TypeError('measurements.upsert: startTs обязателен');
    const existing = toMeasurement(byStartStmt.get(startTs, agent ?? ''));
    if (!existing) return { measurement: add({ cardId, agent, model, startTs, finishTs, estimateMin, complexity, stages }), created: true, closed: false };
    if (existing.finishTs !== null) return { measurement: existing, created: false, closed: false };
    enrichStmt.run(cardId, model, estimateMin, complexityValue(complexity), existing.id);
    if (finishTs === null) return { measurement: toMeasurement(getStmt.get(existing.id)), created: false, closed: false };
    const measurement = finish(existing.id, { finishTs, stages: stages.length ? stages : undefined });
    return { measurement, created: false, closed: true };
  };

  return {
    add,
    finish,
    upsert,
    /** Добавление этапа - чтение-изменение-запись под транзакцией, чтобы этапы не терялись. */
    appendStage(id, stage) {
      return withTransaction(db, () => {
        const current = toMeasurement(getStmt.get(id));
        if (!current) return null;
        const stages = [...current.stages, stage];
        stagesStmt.run(JSON.stringify(stages), id);
        return toMeasurement(getStmt.get(id));
      });
    },
    /** Незакрытый замер агента (таймер) или null. */
    activeFor: (agent) => toMeasurement(activeStmt.get(agent)),
    get: (id) => toMeasurement(getStmt.get(id)),
    /**
     * Свежие замеры первыми; фильтры - данные, а не режимы. since/until - по start_ts (ISO-8601).
     * Открытые замеры (finish_ts IS NULL) выбираются явно open: true: сортировка идёт по
     * start_ts, и лимит режет выборку ДО фильтра в JavaScript - иначе открытый замер
     * старого агента молча теряется.
     */
    list({ cardId, agent, model, since, until, open, limit = 100 } = {}) {
      const where = [];
      const values = [];
      if (cardId !== undefined) {
        where.push('card_id = ?');
        values.push(cardId);
      }
      if (agent !== undefined) {
        where.push('agent = ?');
        values.push(agent);
      }
      if (model !== undefined) {
        where.push('model = ?');
        values.push(model);
      }
      if (since !== undefined) {
        where.push('start_ts >= ?');
        values.push(since);
      }
      if (until !== undefined) {
        where.push('start_ts <= ?');
        values.push(until);
      }
      if (open !== undefined) {
        where.push(open ? 'finish_ts IS NULL' : 'finish_ts IS NOT NULL');
      }
      const max = Number.isInteger(limit) && limit > 0 ? limit : 100;
      const sql = 'SELECT * FROM measurements'
        + (where.length ? ' WHERE ' + where.join(' AND ') : '')
        + ' ORDER BY start_ts DESC, id DESC LIMIT ?';
      return db.prepare(sql).all(...values, max).map(toMeasurement);
    },
  };
}
