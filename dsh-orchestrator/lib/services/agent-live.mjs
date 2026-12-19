// k5932: единый источник liveness субагентов проекта - heartbeat в общем store.
//
// Каждая сессия DSH (её плагин/лид) пишет текущее дерево субагентов в таблицу
// agent_live под своим owner (корневая сессия/лид) и обновляет .dsh/agents-live.json
// объединением всех свежих heartbeat-строк. Панель, агентские инструменты и
// busy/pool читают этот источник, поэтому видят агентов других сессий того же проекта.
import { readLiveAgentsSnapshot, writeLiveAgentsSnapshot } from '../live-agents-snapshot.mjs';
import { AGENT_LIVE_DEFAULT_TTL_MIN } from '../store/agent-live.mjs';

/** TTL heartbeat по умолчанию (мин). */
export const AGENT_LIVE_TTL_MIN = AGENT_LIVE_DEFAULT_TTL_MIN;

const ROLE_PREFIXES = Object.freeze({
  coder: 'coder', review: 'reviewer', reviewer: 'reviewer', test: 'tester', tester: 'tester',
});

const isoOf = (now) => {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) throw new TypeError('agent-live.now: дата не разобрана');
  return date.toISOString();
};

const textOf = (value) => {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text ? text : null;
};

/** Роль агента по baseName/имени: префикс coder-/review-/test- (метка роли). */
export function roleOfAgentName(value) {
  const prefix = String(value ?? '').split('-')[0].toLowerCase();
  return ROLE_PREFIXES[prefix] ?? null;
}

const normalizeStatus = (status) => (status === 'running' ? 'running' : 'inactive');

const isClosedColumn = (store, card) => {
  if (!card) return false;
  if (card.columnId === 'done' || card.columnId === 'archive') return true;
  const title = String(store?.columns?.get?.(card.columnId)?.title
    ?? store?.columns?.list?.().find((column) => column.id === card.columnId)?.title ?? '').trim().toLowerCase();
  return title === 'done' || title === 'archive';
};

/** Карточка агента: необъявленная рабочая важнее закрытой. */
function cardOfAgent(store, name) {
  const cards = typeof store?.cards?.list === 'function' ? store.cards.list() : [];
  const own = cards.filter((card) => card.currentAgent === name);
  return own.find((card) => !isClosedColumn(store, card)) ?? own[0] ?? null;
}

/** Дополнить строку heartbeat карточкой/моделью/ролью из общего store. */
function enrichRow(store, row, fallbackOwner = null) {
  const name = textOf(row?.name);
  if (!name) return null;
  const agent = typeof store?.agents?.get === 'function' ? store.agents.get(name) : null;
  const card = cardOfAgent(store, name);
  const sessionId = textOf(row?.sessionId ?? row?.session_id);
  return {
    name,
    owner: textOf(row?.owner) ?? fallbackOwner?.owner ?? null,
    ownerLabel: textOf(row?.ownerLabel ?? row?.owner_label) ?? fallbackOwner?.ownerLabel ?? null,
    sessionId,
    status: normalizeStatus(row?.status),
    cardId: textOf(row?.cardId ?? row?.card_id) ?? card?.id ?? null,
    model: textOf(row?.model) ?? textOf(agent?.model) ?? textOf(card?.currentModel),
    role: textOf(row?.role) ?? roleOfAgentName(agent?.baseName) ?? roleOfAgentName(name),
    description: textOf(row?.description ?? row?.label),
  };
}

/** Владелец из адаптера сессии: {owner, ownerLabel} или null. */
export function ownerOfAdapter(adapter) {
  if (!adapter || typeof adapter.ownerOf !== 'function') return null;
  let value;
  try {
    value = adapter.ownerOf();
  } catch {
    return null;
  }
  if (typeof value === 'string') {
    const owner = value.trim();
    return owner ? { owner, ownerLabel: owner } : null;
  }
  const owner = textOf(value?.owner);
  if (!owner) return null;
  return { owner, ownerLabel: textOf(value?.ownerLabel) ?? owner };
}

/** Текущие строки своей сессии: ownList, если адаптер различает своё дерево и фолбэк снимка. */
async function currentRowsOf(adapter) {
  const fn = typeof adapter?.ownList === 'function' ? adapter.ownList : adapter?.list;
  if (typeof fn !== 'function') return [];
  try {
    const rows = await fn();
    return Array.isArray(rows)
      ? rows.filter((row) => row && typeof row === 'object' && textOf(row.name))
      : [];
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return [];
  }
}

/** Записать heartbeat своей сессии в общий store; без owner/репозитория - no-op. */
export async function recordSessionHeartbeat({
  store, adapter, rows = null, now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN,
} = {}) {
  const identity = ownerOfAdapter(adapter);
  if (!identity || typeof store?.agentLive?.replaceOwner !== 'function') return null;
  const raw = Array.isArray(rows) ? rows : await currentRowsOf(adapter);
  const retired = (name) => Boolean(store.agents?.get?.(name)?.retiredAt);
  const enriched = raw
    .map((row) => enrichRow(store, row, identity))
    .filter((row) => row && !retired(row.name));
  store.agentLive.replaceOwner({
    owner: identity.owner,
    ownerLabel: identity.ownerLabel,
    rows: enriched,
    now: isoOf(now),
  });
  return { owner: identity.owner, ownerLabel: identity.ownerLabel, count: enriched.length, rows: enriched };
}

/** Все строки heartbeat из store (свежие и протухшие) с защитой от отсутствия репозитория. */
export function readLiveStoreRows({ store, now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN } = {}) {
  if (typeof store?.agentLive?.list !== 'function') return [];
  try {
    return store.agentLive.list({ now: isoOf(now), ttlMin });
  } catch {
    return [];
  }
}

/**
 * Свести heartbeat всех сессий и текущее дерево своей сессии в карту по имени.
 * Свежая запись важнее протухшей; при равенстве - текущая сессия/более новая.
 *
 * @returns {{currentOwner: {owner: string, ownerLabel: string}|null,
 *   byName: Map<string, object>, freshNames: Set<string>, currentNames: Set<string>}}
 */
export function collectLiveSources({
  store, currentRows = [], adapter = null, now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN,
} = {}) {
  const atIso = isoOf(now);
  const currentOwner = ownerOfAdapter(adapter);
  const retired = (name) => Boolean(store?.agents?.get?.(name)?.retiredAt);
  const byName = new Map();

  const consider = (row) => {
    if (!row || retired(row.name)) return;
    const existing = byName.get(row.name);
    if (!existing) { byName.set(row.name, row); return; }
    if (row.fresh && !existing.fresh) { byName.set(row.name, row); return; }
    if (!row.fresh && existing.fresh) return;
    if (row.fresh && existing.fresh) {
      const rowSeen = Date.parse(row.seenAt ?? '') || 0;
      const existingSeen = Date.parse(existing.seenAt ?? '') || 0;
      if (rowSeen > existingSeen
        || (rowSeen === existingSeen && row.status === 'running' && existing.status !== 'running')
        || (rowSeen === existingSeen && row.source === 'current' && existing.source !== 'current')) {
        byName.set(row.name, row);
      }
    }
  };

  for (const row of readLiveStoreRows({ store, now, ttlMin })) {
    consider({
      name: row.name,
      owner: row.owner ?? null,
      ownerLabel: row.ownerLabel ?? row.owner ?? null,
      sessionId: row.sessionId ?? null,
      status: normalizeStatus(row.status),
      cardId: row.cardId ?? null,
      model: row.model ?? null,
      role: row.role ?? null,
      description: row.description ?? null,
      seenAt: row.seenAt,
      ageMin: row.ageMin ?? 0,
      fresh: row.fresh === true,
      source: 'store',
      local: Boolean(currentOwner && row.owner === currentOwner.owner),
    });
  }

  const currentNames = new Set();
  for (const raw of Array.isArray(currentRows) ? currentRows : []) {
    const isSnapshot = raw?.source === 'snapshot';
    const enriched = enrichRow(store, raw, isSnapshot ? null : currentOwner);
    if (!enriched || retired(enriched.name)) continue;
    currentNames.add(enriched.name);
    consider({
      ...enriched,
      seenAt: atIso,
      ageMin: 0,
      fresh: true,
      source: isSnapshot ? 'snapshot' : 'current',
      local: true,
    });
  }

  const freshNames = new Set([...byName.values()].filter((row) => row.fresh).map((row) => row.name));
  return { currentOwner, byName, freshNames, currentNames };
}

/**
 * Обновить heartbeat своей сессии, собрать свежих агентов всех сессий и
 * переписать .dsh/agents-live.json объединением (для синхронного guard/drift CLI).
 * Без root снимок не пишется. Нет источников - снимок становится пустым (старое не живёт вечно).
 */
export async function refreshSessionLiveness({
  store, adapter, root = null, now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN,
} = {}) {
  const raw = await currentRowsOf(adapter);
  const recorded = await recordSessionHeartbeat({ store, adapter, rows: raw, now, ttlMin });
  if (!root) return { owner: recorded?.owner ?? null, rows: [], snapshot: null };
  const byName = new Map();
  const add = (row) => {
    if (!row || typeof row.name !== 'string' || !row.name.trim()) return;
    const name = row.name.trim();
    if (store?.agents?.get?.(name)?.retiredAt) return;
    const existing = byName.get(name);
    if (!existing || (row.status === 'running' && existing.status !== 'running')) {
      byName.set(name, { name, status: row.status === 'running' ? 'running' : 'inactive' });
    }
  };
  for (const row of readLiveStoreRows({ store, now, ttlMin })) {
    if (row.fresh) add(row);
  }
  const identity = ownerOfAdapter(adapter);
  for (const row of raw) {
    add(enrichRow(store, row, identity));
  }
  const rows = [...byName.values()];
  writeLiveAgentsSnapshot({ root, rows, now: new Date(isoOf(now)).getTime() });
  return { owner: recorded?.owner ?? null, rows, snapshot: root };
}

/**
 * Обновить heartbeat всех запомненных сессий/лидов (один плагин на процесс DSH):
 * каждой сессии - свой owner и её дерево субагентов; снимок - объединение store.
 * Адаптер без callers (или пустой список) - обычный refreshSessionLiveness.
 */
export async function refreshAllSessionLiveness({
  store, adapter, root = null, now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN,
} = {}) {
  const callers = typeof adapter?.callers === 'function' ? adapter.callers() : null;
  if (!Array.isArray(callers) || callers.length === 0 || typeof adapter?.list !== 'function') {
    return refreshSessionLiveness({ store, adapter, root, now, ttlMin });
  }
  const atIso = isoOf(now);
  const ownRows = [];
  for (const caller of callers) {
    const identity = ownerOfAdapter({
      ownerOf: () => (typeof adapter.ownerOf === 'function' ? adapter.ownerOf(caller) : null),
    });
    let raw = [];
    try {
      const rows = await adapter.list(caller);
      raw = Array.isArray(rows) ? rows : [];
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      raw = [];
    }
    const enriched = raw
      .map((row) => enrichRow(store, row, identity))
      .filter((row) => row && !store?.agents?.get?.(row.name)?.retiredAt);
    if (identity && typeof store?.agentLive?.replaceOwner === 'function') {
      store.agentLive.replaceOwner({
        owner: identity.owner, ownerLabel: identity.ownerLabel, rows: enriched, now: atIso,
      });
    }
    ownRows.push(...enriched);
  }
  if (!root) return { rows: ownRows, snapshot: null };
  const byName = new Map();
  const add = (row) => {
    if (!row || typeof row.name !== 'string' || !row.name.trim()) return;
    const name = row.name.trim();
    if (store?.agents?.get?.(name)?.retiredAt) return;
    const existing = byName.get(name);
    if (!existing || (row.status === 'running' && existing.status !== 'running')) {
      byName.set(name, { name, status: row.status === 'running' ? 'running' : 'inactive' });
    }
  };
  for (const row of readLiveStoreRows({ store, now, ttlMin })) {
    if (row.fresh) add(row);
  }
  for (const row of ownRows) add(row);
  const rows = [...byName.values()];
  writeLiveAgentsSnapshot({ root, rows, now: new Date(atIso).getTime() });
  return { rows, snapshot: root };
}

/** Свежие живые агенты всех сессий (для busy/pool): одна строка на имя. */
export function freshLiveAgents({ store, now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN, adapter = null } = {}) {
  const live = collectLiveSources({ store, currentRows: [], adapter, now, ttlMin });
  return [...live.byName.values()].filter((row) => row.fresh);
}

/** Есть ли свежий heartbeat (для проверки после протухания). */
export function hasFreshLive({ store, name, now = new Date(), ttlMin = AGENT_LIVE_TTL_MIN } = {}) {
  if (typeof store?.agentLive?.find !== 'function') return false;
  try {
    return store.agentLive.find(name, { now: isoOf(now), ttlMin }).some((row) => row.fresh);
  } catch {
    return false;
  }
}
