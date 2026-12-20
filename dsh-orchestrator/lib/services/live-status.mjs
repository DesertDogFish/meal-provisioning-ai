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
import { closedColumnIds, isClosedCard } from '../card-closure.mjs';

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

/**
 * Реальная потеря работы: у агента открытый замер, а его карточка не закрыта.
 * Мёртвый агент закрытой карточки или без открытого замера - не провал (k5946):
 * его работа уже сдана/отменена, событие agent_fail только портило бюджет ошибок.
 */
function hasOpenWork({ openMeasurement, cardById, closedIds }) {
  if (!openMeasurement || !openMeasurement.cardId) return false;
  const card = cardById.get(openMeasurement.cardId);
  return Boolean(card) && !isClosedCard(card, closedIds);
}

/** Один агент: последние контакты, классификация и производные записи/пинг/сбой/тихий уход. */
function agentSnapshot({
  agent, lease, event, measurement, openMeasurement, assignedCard, cardById, closedIds,
  session, at, stalePingMin, ttlMin, resumable = null,
}) {
  const lastSeenAt = latestIso([agent.createdAt, lease?.heartbeat, event?.ts, measurement?.startTs, measurement?.finishTs, session?.lastSeenAt]);
  const lastActionAt = latestIso([event?.ts, measurement?.startTs, measurement?.finishTs]) ?? agent.createdAt;
  const cardId = event?.cardId ?? assignedCard?.id ?? null;
  let classified = classifyLive({
    now: at, lastSeenAt, lastActionAt, sessionStatus: session?.status ?? null, stalePingMin, ttlMin,
  });
  // k5950: сессия жива/возобновляема (inactive в дереве DSH) - агент не мёртв, а ждёт
  // восстановления; иначе тик после рестарта хоронил бы его по TTL/agent_fail.
  if (resumable?.has?.(agent.name) && session?.status !== 'closed' && session?.status !== 'unavailable') {
    classified = { status: classified.status === 'running' ? 'running' : 'idle', minutes: classified.minutes };
  }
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
  const dead = classified.status === 'dead';
  const realFailure = dead && hasOpenWork({ openMeasurement, cardById, closedIds });
  const failure = realFailure
    ? { agent: agent.name, reason: classified.reason, cardId: openMeasurement.cardId ?? cardId, worktree: lease?.worktree ?? null, minutes }
    : null;
  // k5946: мёртвый без открытой работы уходит тихо - retire без agent_fail и без строки провала.
  const retire = dead && !realFailure;
  const ping = classified.status === 'stale'
    ? { agent: agent.name, minutes, message: pingMessage({ agent: agent.name, minutes }) }
    : null;
  return { record, failure, ping, retire };
}

/**
 * Собрать живой статус всех активных агентов из инфраструктуры.
 *
 * @param {{store: object, now?: Date|string, stalePingMin?: number, ttlMin?: number,
 *   leases?: object[], leaseFile?: string, sessions?: object, eventLimit?: number,
 *   resumable?: Iterable<string>|null}} options
 *   sessions - карта имя агента -> {status: 'running'|'idle'|'closed'|'unavailable', lastSeenAt};
 *   resumable - имена агентов с возобновляемой inactive-сессией (k5950): не dead и не retire
 * @returns {{at: string, agents: object[], pings: object[], failures: object[], retirees: string[]}}
 *   failures - только реальные потери работы (открытый замер на незакрытой карточке, k5946);
 *   retirees - мёртвые без открытой работы: тихий retire без события agent_fail.
 */
export function collectAgentStatus(options = {}) {
  const {
    store, now = new Date(), stalePingMin = DEFAULT_STALE_PING_MIN, ttlMin = DEFAULT_TTL_MIN,
    leases = [], leaseFile = null, sessions = {}, eventLimit = 1000,
    heartbeatTtlMin = AGENT_LIVE_DEFAULT_TTL_MIN, resumable = null,
  } = options;
  if (!store) throw new TypeError('collectAgentStatus.store: хранилище обязательно');
  const resumableSet = resumable === null || resumable === undefined ? null : new Set(resumable);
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

  // Рабочая карточка агента: незакрытая важнее закрытой (как в agent-live.cardOfAgent).
  const closedIds = closedColumnIds(store);
  const cardList = store.cards.list();
  const cardById = new Map(cardList.map((card) => [card.id, card]));
  const assignedByAgent = new Map();
  for (const card of cardList) {
    if (!card.currentAgent) continue;
    const previous = assignedByAgent.get(card.currentAgent);
    if (!previous || (isClosedCard(previous, closedIds) && !isClosedCard(card, closedIds))) {
      assignedByAgent.set(card.currentAgent, card);
    }
  }

  const agents = [];
  const pings = [];
  const failures = [];
  const retirees = [];
  for (const agent of store.agents.listActive()) {
    const snapshot = agentSnapshot({
      agent,
      lease: (allLeases ?? []).find((item) => item.owner === agent.name) ?? null,
      event: lastByAgent.get(agent.name) ?? null,
      measurement: store.measurements.list({ agent: agent.name, limit: 1 })[0] ?? null,
      openMeasurement: store.measurements.list({ agent: agent.name, open: true, limit: 1 })[0] ?? null,
      assignedCard: assignedByAgent.get(agent.name) ?? null,
      cardById,
      closedIds,
      session: sessions[agent.name] ?? liveSessions.get(agent.name) ?? null,
      at, stalePingMin, ttlMin, resumable: resumableSet,
    });
    if (snapshot.failure && !AGENT_FAIL_REASONS.includes(snapshot.failure.reason)) {
      throw new TypeError('agent_fail.reason: неизвестная причина «' + snapshot.failure.reason + '»');
    }
    agents.push(snapshot.record);
    if (snapshot.failure) failures.push(snapshot.failure);
    if (snapshot.retire) retirees.push(agent.name);
    if (snapshot.ping) pings.push(snapshot.ping);
  }
  return { at: iso(at), agents, pings, failures, retirees };
}

/**
 * Записать собранный статус: кэш агентов (writer), события agent_fail и пинг зависшим.
 * Мёртвые агенты уходят в retired (§13.6), пересоздание задания - забота spawn по событию.
 *
 * Мёртвый агент без открытой работы (k5946) уходит тихо: retire без agent_fail -
 * иначе после рестарта хоста история закрытых карточек портит бюджет ошибок.
 *
 * @param {{store: object, report: object, now?: Date|string,
 *   recordLive?: Function|null, sendPing?: Function|null, settings?: object|null}} options
 *   recordLive - writer живой строки агента: store.agents.recordLive (§7.2);
 *   sendPing - доставка шаблонного пинга (хост/оркестратор), без неё пинги только возвращаются;
 *   settings - база настроек для атрибуции A/B (по умолчанию store.settings).
 * @returns {{updated: number, failed: number, retired: number, pinged: string[]}}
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
  const retired = new Set();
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
    retired.add(failure.agent);
  }
  // k5946: тихий уход - без события; уже ушедших по провалу не трогаем второй раз.
  for (const name of report.retirees ?? []) {
    if (retired.has(name)) continue;
    store.agents.retire(name, at);
    retired.add(name);
  }
  const pinged = [];
  if (typeof sendPing === 'function') {
    for (const ping of report.pings) {
      sendPing(ping);
      pinged.push(ping.agent);
    }
  }
  return { updated: report.agents.length, failed: report.failures.length, retired: retired.size, pinged };
}
