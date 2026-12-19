// k5970: чекпойнты фактов сессии DSH (session_telemetry) - восстановление привязки
// session->agent и накопленных счётчиков после рестарта плагина.
//
// Запись НЕ источник правды замера: факты по-прежнему сливаются в measurements.
// Здесь хранится только то, что нужно, чтобы новая сессия-подписчик могла:
//   - узнать, чей это child session (session -> agent) без повторного subagent/catalog;
//   - не потерять уже собранные токены/счётчики/этапы и не засчитать их дважды.
// Счётчики монотонно растут; повтор с теми же дельтами даёт то же состояние.
import { nowIso, withTransaction } from './db.mjs';

const COUNTERS = Object.freeze(['tokensIn', 'tokensOut', 'toolCalls', 'retries', 'rounds']);

const parseStages = (raw) => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
const seqValue = (value) => (Number.isInteger(value) ? value : null);

const toRow = (row) => (row ? {
  sessionId: row.session_id,
  agent: row.agent ?? null,
  cardId: row.card_id ?? null,
  measurementId: row.measurement_id ?? null,
  model: row.model ?? null,
  lastSeq: row.last_seq ?? null,
  tokensIn: count(row.tokens_in),
  tokensOut: count(row.tokens_out),
  toolCalls: count(row.tool_calls),
  retries: count(row.retries),
  rounds: count(row.rounds),
  stages: parseStages(row.stages_json),
  updatedAt: row.updated_at,
} : null);

export function createSessionTelemetryRepository(db) {
  const getStmt = db.prepare('SELECT * FROM session_telemetry WHERE session_id = ?');
  const upsertStmt = db.prepare(
    'INSERT INTO session_telemetry (session_id, agent, card_id, measurement_id, model, last_seq,'
    + ' tokens_in, tokens_out, tool_calls, retries, rounds, stages_json, updated_at)'
    + ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    + ' ON CONFLICT(session_id) DO UPDATE SET agent = excluded.agent, card_id = excluded.card_id,'
    + ' measurement_id = excluded.measurement_id, model = excluded.model, last_seq = excluded.last_seq,'
    + ' tokens_in = excluded.tokens_in, tokens_out = excluded.tokens_out, tool_calls = excluded.tool_calls,'
    + ' retries = excluded.retries, rounds = excluded.rounds, stages_json = excluded.stages_json,'
    + ' updated_at = excluded.updated_at',
  );
  const listStmt = db.prepare('SELECT * FROM session_telemetry ORDER BY updated_at DESC, session_id');

  const save = (row) => {
    upsertStmt.run(
      row.sessionId, row.agent, row.cardId, row.measurementId, row.model, row.lastSeq,
      count(row.tokensIn), count(row.tokensOut), count(row.toolCalls), count(row.retries), count(row.rounds),
      JSON.stringify(Array.isArray(row.stages) ? row.stages : []), row.updatedAt ?? nowIso(),
    );
    return toRow(getStmt.get(row.sessionId));
  };

  return {
    /** Чекпойнт сессии или null. */
    get: (sessionId) => toRow(getStmt.get(String(sessionId ?? ''))),
    /**
     * Привязка child session к агенту (из subagent/catalog). Идемпотентно: повтор не
     * затирает уже накопленные счётчики и известное имя ненулевым значением не заменяет.
     */
    mapSession({ sessionId, agent, at = nowIso() } = {}) {
      if (typeof sessionId !== 'string' || !sessionId.trim()) throw new TypeError('sessionTelemetry.mapSession: sessionId обязателен');
      if (typeof agent !== 'string' || !agent.trim()) throw new TypeError('sessionTelemetry.mapSession: agent обязателен');
      return withTransaction(db, () => {
        const current = toRow(getStmt.get(sessionId)) ?? {
          sessionId, agent: null, cardId: null, measurementId: null, model: null, lastSeq: null,
          tokensIn: 0, tokensOut: 0, toolCalls: 0, retries: 0, rounds: 0, stages: [], updatedAt: at,
        };
        return save({ ...current, sessionId, agent: agent.trim(), updatedAt: at });
      });
    },
    /**
     * Контрольный замер сессии: аддитивно добавляет дельты счётчиков/этапов и двигает
     * last_seq только вперёд. Возвращает обновлённую строку или null без sessionId.
     */
    checkpoint({
      sessionId, agent = null, cardId = null, measurementId = null, model = null,
      lastSeq = null, delta = {}, at = nowIso(),
    } = {}) {
      if (typeof sessionId !== 'string' || !sessionId.trim()) throw new TypeError('sessionTelemetry.checkpoint: sessionId обязателен');
      return withTransaction(db, () => {
        const current = toRow(getStmt.get(sessionId)) ?? {
          sessionId, agent: null, cardId: null, measurementId: null, model: null, lastSeq: null,
          tokensIn: 0, tokensOut: 0, toolCalls: 0, retries: 0, rounds: 0, stages: [], updatedAt: at,
        };
        const next = { ...current, updatedAt: at };
        if (agent) next.agent = agent;
        if (cardId) next.cardId = cardId;
        if (measurementId !== null && measurementId !== undefined) next.measurementId = measurementId;
        if (model) next.model = model;
        for (const key of COUNTERS) {
          const add = delta[key];
          if (Number.isFinite(add) && add > 0) next[key] = count(current[key]) + Math.trunc(add);
        }
        const stages = Array.isArray(delta.stages) ? delta.stages.filter((stage) => stage && typeof stage.name === 'string' && Number(stage.sec) > 0) : [];
        if (stages.length) next.stages = [...current.stages, ...stages.map((stage) => ({ name: stage.name, sec: Number(stage.sec) }))];
        const seq = seqValue(lastSeq);
        if (seq !== null && (current.lastSeq === null || seq > current.lastSeq)) next.lastSeq = seq;
        return save(next);
      });
    },
    /** Все чекпойнты, свежие первыми (диагностика/отчёты). */
    list: ({ limit = 100 } = {}) => {
      const max = Number.isInteger(limit) && limit > 0 ? limit : 100;
      return listStmt.all().slice(0, max).map(toRow);
    },
  };
}
