// Гипотезы цикла улучшения (k5841): store - единственный писатель реестра,
// tasks/improvement-cycle.md - его рендер. Наблюдения - дочерние строки: история статусов
// не перезаписывается, hypotheses.status хранит текущее состояние.
import { nowIso, withTransaction } from './db.mjs';

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/** Id реестра - H-номер: он же ключ строки и порядка в таблице. */
const requireId = (id) => {
  const value = String(id ?? '').trim();
  if (!/^H\d+$/.test(value)) throw new TypeError('hypotheses.id: H-номер обязателен (H40)');
  return value;
};

const idNumber = (id) => Number(String(id).replace(/\D/g, '')) || 0;

const toObservation = (row) => ({
  id: row.id,
  hypothesisId: row.hypothesis_id,
  iteration: row.iteration,
  text: row.text,
  status: row.status,
  createdAt: row.created_at,
});

const toHypothesis = (row, observations = []) => (row
  ? {
    id: row.id,
    text: row.text,
    prediction: row.prediction,
    metric: row.metric,
    status: row.status,
    evidence: row.evidence,
    cardId: row.card_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    observations: observations.map(toObservation),
  }
  : null);

export function createHypothesesRepository(db) {
  const getStmt = db.prepare('SELECT * FROM hypotheses WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM hypotheses');
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM hypotheses');
  const observationsStmt = db.prepare('SELECT * FROM hypothesis_observations WHERE hypothesis_id = ? ORDER BY id');
  const allObservationsStmt = db.prepare('SELECT * FROM hypothesis_observations ORDER BY id');
  const insertStmt = db.prepare(`INSERT INTO hypotheses
      (id, text, prediction, metric, status, evidence, card_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const statusStmt = db.prepare('UPDATE hypotheses SET status = ?, evidence = ?, updated_at = ? WHERE id = ?');
  const observationStatusStmt = db.prepare('UPDATE hypotheses SET status = ?, updated_at = ? WHERE id = ?');
  const clearStmt = db.prepare('DELETE FROM hypotheses');
  const insertObservationStmt = db.prepare(`INSERT INTO hypothesis_observations
      (hypothesis_id, iteration, text, status, created_at) VALUES (?, ?, ?, ?, ?)`);

  const get = (id) => {
    const key = requireId(id);
    return toHypothesis(getStmt.get(key), observationsStmt.all(key));
  };

  const insert = (entry) => {
    const id = requireId(entry.id);
    const text = requireText(entry.text, 'hypotheses.text');
    const status = requireText(entry.status ?? 'проверяется', 'hypotheses.status');
    const createdAt = requireText(entry.createdAt ?? nowIso(), 'hypotheses.createdAt');
    const updatedAt = requireText(entry.updatedAt ?? createdAt, 'hypotheses.updatedAt');
    insertStmt.run(
      id, text, String(entry.prediction ?? ''), String(entry.metric ?? ''), status,
      String(entry.evidence ?? ''), entry.cardId ?? null, createdAt, updatedAt,
    );
    for (const observation of entry.observations ?? []) {
      const iteration = observation.iteration;
      if (!Number.isInteger(iteration) || iteration < 0) {
        throw new TypeError('hypothesis_observations.iteration: целое >= 0 обязательно');
      }
      insertObservationStmt.run(
        id, iteration, requireText(observation.text, 'hypothesis_observations.text'),
        observation.status ?? null, observation.createdAt ?? nowIso(),
      );
    }
    return get(id);
  };

  return {
    count: () => Number(countStmt.get().n),
    get,
    /** Все H в порядке номеров: строки таблицы рендерятся в этом порядке. */
    list() {
      const observations = new Map();
      for (const row of allObservationsStmt.all()) {
        if (!observations.has(row.hypothesis_id)) observations.set(row.hypothesis_id, []);
        observations.get(row.hypothesis_id).push(toObservation(row));
      }
      return listStmt.all()
        .map((row) => toHypothesis(row, observations.get(row.id) ?? []))
        .sort((a, b) => idNumber(a.id) - idNumber(b.id));
    },
    create(entry = {}) {
      return withTransaction(db, () => insert(entry));
    },
    /** Вердикт: статус и доказательство меняются вместе, история остаётся в наблюдениях. */
    setStatus(id, { status, evidence = '', updatedAt = nowIso() } = {}) {
      const key = requireId(id);
      const value = requireText(status, 'hypotheses.status');
      requireText(updatedAt, 'hypotheses.updatedAt');
      const result = statusStmt.run(value, String(evidence ?? ''), updatedAt, key);
      if (!result.changes) throw new Error(`гипотезы ${key} нет в store`);
      return get(key);
    },
    /** Наблюдение: статус вместе с ним (если дан) становится текущим статусом H. */
    addObservation({ hypothesisId, iteration, text, status = null, createdAt = nowIso() } = {}) {
      const key = requireId(hypothesisId);
      requireText(text, 'hypothesis_observations.text');
      if (!Number.isInteger(iteration) || iteration < 0) {
        throw new TypeError('hypothesis_observations.iteration: целое >= 0 обязательно');
      }
      return withTransaction(db, () => {
        if (!getStmt.get(key)) throw new Error(`гипотезы ${key} нет в store`);
        insertObservationStmt.run(key, iteration, text, status ?? null, createdAt);
        if (status) observationStatusStmt.run(requireText(status, 'hypotheses.status'), createdAt, key);
        return get(key);
      });
    },
    /** Импорт реестра: полная замена одной транзакцией, счётчик - для сверки N -> N. */
    replaceAll(entries = []) {
      if (!Array.isArray(entries)) throw new TypeError('hypotheses.replaceAll: массив записей');
      return withTransaction(db, () => {
        clearStmt.run();
        for (const entry of entries) insert(entry);
        return Number(countStmt.get().n);
      });
    },
  };
}
