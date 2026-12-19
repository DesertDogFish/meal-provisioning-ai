// k4757: живой статус агента (§13.6) - из инфраструктуры, а не из heartbeat агента.
//
// Источники: lease heartbeat worktree, время последней записи в журнал событий/замер и
// runtime-сессии сабагентов, если хост их отдаёт (спайк L.4). Сервис ничего не опрашивает
// сам: данные приходят аргументами, поэтому он проверяется на фейковом heartbeat.
// agents.status кэшируется writer-портом (agents.recordLive, контракт §7.2): сам
// репозиторий живого статуса - слой хранилища, а не сервис.
import { attributionContext } from '../experiments/effective-settings.mjs';
import { readLeases } from '../worktree-lease.mjs';
import { AGENT_LIVE_DEFAULT_TTL_MIN } from '../store/agent-live.mjs';

/** Статусы живого агента в панели: идёт / ждёт / висит / упал. */
export const LIVE_STATUSES = Object.freeze(['running', 'idle', 'stale', 'dead']);

/** Причины agent_fail (O.2): сессия упала, недоступна, не отвечает дольше TTL. */
export const AGENT_FAIL_REASONS = Object.freeze(['crashed', 'unavailable', 'timeout']);

export const DEFAULT_STALE_PING_MIN = 10;
export const DEFAULT_TTL_MIN = 60;

const toDate = (now) => (now instanceof Date ? now : new Date(now));
const iso = (now) => toDate(now).toISOString();

/** Максимум из ISO-времён: последний контакт - самый свежий из всех источников. */
function latestIso(values) {
  let best = null;
  for (const value of values) {
    const ms = Date.parse(String(value ?? ''));
    if (Number.isFinite(ms) && (best === null || ms > best.ms)) best = { ms, iso: new Date(ms).toISOString() };
  }
  return best?.iso ?? null;
}

/** Шаблонный пинг зависшему агенту: без генерации модели, ответ разбирается регуляркой. */
export function pingMessage({ agent, minutes }) {
  return '[live-status] ' + agent + ': нет действий ' + minutes + ' мин. '
    + 'Ответь одной строкой: status=<running|idle|blocked> next=<что делаешь>';
}

/** Формат ответа агента на пинг - без модели: status=<...> next=<...>. */
export const PING_REPLY_PATTERN = /^\s*status=(running|idle|blocked)\s+next=(.+?)\s*$/;

/** Разбор ответа на пинг: ok только при точном формате. */
export function parsePingReply(text) {
  const match = PING_REPLY_PATTERN.exec(String(text ?? ''));
  return match ? { ok: true, status: match[1], next: match[2] } : { ok: false };
}

/**
 * Классификация одного агента по времени.
 * dead: сессия закрыта/недоступна или контакта нет дольше TTL (§13.2 maxSessionMinutes);
 * stale: живой, но действий нет дольше stalePingMin - пинг; idle: сессия жива без действий;
 * running: свежие действия.
 */
export function classifyLive({
  now = new Date(),
  lastSeenAt = null,
  lastActionAt = null,
  sessionStatus = null,
  stalePingMin = DEFAULT_STALE_PING_MIN,
  ttlMin = DEFAULT_TTL_MIN,
} = {}) {
  const nowMs = toDate(now).getTime();
  const seenMs = Date.parse(String(lastSeenAt ?? ''));
  const actionMs = Date.parse(String(lastActionAt ?? ''));
  const seenMin = Number.isFinite(seenMs) ? (nowMs - seenMs) / 60000 : Infinity;
  const actionMin = Number.isFinite(actionMs) ? (nowMs - actionMs) / 60000 : Infinity;
  if (sessionStatus === 'closed') return { status: 'dead', reason: 'crashed', minutes: seenMin };
  if (sessionStatus === 'unavailable') return { status: 'dead', reason: 'unavailable', minutes: seenMin };
  if (seenMin > ttlMin) return { status: 'dead', reason: 'timeout', minutes: seenMin };
  if (actionMin > stalePingMin) return { status: 'stale', minutes: actionMin };
  if (sessionStatus === 'idle') return { status: 'idle', minutes: actionMin };
  return { status: 'running', minutes: actionMin };
}

/** Метка последнего действия для панели: инструмент/этап из события, иначе замер. */
function actionLabel(event, measurement) {
  if (event) {
    const stage = event.payload?.stage;
    if (stage) return 'stage:' + stage;
    const tool = event.payload?.tool;
    if (tool) return 'tool:' + tool;
    return event.kind;
  }
  return measurement ? 'measurement' : 'created';
}

/** Один агент: последние контакты, классификация и производные записи/пинг/сбой. */
function agentSnapshot({ store, agent, lease, event, measurement, session, at, stalePingMin, ttlMin }) {
  const lastSeenAt = latestIso([agent.createdAt, lease?.heartbeat, event?.ts, measurement?.startTs, measurement?.finishTs, session?.lastSeenAt]);
  const lastActionAt = latestIso([event?.ts, measurement?.startTs, measurement?.finishTs]) ?? agent.createdAt;
  const cardId = event?.cardId ?? store.cards.list().find((card) => card.currentAgent === agent.name)?.id ?? null;
  const classified = classifyLive({
    now: at, lastSeenAt, lastActionAt, sessionStatus: session?.status ?? null, stalePingMin, ttlMin,
  });
  const minutes = Math.max(0, Math.round(classified.minutes));
  const record = {
    name: agent.name,
    baseName: agent.baseName,
    model: agent.model,
    status: classified.status,
    lastSeenAt,
    lastActionAt,
    lastActionLabel: actionLabel(event, measurement),
    cardId,
    worktree: lease?.worktree ?? null,
    minutes,
  };
  const failure = classified.status === 'dead'
    ? { agent: agent.name, reason: classified.reason, cardId, worktree: lease?.worktree ?? null, minutes }
    : null;
  const ping = classified.status === 'stale'
    ? { agent: agent.name, minutes, message: pingMessage({ agent: agent.name, minutes }) }
    : null;
  return { record, failure, ping };
}

/**
 * Собрать живой статус всех активных агентов из инфраструктуры.
 *
 * @param {{store: object, now?: Date|string, stalePingMin?: number, ttlMin?: number,
 *   leases?: object[], leaseFile?: string, sessions?: object, eventLimit?: number}} options
 *   sessions - карта имя агента -> {status: 'running'|'idle'|'closed'|'unavailable', lastSeenAt}
 * @returns {{at: string, agents: object[], pings: object[], failures: object[]}}
 */
export function collectAgentStatus(options = {}) {
  const {
    store, now = new Date(), stalePingMin = DEFAULT_STALE_PING_MIN, ttlMin = DEFAULT_TTL_MIN,
    leases = [], leaseFile = null, sessions = {}, eventLimit = 1000,
    heartbeatTtlMin = AGENT_LIVE_DEFAULT_TTL_MIN,
  } = options;
  if (!store) throw new TypeError('collectAgentStatus.store: хранилище обязательно');
  const at = toDate(now);
  const allLeases = leaseFile ? readLeases(leaseFile) : leases;
  const lastByAgent = new Map();
  for (const event of store.events.list({ limit: eventLimit })) {
    if (event.agent && !lastByAgent.has(event.agent)) lastByAgent.set(event.agent, event);
  }
  // k5932: свежий heartbeat из общего store - сессия агента жива, даже если её запустила
  // другая сессия/лид проекта (иначе тик новой сессии мог вывести чужих агентов в dead).
  const liveSessions = new Map();
  if (typeof store.agentLive?.list === 'function') {
    try {
      for (const row of store.agentLive.list({ now: at.toISOString(), ttlMin: heartbeatTtlMin })) {
        if (!row || row.fresh !== true) continue;
        liveSessions.set(row.name, {
          status: row.status === 'running' ? 'running' : 'idle',
          lastSeenAt: row.seenAt,
        });
      }
    } catch { /* сбой heartbeat-таблицы не должен ронять отчёт store */ }
  }

  const agents = [];
  const pings = [];
  const failures = [];
  for (const agent of store.agents.listActive()) {
    const snapshot = agentSnapshot({
      store,
      agent,
      lease: (allLeases ?? []).find((item) => item.owner === agent.name) ?? null,
      event: lastByAgent.get(agent.name) ?? null,
      measurement: store.measurements.list({ agent: agent.name, limit: 1 })[0] ?? null,
      session: sessions[agent.name] ?? liveSessions.get(agent.name) ?? null,
      at, stalePingMin, ttlMin,
    });
    if (snapshot.failure && !AGENT_FAIL_REASONS.includes(snapshot.failure.reason)) {
      throw new TypeError('agent_fail.reason: неизвестная причина «' + snapshot.failure.reason + '»');
    }
    agents.push(snapshot.record);
    if (snapshot.failure) failures.push(snapshot.failure);
    if (snapshot.ping) pings.push(snapshot.ping);
  }
  return { at: iso(at), agents, pings, failures };
}

/**
 * Записать собранный статус: кэш агентов (writer), события agent_fail и пинг зависшим.
 * Мёртвые агенты уходят в retired (§13.6), пересоздание задания - забота spawn по событию.
 *
 * @param {{store: object, report: object, now?: Date|string,
 *   recordLive?: Function|null, sendPing?: Function|null, settings?: object|null}} options
 *   recordLive - writer живой строки агента: store.agents.recordLive (§7.2);
 *   sendPing - доставка шаблонного пинга (хост/оркестратор), без неё пинги только возвращаются;
 *   settings - база настроек для атрибуции A/B (по умолчанию store.settings).
 * @returns {{updated: number, failed: number, pinged: string[]}}
 */
export function applyLiveStatus(options = {}) {
  const { store, report, now = new Date(), recordLive = null, sendPing = null, settings = null } = options;
  if (!store) throw new TypeError('applyLiveStatus.store: хранилище обязательно');
  if (!report || !Array.isArray(report.agents)) throw new TypeError('applyLiveStatus.report: отчёт collectAgentStatus обязателен');
  const write = recordLive ?? store.agents?.recordLive;
  if (typeof write !== 'function') {
    throw new TypeError('applyLiveStatus: нужен writer живой строки агента (store.agents.recordLive, контракт §7.2)');
  }
  const at = iso(now);
  // Атрибуция A/B (§15.5): у agent_fail карточка есть не всегда - тогда остаются только правила.
  const baseSettings = settings ?? store.settings?.all?.() ?? {};
  const experiments = store.settings?.experiments?.list?.() ?? [];
  for (const agent of report.agents) {
    write({
      name: agent.name,
      status: agent.status,
      lastSeenAt: agent.lastSeenAt,
      lastActionAt: agent.lastActionAt,
      lastActionLabel: agent.lastActionLabel,
    });
  }
  for (const failure of report.failures) {
    store.events.append({
      kind: 'agent_fail',
      ts: at,
      cardId: failure.cardId ?? null,
      agent: failure.agent,
      ...attributionContext(baseSettings, { experiments, cardId: failure.cardId ?? null }),
      payload: { reason: failure.reason, agent: failure.agent, worktree: failure.worktree ?? null },
    });
    store.agents.retire(failure.agent, at);
  }
  const pinged = [];
  if (typeof sendPing === 'function') {
    for (const ping of report.pings) {
      sendPing(ping);
      pinged.push(ping.agent);
    }
  }
  return { updated: report.agents.length, failed: report.failures.length, pinged };
}
