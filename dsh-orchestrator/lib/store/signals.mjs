// k5893: авто-наблюдения сигналов и кандидаты улучшения в store (§14.1, §15).
//
// Строки пишет сервис сигналов (lib/services/signals.mjs) на периодическом проходе,
// guard и панель только читают. Уникальность (signal, bucket) и частичный уникальный
// индекс открытого кандидата делают повтор идемпотентным: один сигнал - одно
// наблюдение на интервал и один открытый кандидат. evidence_json хранит id событий,
// из которых получены числа, - наблюдение проверяемо, а не «поверьте на слово».
import { nowIso } from './db.mjs';

/** Статусы кандидата: открыт петлёй, замечен человеком, закрыт. */
export const CANDIDATE_STATUSES = Object.freeze(['open', 'acknowledged', 'closed']);
const TRENDS = Object.freeze(['up', 'down', 'flat']);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const requireTime = (value, name) => {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new TypeError(name + ': дата ISO-8601 обязательна');
  return value;
};

const numberOrNull = (value, name) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ': конечное число или null');
  return value;
};

const jsonIds = (value, name) => {
  if (value === null || value === undefined) return '[]';
  if (!Array.isArray(value) || !value.every((id) => Number.isFinite(Number(id)))) {
    throw new TypeError(name + ': массив числовых id');
  }
  return JSON.stringify([...new Set(value.map(Number))]);
};

const jsonObject = (value, name) => {
  if (value === null || value === undefined) return '{}';
  if (typeof value !== 'object' || Array.isArray(value)) throw new TypeError(name + ': объект');
  return JSON.stringify(value);
};

const parseJson = (text, fallback) => {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};

const toObservation = (row) => (row ? {
  id: Number(row.id),
  signal: row.signal,
  bucket: row.bucket,
  windowFrom: row.window_from,
  windowTo: row.window_to,
  n: Number(row.n),
  value: row.value,
  share: row.share,
  trend: row.trend,
  unit: row.unit,
  evidence: parseJson(row.evidence_json, []),
  detail: parseJson(row.detail_json, {}),
  repeatable: Number(row.repeatable) === 1,
  createdAt: row.created_at,
} : null);

const toCandidate = (row) => (row ? {
  id: Number(row.id),
  signal: row.signal,
  observationId: Number(row.observation_id),
  title: row.title,
  value: row.value,
  n: Number(row.n),
  threshold: row.threshold,
  status: row.status,
  evidence: parseJson(row.evidence_json, []),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null);

export function createSignalsRepository(db) {
  const insertObservationStmt = db.prepare(
    `INSERT INTO signal_observations
      (signal, bucket, window_from, window_to, n, value, share, trend, unit, evidence_json, detail_json, repeatable, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(signal, bucket) DO NOTHING`,
  );
  const observationByKeyStmt = db.prepare('SELECT * FROM signal_observations WHERE signal = ? AND bucket = ?');
  const listObservationsStmt = db.prepare('SELECT * FROM signal_observations ORDER BY id DESC LIMIT ?');
  const listObservationsBySignalStmt = db.prepare('SELECT * FROM signal_observations WHERE signal = ? ORDER BY id DESC LIMIT ?');
  const latestObservationStmt = db.prepare(
    `SELECT o.* FROM signal_observations o
     JOIN (SELECT signal, MAX(id) AS id FROM signal_observations GROUP BY signal) m ON m.id = o.id
     ORDER BY o.signal`,
  );
  const observationByIdStmt = db.prepare('SELECT * FROM signal_observations WHERE id = ?');

  const insertCandidateStmt = db.prepare(
    `INSERT INTO signal_candidates
      (signal, observation_id, title, value, n, threshold, status, evidence_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
     ON CONFLICT DO NOTHING`,
  );
  const openCandidateBySignalStmt = db.prepare("SELECT * FROM signal_candidates WHERE signal = ? AND status = 'open' ORDER BY id DESC LIMIT 1");
  const listCandidatesStmt = db.prepare('SELECT * FROM signal_candidates WHERE status = ? ORDER BY id DESC LIMIT ?');
  const listAllCandidatesStmt = db.prepare('SELECT * FROM signal_candidates ORDER BY id DESC LIMIT ?');
  const candidateByIdStmt = db.prepare('SELECT * FROM signal_candidates WHERE id = ?');
  const updateCandidateStatusStmt = db.prepare('UPDATE signal_candidates SET status = ?, updated_at = ? WHERE id = ?');

  const hasRunStmt = db.prepare('SELECT 1 FROM signal_runs WHERE bucket = ?');
  const markRunStmt = db.prepare('INSERT OR IGNORE INTO signal_runs (bucket, ran_at) VALUES (?, ?)');

  return {
    /**
     * Наблюдение сигнала: числа окна и evidence. Повтор ключа (signal, bucket)
     * возвращает уже записанную строку - журнал наблюдений не дублируется.
     * @returns {{row: object, created: boolean}}
     */
    addObservation(entry = {}) {
      const signal = requireText(entry.signal, 'signals.signal');
      const bucket = requireText(entry.bucket, 'signals.bucket');
      const windowFrom = requireTime(entry.windowFrom, 'signals.windowFrom');
      const windowTo = requireTime(entry.windowTo, 'signals.windowTo');
      if (!Number.isInteger(entry.n) || entry.n < 0) throw new TypeError('signals.n: целое >= 0');
      const value = numberOrNull(entry.value, 'signals.value');
      const share = numberOrNull(entry.share, 'signals.share');
      const trend = entry.trend ?? null;
      if (trend !== null && !TRENDS.includes(trend)) throw new TypeError('signals.trend: up, down, flat или null');
      const unit = requireText(entry.unit, 'signals.unit');
      const evidence = jsonIds(entry.evidence, 'signals.evidence');
      const detail = jsonObject(entry.detail, 'signals.detail');
      const createdAt = entry.createdAt ?? nowIso();
      requireTime(createdAt, 'signals.createdAt');
      const result = insertObservationStmt.run(
        signal, bucket, windowFrom, windowTo, entry.n, value, share, trend, unit,
        evidence, detail, entry.repeatable === true ? 1 : 0, createdAt,
      );
      return { row: toObservation(observationByKeyStmt.get(signal, bucket)), created: Number(result.changes) > 0 };
    },
    /** Проход за интервал уже был? Тик не пересчитывает окно дважды за bucket. */
    hasRun: (bucket) => Boolean(hasRunStmt.get(String(bucket))),
    /** Отметить проход: даже пустое окно не пересчитывается в том же интервале. */
    markRun(bucket, at = nowIso()) {
      requireText(bucket, 'signals.bucket');
      requireTime(at, 'signals.ranAt');
      return Number(markRunStmt.run(String(bucket), at).changes) > 0;
    },
    /** Наблюдения: все или по одному сигналу, свежие первыми. */
    listObservations({ signal, limit = 50 } = {}) {
      const page = Number.isInteger(limit) && limit > 0 ? limit : 50;
      return (signal === undefined ? listObservationsStmt.all(page) : listObservationsBySignalStmt.all(String(signal), page))
        .map(toObservation);
    },
    /** Последнее наблюдение каждого сигнала - что сервис думает сейчас. */
    latestObservations: () => latestObservationStmt.all().map(toObservation),
    /** Наблюдение по id (кандидат ссылается на него): числа, evidence и окно источника. */
    getObservation: (id) => toObservation(observationByIdStmt.get(Number(id))),
    /**
     * Кандидат улучшения по наблюдению: пока открытый кандидат того же сигнала есть,
     * второй не создаётся (частичный уникальный индекс).
     * @returns {{row: object, created: boolean}}
     */
    openCandidate(entry = {}) {
      const signal = requireText(entry.signal, 'signals.candidate.signal');
      if (!Number.isInteger(entry.observationId)) throw new TypeError('signals.candidate.observationId: целый id наблюдения');
      const title = requireText(entry.title, 'signals.candidate.title');
      const value = numberOrNull(entry.value, 'signals.candidate.value');
      if (!Number.isInteger(entry.n) || entry.n < 0) throw new TypeError('signals.candidate.n: целое >= 0');
      const threshold = numberOrNull(entry.threshold, 'signals.candidate.threshold');
      const evidence = jsonIds(entry.evidence, 'signals.candidate.evidence');
      const at = entry.createdAt ?? nowIso();
      requireTime(at, 'signals.candidate.createdAt');
      const result = insertCandidateStmt.run(signal, entry.observationId, title, value, entry.n, threshold, evidence, at, at);
      return { row: toCandidate(openCandidateBySignalStmt.get(signal)), created: Number(result.changes) > 0 };
    },
    /** Кандидаты: по статусу (по умолчанию открытые) или все, свежие первыми. */
    listCandidates({ status = 'open', limit = 50 } = {}) {
      const page = Number.isInteger(limit) && limit > 0 ? limit : 50;
      if (status === null) return listAllCandidatesStmt.all(page).map(toCandidate);
      if (!CANDIDATE_STATUSES.includes(status)) throw new TypeError('signals.status: одно из ' + CANDIDATE_STATUSES.join('|'));
      return listCandidatesStmt.all(status, page).map(toCandidate);
    },
    /** Смена статуса кандидата (панель/оркестратор): закрытие не удаляет историю. */
    setCandidateStatus(id, status, at = nowIso()) {
      if (!Number.isInteger(id)) throw new TypeError('signals.candidate.id: целое');
      if (!CANDIDATE_STATUSES.includes(status)) throw new TypeError('signals.status: одно из ' + CANDIDATE_STATUSES.join('|'));
      updateCandidateStatusStmt.run(status, at, id);
      return toCandidate(candidateByIdStmt.get(id));
    },
  };
}
