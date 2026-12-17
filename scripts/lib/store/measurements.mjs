// Замеры работы агентов (k4636): старт/финиш, оценка, сложность и этапы с секундами.
import { nowIso, withTransaction } from './db.mjs';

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
  }
  : null);

const stagesJson = (stages) => {
  if (!Array.isArray(stages)) throw new TypeError('measurements.stages: массив обязателен');
  return JSON.stringify(stages);
};

export function createMeasurementsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM measurements WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO measurements (card_id, agent, model, start_ts, finish_ts, estimate_min, complexity, stages_json) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)',
  );
  const finishStmt = db.prepare('UPDATE measurements SET finish_ts = ?, stages_json = COALESCE(?, stages_json) WHERE id = ?');
  const stagesStmt = db.prepare('UPDATE measurements SET stages_json = ? WHERE id = ?');
  const activeStmt = db.prepare(
    'SELECT * FROM measurements WHERE agent = ? AND finish_ts IS NULL ORDER BY start_ts DESC, id DESC LIMIT 1',
  );

  return {
    start({ cardId = null, agent = null, model = null, startTs = nowIso(), estimateMin = null, complexity = null, stages = [] }) {
      const result = insertStmt.run(cardId, agent, model, startTs, estimateMin, complexity, stagesJson(stages));
      return toMeasurement(getStmt.get(result.lastInsertRowid));
    },
    /** Финиш закрывает замер; stages не передан - этапы остаются как были. */
    finish(id, { finishTs = nowIso(), stages } = {}) {
      finishStmt.run(finishTs, stages === undefined ? null : stagesJson(stages), id);
      return toMeasurement(getStmt.get(id));
    },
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
    list({ cardId, agent, limit = 100 } = {}) {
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
      const max = Number.isInteger(limit) && limit > 0 ? limit : 100;
      const sql = 'SELECT * FROM measurements'
        + (where.length ? ' WHERE ' + where.join(' AND ') : '')
        + ' ORDER BY start_ts DESC, id DESC LIMIT ?';
      return db.prepare(sql).all(...values, max).map(toMeasurement);
    },
  };
}
