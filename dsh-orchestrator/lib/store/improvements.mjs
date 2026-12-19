// k5894: жизненный цикл улучшения в store (§15.6) - кандидат, ровно один путь, эффект, архив.
//
// Кандидата открывает сервис (lib/services/improvements.mjs) из сигнала, а не человек:
// сигнал перешагнул порог -> кандидат улучшения. У кандидата РОВНО один путь
// (inject | card | practice) и пре-регистрированные метрика и окно замера; статус ведёт
// переходы open -> active -> confirmed | reverted -> archived. Архив не удаляет строку:
// эпитафия объясняет, почему улучшение закрыто, effect_json хранит числа решения.
//
// Инварианты держит схема и этот репозиторий:
//   - один живой (open/active) кандидат на сигнал - частичный уникальный индекс;
//   - путь выбирается один раз (choosePath отказывает повторно и после активации);
//   - активный кандидат имеет дату включения и окно, архивный - эпитафию;
//   - статус меняется только переходами методов, а не прямой записью поля.
import { nowIso, withTransaction } from './db.mjs';

/** Пути улучшения §15.6: инжект в бриф, карточка, практика. */
export const IMPROVEMENT_PATHS = Object.freeze(['inject', 'card', 'practice']);
/** Статусы жизненного цикла: open (без пути) -> active (путь включён) -> confirmed | reverted -> archived. */
export const IMPROVEMENT_STATUSES = Object.freeze(['open', 'active', 'confirmed', 'reverted', 'archived']);
/** Живые статусы: у кандидата ещё может смениться состояние (один на сигнал). */
export const LIVE_IMPROVEMENT_STATUSES = Object.freeze(['open', 'active']);
/** Статусы, при которых путь реально работает (бюджет инжекта считает их). */
export const WORKING_IMPROVEMENT_STATUSES = Object.freeze(['active', 'confirmed']);
const EFFECT_DECISIONS = Object.freeze(['confirmed', 'reverted', 'expired']);
const DIRECTIONS = Object.freeze(['up', 'down']);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const requireTime = (value, name) => {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new TypeError(name + ': дата ISO-8601 обязательна');
  return value;
};

const optionalTime = (value, name) => (value === null || value === undefined ? null : requireTime(value, name));

const requireStatus = (value) => {
  if (!IMPROVEMENT_STATUSES.includes(value)) throw new TypeError('improvements.status: одно из ' + IMPROVEMENT_STATUSES.join('|') + ', получено «' + value + '»');
  return value;
};

const requirePath = (value) => {
  if (!IMPROVEMENT_PATHS.includes(value)) throw new TypeError('improvements.path: одно из ' + IMPROVEMENT_PATHS.join('|') + ', получено «' + value + '»');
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

const toImprovement = (row) => (row ? {
  id: Number(row.id),
  signal: row.signal,
  signalCandidateId: row.signal_candidate_id === null ? null : Number(row.signal_candidate_id),
  title: row.title,
  metric: row.metric,
  direction: row.direction,
  unit: row.unit,
  baselineFrom: row.baseline_from,
  baselineTo: row.baseline_to,
  windowFrom: row.window_from,
  windowTo: row.window_to,
  path: row.path,
  pathRef: row.path_ref,
  status: row.status,
  activatedAt: row.activated_at,
  decidedAt: row.decided_at,
  evidence: parseJson(row.evidence_json, []),
  effect: parseJson(row.effect_json, {}),
  epitaph: row.epitaph,
  archivedAt: row.archived_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
} : null);

export function createImprovementsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM improvement_candidates WHERE id = ?');
  const liveBySignalStmt = db.prepare("SELECT * FROM improvement_candidates WHERE signal = ? AND status IN ('open','active') ORDER BY id DESC LIMIT 1");
  const liveStmt = db.prepare("SELECT * FROM improvement_candidates WHERE status IN ('open','active') ORDER BY id");
  const countWorkingPathStmt = db.prepare("SELECT COUNT(*) AS n FROM improvement_candidates WHERE path = ? AND status IN ('active','confirmed')");
  const countByStatusStmt = db.prepare('SELECT status, COUNT(*) AS n FROM improvement_candidates GROUP BY status');
  const insertStmt = db.prepare(
    `INSERT INTO improvement_candidates
      (signal, signal_candidate_id, title, metric, direction, unit, baseline_from, baseline_to,
       status, evidence_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
     ON CONFLICT DO NOTHING`,
  );
  const chooseStmt = db.prepare(
    `UPDATE improvement_candidates
     SET path = ?, path_ref = ?, metric = ?, direction = ?, window_from = ?, window_to = ?,
         status = 'active', activated_at = ?, updated_at = ?
     WHERE id = ? AND status = 'open' AND path IS NULL`,
  );
  const effectStmt = db.prepare(
    `UPDATE improvement_candidates
     SET status = ?, decided_at = ?, effect_json = ?, updated_at = ?
     WHERE id = ?`,
  );
  const archiveStmt = db.prepare(
    `UPDATE improvement_candidates
     SET status = 'archived', epitaph = ?, archived_at = ?, updated_at = ?
     WHERE id = ? AND status != 'archived'`,
  );

  const get = (id) => {
    if (!Number.isInteger(Number(id))) throw new TypeError('improvements.id: целое обязательно');
    return toImprovement(getStmt.get(Number(id)));
  };

  /** Список по фильтрам: статус (строка или список), путь, лимит. Свежие первыми. */
  const list = ({ status, path: pathValue, limit = 100 } = {}) => {
    const page = Number.isInteger(limit) && limit > 0 ? limit : 100;
    const where = [];
    const values = [];
    if (status !== undefined && status !== null) {
      const statuses = Array.isArray(status) ? status : [status];
      if (!statuses.length) throw new TypeError('improvements.status: пустой список статусов');
      for (const value of statuses) requireStatus(value);
      where.push('status IN (' + statuses.map(() => '?').join(', ') + ')');
      values.push(...statuses);
    }
    if (pathValue !== undefined && pathValue !== null) {
      requirePath(pathValue);
      where.push('path = ?');
      values.push(pathValue);
    }
    const sql = 'SELECT * FROM improvement_candidates'
      + (where.length ? ' WHERE ' + where.join(' AND ') : '')
      + ' ORDER BY id DESC LIMIT ?';
    return db.prepare(sql).all(...values, page).map(toImprovement);
  };

  return {
    get,
    list,
    /** Живой кандидат сигнала (open/active) или null: второй не открывается. */
    liveBySignal: (signal) => toImprovement(liveBySignalStmt.get(String(signal))),
    /** Все живые кандидаты - вход sweep и guard. */
    live: () => liveStmt.all().map(toImprovement),
    /** Сколько улучшений реально работает на пути (бюджет инжекта §15.6). */
    countWorkingPath: (pathValue) => Number(countWorkingPathStmt.get(requirePath(pathValue)).n),
    /** Числа панели/guard: статус -> количество. */
    counts: () => Object.fromEntries(countByStatusStmt.all().map((row) => [row.status, Number(row.n)])),
    /**
     * Открыть кандидата: пока живой кандидат того же сигнала есть, второй не создаётся
     * (частичный уникальный индекс). Повтор возвращает существующего с created: false.
     * @returns {{row: object, created: boolean}}
     */
    open(entry = {}) {
      const signal = requireText(entry.signal, 'improvements.signal');
      const title = requireText(entry.title, 'improvements.title');
      const metric = requireText(entry.metric, 'improvements.metric');
      const direction = entry.direction ?? 'down';
      if (!DIRECTIONS.includes(direction)) throw new TypeError('improvements.direction: up или down');
      const unit = typeof entry.unit === 'string' ? entry.unit : '';
      const baselineFrom = optionalTime(entry.baselineFrom, 'improvements.baselineFrom');
      const baselineTo = optionalTime(entry.baselineTo, 'improvements.baselineTo');
      if (baselineFrom && baselineTo && Date.parse(baselineTo) < Date.parse(baselineFrom)) {
        throw new TypeError('improvements.baseline: baselineTo не раньше baselineFrom');
      }
      const evidence = jsonIds(entry.evidence, 'improvements.evidence');
      const at = entry.createdAt ?? nowIso();
      requireTime(at, 'improvements.createdAt');
      const sourceId = entry.signalCandidateId ?? null;
      if (sourceId !== null && !Number.isInteger(sourceId)) throw new TypeError('improvements.signalCandidateId: целый id или null');
      const result = insertStmt.run(signal, sourceId, title, metric, direction, unit, baselineFrom, baselineTo, evidence, at, at);
      return { row: toImprovement(liveBySignalStmt.get(signal)), created: Number(result.changes) > 0 };
    },
    /**
     * Выбрать РОВНО один путь и пре-регистрировать метрику/окно: только у open, только один раз.
     * Активация ставит дату включения - без неё улучшение не считается включённым.
     * @returns {object} обновлённый кандидат
     */
    choosePath(id, { path: pathValue, pathRef, metric, direction, windowFrom, windowTo, activatedAt } = {}) {
      const row = get(id);
      if (!row) throw new Error('improvements.choosePath: кандидата #' + id + ' нет');
      if (row.status !== 'open') throw new Error('improvements.choosePath: кандидат #' + id + ' уже не open (status=' + row.status + ') - путь выбирается один раз');
      if (row.path !== null) throw new Error('improvements.choosePath: у кандидата #' + id + ' уже есть путь «' + row.path + '» - ровно один путь');
      const pathValueChecked = requirePath(pathValue);
      const ref = requireText(pathRef, 'improvements.pathRef');
      const metricValue = metric === undefined ? row.metric : requireText(metric, 'improvements.metric');
      const dir = direction ?? row.direction;
      if (!DIRECTIONS.includes(dir)) throw new TypeError('improvements.direction: up или down');
      const from = requireTime(windowFrom, 'improvements.windowFrom');
      const to = requireTime(windowTo, 'improvements.windowTo');
      if (Date.parse(to) <= Date.parse(from)) throw new TypeError('improvements.window: windowTo позже windowFrom');
      const at = requireTime(activatedAt ?? nowIso(), 'improvements.activatedAt');
      if (Date.parse(from) < Date.parse(at)) throw new TypeError('improvements.windowFrom: не раньше даты включения - окно эффекта не смешивается с базой');
      const result = chooseStmt.run(pathValueChecked, ref, metricValue, dir, from, to, at, nowIso(), Number(id));
      if (Number(result.changes) !== 1) throw new Error('improvements.choosePath: переход не применился - состояние кандидата #' + id + ' изменилось');
      return get(id);
    },
    /**
     * Записать эффект: подтверждён - остаётся живым, откачен/просрочен - терминальный статус.
     * Архив в том же вызове (archive: true) требует эпитафию: мёртвое не висит без объяснения.
     */
    recordEffect(id, { decision, effect = null, ci = null, relativePct = null, pPositive = null, nA = 0, nB = 0, reason = '', decidedAt, archive = false, epitaph = null } = {}) {
      const row = get(id);
      if (!row) throw new Error('improvements.recordEffect: кандидата #' + id + ' нет');
      if (row.status !== 'active') throw new Error('improvements.recordEffect: кандидат #' + id + ' не active (status=' + row.status + ') - эффект пишется один раз по окну');
      if (!EFFECT_DECISIONS.includes(decision)) throw new TypeError('improvements.effect.decision: одно из ' + EFFECT_DECISIONS.join('|'));
      if (effect !== null && (typeof effect !== 'number' || !Number.isFinite(effect))) throw new TypeError('improvements.effect.effect: конечное число или null');
      if (ci !== null && (!Array.isArray(ci) || ci.length !== 2 || !ci.every((v) => v === null || Number.isFinite(v)))) {
        throw new TypeError('improvements.effect.ci: [low, high] или null');
      }
      const at = requireTime(decidedAt ?? nowIso(), 'improvements.decidedAt');
      // Эпитафия проверяется ДО записи эффекта: архив без неё не должен оставить полурешённую строку.
      if (archive) requireText(epitaph, 'improvements.epitaph');
      const status = decision === 'confirmed' ? 'confirmed' : 'reverted';
      const payload = { decision, effect, ci, relativePct, pPositive, nA, nB, reason: String(reason ?? ''), at };
      return withTransaction(db, () => {
        effectStmt.run(status, at, JSON.stringify(payload), nowIso(), Number(id));
        return archive ? archiveRow(Number(id), { epitaph, archivedAt: at }) : get(id);
      });
    },
    /** Архив с эпитафией: история остаётся, статус терминальный. Повтор идемпотентен. */
    archive(id, { epitaph, archivedAt } = {}) {
      return archiveRow(Number(id), { epitaph, archivedAt });
    },
  };

  function archiveRow(id, { epitaph, archivedAt } = {}) {
    const row = get(id);
    if (!row) throw new Error('improvements.archive: кандидата #' + id + ' нет');
    if (row.status === 'archived') return row;
    const text = requireText(epitaph, 'improvements.epitaph');
    const at = requireTime(archivedAt ?? nowIso(), 'improvements.archivedAt');
    archiveStmt.run(text, at, nowIso(), id);
    return get(id);
  }
}
