// k4739: метрики экспериментальной петли (§14.1/§15.1) - SQL по журналу events плюс
// кластерный bootstrap по карточкам.
//
// Контракт метрики: { metric, unit, value, n, ci, samples }.
//   value - агрегат окна; n - число карточек-кластеров; ci - доверительный интервал.
// Почему SQL: агрегаты окна считает БД, а не перебор всех событий в памяти.
// Почему bootstrap по карточкам: события одной карточки зависимы, поэтому единица
// пересэмплирования - карточка (кластер), а не отдельное событие; наивный CI по событиям
// был бы ложно узким.
//
// Окно по умолчанию - 30 дней (experiments.calibrationWindow, O.6). Фильтры expId/arm
// позволяют считать ту же метрику отдельно по рукам эксперимента.

export const DEFAULT_WINDOW_DAYS = 30;
export const DEFAULT_BOOTSTRAP_REPS = 1000;
export const DEFAULT_CONFIDENCE = 0.95;
/** Колонки, время в которых считается queue_time (§14.2). */
export const QUEUE_COLUMNS = Object.freeze(['review', 'testing', 'pre_release']);

/** Детерминированный PRNG (mulberry32): bootstrap и бандит воспроизводимы по seed. */
export function mulberry32(seed) {
  let state = Number(seed) >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Медиана (пустой массив - null). */
export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Квантиль по отсортированному массиву (линейная интерполяция, как у numpy). */
export function percentile(sorted, q) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

/**
 * Перцентиль методом ближайшего ранга: элемент с индексом floor(n*q), зажатым в границы.
 * Значение всегда из выборки, в отличие от интерполированного percentile выше. Нужен
 * потребителям, которые уже печатали такое p90 (отчёт метрик, k4903): подмена на
 * интерполяцию меняет числа отчёта.
 */
export function nearestRankPercentile(sorted, q) {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * Math.min(1, Math.max(0, q))));
  return sorted[index];
}

const STATISTICS = Object.freeze({ mean, median });
const aggregate = (values, statistic) => STATISTICS[statistic](values);

/** Одно значение на карточку: несколько замеров карточки усредняются до кластера. */
export function clusterValues(samples) {
  const byCard = new Map();
  for (const sample of samples) {
    const value = typeof sample === 'number' ? sample : sample?.value;
    if (!Number.isFinite(value)) continue;
    const cardId = typeof sample === 'object' && sample?.cardId !== undefined && sample?.cardId !== null
      ? String(sample.cardId)
      : 'system';
    if (!byCard.has(cardId)) byCard.set(cardId, []);
    byCard.get(cardId).push(value);
  }
  return [...byCard.values()].map((values) => mean(values));
}

function bootstrapOptions(options) {
  const statistic = options.statistic ?? 'mean';
  if (!STATISTICS[statistic]) throw new RangeError('metrics.statistic: mean или median, получено «' + statistic + '»');
  const reps = options.reps ?? DEFAULT_BOOTSTRAP_REPS;
  if (!Number.isInteger(reps) || reps <= 0) throw new RangeError('metrics.reps: положительное целое обязательно');
  const confidence = options.confidence ?? DEFAULT_CONFIDENCE;
  if (!(confidence > 0 && confidence < 1)) throw new RangeError('metrics.confidence: между 0 и 1');
  return { statistic, reps, confidence, seed: options.seed ?? 1 };
}

/**
 * Кластерный percentile-bootstrap: пересэмплируем карточки с возвратом, статистику
 * считаем по кластерным значениям. Пустая выборка - честный null, а не ноль.
 */
export function clusterBootstrap(samples, options = {}) {
  const { statistic, reps, confidence, seed } = bootstrapOptions(options);
  const clusters = clusterValues(samples);
  if (!clusters.length) return { value: null, n: 0, ci: [null, null] };
  const value = aggregate(clusters, statistic);
  const rng = mulberry32(seed);
  const distribution = [];
  for (let rep = 0; rep < reps; rep += 1) {
    const draw = [];
    for (let i = 0; i < clusters.length; i += 1) draw.push(clusters[Math.floor(rng() * clusters.length)]);
    distribution.push(aggregate(draw, statistic));
  }
  distribution.sort((a, b) => a - b);
  const alpha = (1 - confidence) / 2;
  return { value, n: clusters.length, ci: [percentile(distribution, alpha), percentile(distribution, 1 - alpha)] };
}

/** Окно запроса: until (или now) и days назад, либо явный since. */
export function windowRange(options = {}) {
  const until = options.until ?? options.now ?? new Date().toISOString();
  const untilMs = Date.parse(until);
  if (!Number.isFinite(untilMs)) throw new TypeError('metrics: until - дата ISO-8601');
  const days = options.days ?? DEFAULT_WINDOW_DAYS;
  if (!Number.isFinite(days) || days <= 0) throw new RangeError('metrics.days: положительное число дней');
  const since = options.since ?? new Date(untilMs - days * 86400000).toISOString();
  if (!Number.isFinite(Date.parse(since))) throw new TypeError('metrics: since - дата ISO-8601');
  return { since, until };
}

/** WHERE окна + фильтров expId/arm; alias - для JOIN по псевдониму таблицы events. */
function eventFilter(options, extra = [], alias = '') {
  const { since, until } = windowRange(options);
  const prefix = alias ? alias + '.' : '';
  const where = [prefix + 'ts >= ?', prefix + 'ts <= ?'];
  const params = [since, until];
  if (options.expId !== undefined && options.expId !== null) {
    where.push(prefix + 'exp_id = ?');
    params.push(String(options.expId));
  }
  if (options.arm !== undefined && options.arm !== null) {
    if (options.arm !== 0 && options.arm !== 1) throw new RangeError('metrics.arm: 0 или 1');
    where.push(prefix + 'arm = ?');
    params.push(options.arm);
  }
  return { where: where.concat(extra), params };
}

/** Карточки, у которых в окне есть хоть одно событие: знаменатель count-метрик. */
function cardUniverse(db, options) {
  const { where, params } = eventFilter(options);
  const rows = db.prepare('SELECT DISTINCT card_id AS cardId FROM events WHERE ' + where.join(' AND ')).all(...params);
  return new Set(rows.map((row) => row.cardId ?? 'system'));
}

/** Счётчики по карточкам для count-метрик: нули у карточек без событий нужного вида. */
function countSamples(db, options, kinds) {
  const filter = eventFilter(options, ['kind IN (' + kinds.map(() => '?').join(',') + ')']);
  const rows = db.prepare('SELECT card_id AS cardId, COUNT(*) AS hits FROM events WHERE '
    + filter.where.join(' AND ') + ' GROUP BY card_id').all(...filter.params, ...kinds);
  const counts = new Map(rows.map((row) => [row.cardId ?? 'system', Number(row.hits)]));
  const cards = new Set([...cardUniverse(db, options), ...counts.keys()]);
  return [...cards].map((cardId) => ({ cardId, value: counts.get(cardId) ?? 0 }));
}

function metricResult(metric, unit, samples, options) {
  return { metric, unit, ...clusterBootstrap(samples, options), samples };
}

/** integrate_refusal_rate = отказы интеграции / попытки интеграции (§15.1). */
export function integrateRefusalRate(db, options = {}) {
  const { where, params } = eventFilter(options, ["kind IN ('integrate_attempt','integrate_ok','integrate_refusal')"]);
  const rows = db.prepare(`SELECT card_id AS cardId,
      SUM(CASE WHEN kind = 'integrate_refusal' THEN 1 ELSE 0 END) AS refusals,
      COUNT(*) AS attempts
    FROM events WHERE ${where.join(' AND ')} GROUP BY card_id`).all(...params);
  const samples = rows
    .filter((row) => Number(row.attempts) > 0)
    .map((row) => ({ cardId: row.cardId ?? 'system', value: Number(row.refusals) / Number(row.attempts) }));
  return metricResult('integrate_refusal_rate', 'ratio', samples, options);
}

/** rework_rate = карточки с возвратом (review_return / упавший test_verdict) / карточки со сдачей (§14.2). */
export function reworkRate(db, options = {}) {
  const { where, params } = eventFilter(options, ["kind IN ('ready_for_accept','review_return','test_verdict')"]);
  const rows = db.prepare(`SELECT card_id AS cardId,
      MAX(CASE WHEN kind = 'ready_for_accept' THEN 1 ELSE 0 END) AS ready,
      MAX(CASE WHEN kind = 'review_return'
          OR (kind = 'test_verdict' AND json_extract(payload_json, '$.verdict') = 'fail') THEN 1 ELSE 0 END) AS reworked
    FROM events WHERE ${where.join(' AND ')} GROUP BY card_id`).all(...params);
  const samples = rows
    .filter((row) => Number(row.ready) === 1)
    .map((row) => ({ cardId: row.cardId ?? 'system', value: Number(row.reworked) }));
  return metricResult('rework_rate', 'ratio', samples, options);
}

/** guard_hits[rule] = попадания guard по конкретному правилу на карточку (§15.1). */
export function guardHits(db, options = {}) {
  const rule = options.rule;
  if (typeof rule !== 'string' || !rule.trim()) throw new TypeError('metrics.guard_hits: rule обязателен');
  const { where, params } = eventFilter(options, ["kind = 'guard_hit'", "json_extract(payload_json, '$.rule') = ?"]);
  const rows = db.prepare('SELECT card_id AS cardId, COUNT(*) AS hits FROM events WHERE '
    + where.join(' AND ') + ' GROUP BY card_id').all(...params, rule);
  const counts = new Map(rows.map((row) => [row.cardId ?? 'system', Number(row.hits)]));
  const cards = new Set([...cardUniverse(db, options), ...counts.keys()]);
  const samples = [...cards].map((cardId) => ({ cardId, value: counts.get(cardId) ?? 0 }));
  return metricResult('guard_hits[' + rule + ']', 'hits/card', samples, options);
}

/**
 * ci_red + MTTR: доля красных прогонов и медианное время до зелёного (§14.2).
 * CI живёт на ветке, поэтому кластер - карточка, а у системных событий - ветка.
 */
export function ciRedMttr(db, options = {}) {
  const { where, params } = eventFilter(options, ["kind IN ('ci_red','ci_green')"]);
  const rows = db.prepare('SELECT id, ts, kind, card_id AS cardId, payload_json AS payload FROM events WHERE '
    + where.join(' AND ') + ' ORDER BY ts, id').all(...params);
  const counts = new Map();
  const pendingRed = new Map();
  const mttrSamples = [];
  for (const row of rows) {
    let payload;
    try { payload = row.payload ? JSON.parse(row.payload) : {}; } catch { payload = {}; }
    const branch = typeof payload.branch === 'string' && payload.branch ? payload.branch : 'unknown';
    const cluster = row.cardId ?? 'ci:' + branch;
    const counter = counts.get(cluster) ?? { red: 0, green: 0 };
    if (row.kind === 'ci_red') {
      counter.red += 1;
      if (!pendingRed.has(branch)) pendingRed.set(branch, { ts: row.ts, cluster });
    } else {
      counter.green += 1;
      const red = pendingRed.get(branch);
      if (red) {
        const seconds = (Date.parse(row.ts) - Date.parse(red.ts)) / 1000;
        if (Number.isFinite(seconds) && seconds >= 0) mttrSamples.push({ cardId: red.cluster, value: seconds / 60 });
        pendingRed.delete(branch);
      }
    }
    counts.set(cluster, counter);
  }
  const redSamples = [...counts.entries()].map(([cardId, counter]) => ({
    cardId, value: counter.red / (counter.red + counter.green),
  }));
  const result = metricResult('ci_red', 'ratio', redSamples, options);
  const mttr = clusterBootstrap(mttrSamples, { ...bootstrapOptions(options), statistic: 'median' });
  return { ...result, mttr: { unit: 'min', ...mttr } };
}

/** agent_churn = (agent_fail + agent_respawn + agent_ttl) на 10 карточек (§14.2). */
export function agentChurn(db, options = {}) {
  const samples = countSamples(db, options, ['agent_fail', 'agent_respawn', 'agent_ttl'])
    .map((sample) => ({ ...sample, value: sample.value * 10 }));
  return metricResult('agent_churn', 'events/10 cards', samples, options);
}

/** start_lag = минуты от spawn_assigned до первого stage той же карточки (§14.2). */
export function startLag(db, options = {}) {
  const spawn = eventFilter(options, ["s.kind = 'spawn_assigned'"], 's');
  const stage = eventFilter(options, ["e.kind = 'stage'", 'e.ts >= s.ts'], 'e');
  const rows = db.prepare(`SELECT s.id AS spawnId, s.card_id AS cardId, s.ts AS spawnTs, MIN(e.ts) AS firstStage
    FROM events s JOIN events e ON e.card_id = s.card_id
    WHERE ${spawn.where.join(' AND ')} AND ${stage.where.join(' AND ')}
    GROUP BY s.id`).all(...spawn.params, ...stage.params);
  const samples = rows.map((row) => ({
    cardId: row.cardId ?? 'system',
    value: (Date.parse(row.firstStage) - Date.parse(row.spawnTs)) / 60000,
  }));
  return metricResult('start_lag', 'min', samples, { ...options, statistic: options.statistic ?? 'median' });
}

/** queue_time = минуты карточки в review/testing/pre_release по column_enter/leave (§14.2). */
export function queueTime(db, options = {}) {
  const { where, params } = eventFilter(options, ["kind IN ('column_enter','column_leave')"]);
  const rows = db.prepare('SELECT id, ts, kind, card_id AS cardId, payload_json AS payload FROM events WHERE '
    + where.join(' AND ') + ' ORDER BY ts, id').all(...params);
  const open = new Map();
  const totals = new Map();
  for (const row of rows) {
    let payload;
    try { payload = row.payload ? JSON.parse(row.payload) : {}; } catch { payload = {}; }
    const cardId = row.cardId ?? 'system';
    if (row.kind === 'column_enter') {
      if (!QUEUE_COLUMNS.includes(payload.to)) continue;
      const perCard = open.get(cardId) ?? new Map();
      perCard.set(payload.to, row.ts);
      open.set(cardId, perCard);
    } else {
      const entered = open.get(cardId)?.get(payload.from);
      if (!entered) continue;
      const minutes = (Date.parse(row.ts) - Date.parse(entered)) / 60000;
      if (Number.isFinite(minutes) && minutes >= 0) totals.set(cardId, (totals.get(cardId) ?? 0) + minutes);
      open.get(cardId).delete(payload.from);
    }
  }
  const samples = [...totals.entries()].map(([cardId, value]) => ({ cardId, value }));
  return metricResult('queue_time', 'min', samples, { ...options, statistic: options.statistic ?? 'median' });
}

/** provider_errors = ошибки провайдера на карточку (§15.1). */
export function providerErrors(db, options = {}) {
  return metricResult('provider_errors', 'errors/card', countSamples(db, options, ['provider_error']), options);
}

/** Виды событий-сбоев (O.2): ошибка агента - это вид события, а не разбор payload. */
const ERROR_EVENT_KINDS = new Set([
  'provider_error', 'agent_fail', 'tick_error', 'gate_failed',
  'integrate_refusal', 'ci_red', 'pr_ci_red', 'pr_ci_timeout',
]);

/**
 * Владелец события: агент потока, если он записан, иначе актор роли (O.2).
 * Строка принадлежит ровно одному владельцу, поэтому отчёты агентов не смешиваются.
 */
const EVENT_OWNER = "COALESCE(NULLIF(agent, ''), actor)";

/** Позднее из двух времён журнала: неразобранное время не вытесняет разобранное. */
function latestIso(current, candidate) {
  if (!candidate) return current;
  if (!current) return candidate;
  const next = Date.parse(candidate);
  const best = Date.parse(current);
  if (!Number.isFinite(next)) return current;
  return !Number.isFinite(best) || next > best ? candidate : current;
}

/**
 * Активность одного агента за окно: события по типам, замеры с минутами, ошибки и
 * последняя активность. Владелец события - EVENT_OWNER (agent, иначе actor), замеры
 * ищутся по measurements.agent. arm фильтрует только события: у замеров колонки руки нет.
 * Открытый замер входит в count, но минут не даёт - его финиш ещё не известен.
 */
export function agentActivity(db, options = {}) {
  const agentId = typeof options.agentId === 'string' ? options.agentId.trim() : '';
  if (!agentId) throw new TypeError('metrics.agentActivity: agentId - непустая строка');
  const arm = options.arm ?? null;
  if (arm !== null && arm !== 0 && arm !== 1) throw new RangeError('metrics.agentActivity.arm: 0, 1 или null');
  const { since, until } = windowRange(options);

  const eventWhere = [EVENT_OWNER + ' = ?', 'ts >= ?', 'ts <= ?'];
  const eventParams = [agentId, since, until];
  if (arm !== null) {
    eventWhere.push('arm = ?');
    eventParams.push(arm);
  }
  const where = eventWhere.join(' AND ');
  const events = db.prepare('SELECT kind AS type, COUNT(*) AS count FROM events WHERE ' + where
    + ' GROUP BY kind ORDER BY count DESC, kind').all(...eventParams)
    .map((row) => ({ type: row.type, count: Number(row.count) }));
  let lastAt = db.prepare('SELECT MAX(ts) AS ts FROM events WHERE ' + where).get(...eventParams)?.ts ?? null;

  const measureRows = db.prepare('SELECT start_ts AS startTs, finish_ts AS finishTs FROM measurements'
    + ' WHERE agent = ? AND start_ts >= ? AND start_ts <= ?').all(agentId, since, until);
  let totalMin = 0;
  for (const row of measureRows) {
    lastAt = latestIso(lastAt, row.finishTs ?? row.startTs);
    const start = Date.parse(row.startTs);
    const finish = row.finishTs === null ? NaN : Date.parse(row.finishTs);
    if (Number.isFinite(start) && Number.isFinite(finish) && finish >= start) totalMin += (finish - start) / 60000;
  }

  return {
    events,
    measures: { count: measureRows.length, totalMin: Math.round(totalMin * 10) / 10 },
    errors: events.filter((event) => ERROR_EVENT_KINDS.has(event.type)),
    lastAt,
  };
}

/** Реестр метрик петли: имя -> функция. guard_hits требует options.rule. */
export const METRIC_QUERIES = Object.freeze({
  integrate_refusal_rate: integrateRefusalRate,
  rework_rate: reworkRate,
  guard_hits: guardHits,
  ci_red: ciRedMttr,
  agent_churn: agentChurn,
  start_lag: startLag,
  queue_time: queueTime,
  provider_errors: providerErrors,
});

/** Один вход для сервиса метрик: неизвестная метрика - ошибка, а не тихий null. */
export function queryMetric(db, name, options = {}) {
  const query = METRIC_QUERIES[name];
  if (!query) throw new RangeError('metrics.query: неизвестная метрика «' + name + '» (есть: ' + Object.keys(METRIC_QUERIES).join(', ') + ')');
  return query(db, options);
}
