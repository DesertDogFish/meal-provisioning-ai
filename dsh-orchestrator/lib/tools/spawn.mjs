/**
 * Инструменты спавна и живого статуса: spawn_request / agent_status / agent_ping (§O.5, §13.6).
 *
 * Слой - адаптер, а не второй решатель: назначение этапа считает сервис
 * services/spawn.mjs (chooseForStage: колонка роли, prev, WIP ревью, бюджет ошибок,
 * стоп, слоты по моделям), живой статус - services/live-status.mjs
 * (collectAgentStatus по инфраструктуре: lease, журнал, замеры, сессии хоста).
 * Инструмент валидирует аргументы, достаёт карточку/агента из store и переводит
 * отказы в коды CARD_NOT_FOUND, AGENT_NOT_FOUND, INVALID_ARGUMENT, CONFIG.
 *
 * spawn_request отвечает решением, а не действием:
 *   {decision:'assigned', cardId, agent, model, role, worktree, slot, pendingAck, reused}
 *   | {decision:'idle', reason, detail} - idle не ошибка: «ждать» тоже ответ сервиса.
 * agent_ping не отправляет пинг: он возвращает готовый шаблон, доставка - забота хоста.
 */
import fs from 'node:fs';
import path from 'node:path';

import { SPAWN_ROLES, chooseForStage } from '../services/spawn.mjs';
import { releaseStoppedAgent } from '../services/agent-release.mjs';
import { readLeases } from '../worktree-lease.mjs';
import {
  AGENT_LIVE_TTL_MIN, collectLiveSources, ownerOfAdapter, recordSessionHeartbeat,
} from '../services/agent-live.mjs';
import { collectAgentStatus, pingMessage } from '../services/live-status.mjs';
import {
  HANDOVER_ERROR_CODES, HandoverError, detectStalled, handover, resolveLeaseFile,
} from '../services/handover.mjs';
import { buildFlowLaunch } from '../services/flow-launch.mjs';
import { planRecovery, recoverFromPlans } from '../services/recovery.mjs';
import { WorktreeToolError, createWorktreeTools } from './worktree.mjs';
import { EVENT_ACTORS } from '../store/events.mjs';

export const RULES_VERSION = '1';

/** Акторы вызова (§16.1) - тот же список, что у журнала событий. */
export const ACTORS = EVENT_ACTORS;

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  AGENT_NOT_FOUND: 'AGENT_NOT_FOUND',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  CONFIG: 'CONFIG',
  SESSION_STOP_UNAVAILABLE: 'SESSION_STOP_UNAVAILABLE',
  SESSION_STOP_FAILED: 'SESSION_STOP_FAILED',
  ...HANDOVER_ERROR_CODES,
});

/** Роль этапа по умолчанию: spawn_request без role - это просьба поднять кодера. */
export const DEFAULT_ROLE = 'coder';

export class SpawnToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SpawnToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new SpawnToolError(code, message);
};

const has = (value) => typeof value === 'function';

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': непустая строка обязательна');
  return value;
};

const optionalText = (value, name) => (value === null || value === undefined ? null : requireText(value, name));

/**
 * Инструменты спавна над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system', agent?: string|null, rulesVersion?: string,
 *   liveAgents?: {list: Function, send?: Function}|null}} params
 *   store - результат openStore; actor - кто просит (§16.1); agent - имя агента-исполнителя:
 *   без аргумента agent_status показывает его собственный статус; rulesVersion - версия
 *   правил, под которой принято решение (возвращается в ответе spawn_request);
 *   liveAgents - адаптер живых субагентов сессии DSH (services/session-agents.mjs):
 *   дополняет реестр store и доставляет пинг живому агенту.
 */
export function createSpawnTools({
  store, actor = 'lead', agent = null, rulesVersion = RULES_VERSION, liveAgents = null, root = null,
  now = () => new Date(), liveTtlMin = AGENT_LIVE_TTL_MIN,
} = {}) {
  const missing = [
    !has(store?.cards?.get) && 'cards.get',
    !has(store?.cards?.list) && 'cards.list',
    !has(store?.cards?.move) && 'cards.move',
    !has(store?.cards?.update) && 'cards.update',
    !has(store?.agents?.get) && 'agents.get',
    !has(store?.agents?.listActive) && 'agents.listActive',
    !has(store?.agents?.register) && 'agents.register',
    !has(store?.events?.list) && 'events.list',
    !has(store?.events?.append) && 'events.append',
    !has(store?.measurements?.list) && 'measurements.list',
    !has(store?.measurements?.activeFor) && 'measurements.activeFor',
    !has(store?.settings?.all) && 'settings.all',
    !has(store?.transaction) && 'transaction',
  ].filter(Boolean);
  if (missing.length) throw new TypeError('createSpawnTools.store: нужен открытый store (' + missing.join(', ') + ')');
  if (!ACTORS.includes(actor)) throw new TypeError('createSpawnTools.actor: один из ' + ACTORS.join(', '));
  if (typeof rulesVersion !== 'string' || !rulesVersion.trim()) {
    throw new TypeError('createSpawnTools.rulesVersion: непустая строка обязательна');
  }
  if (agent !== null && (typeof agent !== 'string' || !agent.trim())) {
    throw new TypeError('createSpawnTools.agent: непустая строка или null');
  }
  if (liveAgents !== null && typeof liveAgents?.list !== 'function') {
    throw new TypeError('createSpawnTools.liveAgents: нужен адаптер {list, send, stop} или null');
  }
  if (root !== null && (typeof root !== 'string' || !root.trim())) {
    throw new TypeError('createSpawnTools.root: непустая строка или null');
  }
  if (typeof now !== 'function') throw new TypeError('createSpawnTools.now: функция часов обязательна');
  const projectRoot = root ?? (typeof store?.file === 'string' && store.file && store.file !== ':memory:'
    ? path.dirname(path.dirname(store.file))
    : null);
  const leaseFileOf = () => (projectRoot ? resolveLeaseFile(projectRoot) : null);

  /**
   * Отказ сервиса на невалидных настройках/данных store - CONFIG: аргументы вызова
   * проверены выше, поэтому TypeError из сервиса говорит о конфигурации, а не о входе.
   */
  const configCall = (tool, fn) => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) {
        fail(ERROR_CODES.CONFIG, tool + ': конфигурация или данные store невалидны - ' + error.message);
      }
      throw error;
    }
  };

  /**
   * k5904: worktree+lease под выбранного агента ДО транзакции назначения.
   * Не git-репозиторий (конфигурация тестов/чужой root) - без worktree, не роняя назначение.
   */
  const canAllocateWorktree = Boolean(projectRoot && projectRoot.trim())
    && (actor === 'user' || actor === 'lead');
  // k5904: если транзакция назначения не прошла после выделения worktree, снимаем
  // выделенное дерево/lease, чтобы не оставить полуназначенную карточку с сиротой.
  let pendingWorktree = null;
  const rollbackWorktree = () => {
    if (!pendingWorktree) return;
    const target = pendingWorktree;
    pendingWorktree = null;
    try {
      createWorktreeTools({ root: projectRoot, store, actor, now })
        .worktreeRemove({ path: target.path, agent: target.owner });
    } catch { /* откат не должен скрывать исходную ошибку */ }
  };
  const allocateWorktree = canAllocateWorktree
    ? (info) => {
      // k5958: после agent_handover у нового агента уже есть worktree+lease (например
      // wt-coder-1d-14 под coder-1d-19) - возвращаем его, а не создаём второе дерево.
      try {
        const leaseFile = resolveLeaseFile(projectRoot);
        const own = leaseFile
          ? readLeases(leaseFile).find((lease) => lease.owner === info.choice.name && lease.worktree)
          : null;
        if (own && fs.existsSync(own.worktree)) return own.worktree;
      } catch { /* нет lease-файла - обычное создание ниже */ }
      const tools = createWorktreeTools({ root: projectRoot, store, actor, now });
      try {
        const added = tools.worktreeAdd({
          agent: info.choice.name,
          name: info.choice.name,
          card: info.card.id,
        });
        pendingWorktree = { path: added.path, owner: info.choice.name };
        return added.path;
      } catch (error) {
        if (error instanceof WorktreeToolError && error.code === 'CONFIG') return null;
        throw error;
      }
    }
    : null;

  /**
   * spawn_request (k5904): решение сервиса assigned|idle с причиной, слотом и моделью,
   * плюс запуск потока целиком: worktree+lease (до назначения), замер (в транзакции
   * назначения), бриф из карточки/Соула/вставок/инжекта store и (если хост даёт API)
   * запуск субагента с готовым промптом и cwd=worktree. Без хост-API возвращает
   * result.launch.subagent - готовые name/cwd/prompt для вызова subagent без ручной сборки.
   * Без cardId решение принимается для карточки null (сервис отвечает idle not_found),
   * role по умолчанию - кодер.
   */
  const spawnRequest = ({ card = null, role = DEFAULT_ROLE } = {}) => {
    const cardId = optionalText(card, 'spawn_request.card');
    const stageRole = requireText(role, 'spawn_request.role');
    if (!SPAWN_ROLES.includes(stageRole)) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'spawn_request.role: одно из ' + SPAWN_ROLES.join('|') + ', получено «' + stageRole + '»');
    }
    const cardRow = cardId === null ? null : store.cards.get(cardId);
    if (cardId !== null && !cardRow) {
      fail(ERROR_CODES.CARD_NOT_FOUND, 'spawn_request.card: карточка «' + cardId + '» не найдена');
    }
    let outcome;
    try {
      outcome = configCall('spawn_request', () => chooseForStage(cardRow, stageRole, {
        store, now: now(), allocateWorktree,
      }));
    } catch (error) {
      rollbackWorktree();
      if (error instanceof WorktreeToolError) fail(error.code, error.message);
      throw error;
    }
    if (!outcome.assigned) pendingWorktree = null;
    const provenance = { requestedBy: actor, rulesVersion };
    if (!outcome.assigned) {
      return { decision: 'idle', reason: outcome.idle.reason, detail: outcome.idle.detail ?? null, ...provenance };
    }
    const assigned = outcome.assigned;
    pendingWorktree = null;
    let launch;
    try {
      launch = buildFlowLaunch({
        store,
        cardId: assigned.cardId,
        role: stageRole,
        agent: assigned.agent,
        model: assigned.model,
        worktree: assigned.worktree,
        branch: assigned.agent,
        pendingAck: assigned.pendingAck,
        now: now(),
        root: projectRoot,
      });
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) {
        fail(ERROR_CODES.CONFIG, 'spawn_request: бриф не собран - ' + error.message);
      }
      throw error;
    }
    const result = { decision: 'assigned', ...assigned, launch, ...provenance };
    if (typeof liveAgents?.start !== 'function') return result;
    const title = typeof cardRow?.title === 'string' && cardRow.title.trim() ? cardRow.title.trim() : assigned.cardId;
    let starting;
    try {
      starting = liveAgents.start({
        provider: 'spawn',
        name: assigned.agent,
        label: title.slice(0, 120),
        cwd: launch.cwd ?? projectRoot ?? undefined,
        prompt: launch.prompt,
        model: assigned.model,
        ...(launch.subagent.agentOptions ? { agentOptions: launch.subagent.agentOptions } : {}),
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return { ...result, subagent: { started: false, error: String(error?.message ?? error) } };
    }
    return Promise.resolve(starting).then(
      (started) => ({
        ...result,
        subagent: {
          started: true,
          name: started?.name ?? assigned.agent,
          childId: started?.childId ?? null,
        },
      }),
      (error) => {
        if (error?.name === 'AbortError') throw error;
        return { ...result, subagent: { started: false, error: String(error?.message ?? error) } };
      },
    );
  };

  /**
   * Живые субагенты сессии: сбой/отсутствие сервиса DSH - не отказ инструмента, а фолбэк
   * на реестр store (панель и тесты работают без хоста).
   */
  const readLiveAgents = async () => {
    if (!liveAgents) return [];
    try {
      const rows = await liveAgents.list();
      return Array.isArray(rows) ? rows.filter((row) => typeof row?.name === 'string' && row.name.trim()) : [];
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return [];
    }
  };

  /** Статус живого DSH-субагента (running|inactive) в статусах §13.6. */
  const sessionStatusOf = (status) => (status === 'running' ? 'running' : 'idle');

  /** k5932: heartbeat своей сессии в общий store (если адаптер знает владельца). */
  const heartbeat = async (at) => {
    if (!liveAgents || typeof store.agentLive?.replaceOwner !== 'function') return null;
    try {
      return await recordSessionHeartbeat({ store, adapter: liveAgents, now: at, ttlMin: liveTtlMin });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return null;
    }
  };

  /** Поля пометки сессии/лида и удалённости агента (другая сессия DSH). */
  const ownerFieldsOf = (row, currentOwner) => {
    if (!row) return {};
    const local = row.local === true
      || Boolean(row.owner && currentOwner && row.owner === currentOwner.owner);
    return {
      ...(row.owner ? { owner: row.owner, ownerLabel: row.ownerLabel ?? row.owner } : {}),
      ...(row.sessionId ? { sessionId: row.sessionId } : {}),
      ...(row.owner ? { remote: !local } : {}),
    };
  };

  /** Запись живого субагента (свежий/протухший heartbeat), которого нет в реестре store. */
  const sessionRecord = ({ row, cardsByAgent, store: db }) => {
    const registered = typeof db?.agents?.get === 'function' ? db.agents.get(row.name) : null;
    const status = row.fresh
      ? (row.status === 'running' ? 'running' : 'idle')
      : (row.status === 'running' ? 'stale' : 'idle');
    return {
      name: row.name,
      baseName: registered?.baseName ?? null,
      model: row.model ?? registered?.model ?? null,
      status,
      lastSeenAt: row.seenAt,
      lastActionAt: null,
      lastActionLabel: row.sessionId ? 'session' : 'heartbeat',
      cardId: row.cardId ?? cardsByAgent.get(row.name) ?? null,
      worktree: null,
      minutes: row.fresh ? 0 : (row.ageMin ?? 0),
      ...ownerFieldsOf(row, null),
      ...(row.fresh ? { live: true } : { live: false, heartbeatStale: true, heartbeatAt: row.seenAt, heartbeatAgeMin: row.ageMin ?? null }),
    };
  };

  /**
   * agent_status: живой статус из collectAgentStatus плюс heartbeat всех сессий DSH
   * (общий store, k5932) и текущее дерево своей сессии/снимок. Свежий субагент важнее
   * реестра store (running у хоста не даёт dead/stale); агент другой сессии виден как
   * активный с пометкой owner/sessionId/remote. Протухший heartbeat не активен.
   * Без фильтров отдаётся полный отчёт (панель «идёт/висит/ждёт/упал»).
   */
  const agentStatus = async ({ agent: requested = null, card = null } = {}) => {
    const cardId = optionalText(card, 'agent_status.card');
    const explicitName = optionalText(requested, 'agent_status.agent');
    const named = explicitName ?? agent;
    const cardRow = cardId === null ? null : store.cards.get(cardId);
    if (cardId !== null && !cardRow) {
      fail(ERROR_CODES.CARD_NOT_FOUND, 'agent_status.card: карточка «' + cardId + '» не найдена');
    }
    const at = now();
    await heartbeat(at);
    const report = configCall('agent_status', () => collectAgentStatus({ store, now: at }));
    const currentRows = await readLiveAgents();
    const live = collectLiveSources({
      store, currentRows, adapter: liveAgents, now: at, ttlMin: liveTtlMin,
    });
    const retired = (name) => Boolean(store.agents.get(name)?.retiredAt);
    const cardsByAgent = new Map();
    for (const cardItem of store.cards.list()) {
      if (cardItem.currentAgent && !cardsByAgent.has(cardItem.currentAgent)) cardsByAgent.set(cardItem.currentAgent, cardItem.id);
    }
    const merged = new Map(report.agents.map((item) => [item.name, item]));
    for (const [name, row] of live.byName) {
      // k5931: retired в store (после handover/retire) не воскресает из heartbeat/дерева сессии.
      if (retired(name)) continue;
      const existing = merged.get(name);
      if (existing) {
        const ownerFields = ownerFieldsOf(row, live.currentOwner);
        if (row.fresh) {
          const status = sessionStatusOf(row.status);
          const nextCard = existing.cardId ?? row.cardId ?? cardsByAgent.get(name) ?? null;
          const nextModel = existing.model ?? row.model ?? null;
          merged.set(name, {
            ...existing,
            status,
            ...(nextCard !== existing.cardId ? { cardId: nextCard } : {}),
            ...(nextModel !== existing.model ? { model: nextModel } : {}),
            ...ownerFields,
            live: true,
            heartbeatAt: row.seenAt,
          });
        } else {
          merged.set(name, {
            ...existing,
            ...ownerFields,
            live: false,
            heartbeatStale: true,
            heartbeatAt: row.seenAt,
            heartbeatAgeMin: row.ageMin ?? null,
          });
        }
        continue;
      }
      const record = sessionRecord({ row, cardsByAgent, store });
      merged.set(name, {
        ...record,
        ...ownerFieldsOf(row, live.currentOwner),
        ...(row.fresh ? { live: true } : {}),
      });
    }
    let agents = [...merged.values()];
    if (named !== null) {
      // Вызывающий субагент известен DSH как sessionId (header.id), а не именем агента:
      // без сопоставления по sessionId agent_status({})/{card} падал на своём же id.
      const match = agents.find((item) => item.name === named || item.sessionId === named);
      if (match) agents = agents.filter((item) => item.name === match.name);
      else if (explicitName !== null) fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_status.agent: живого агента «' + named + '» нет');
    }
    if (cardRow) agents = agents.filter((item) => item.cardId === cardRow.id);
    const names = new Set(agents.map((item) => item.name));
    const sessionNames = new Set([...live.freshNames].filter((name) => !retired(name)));
    const alive = (item) => !sessionNames.has(item.agent);
    const stalls = configCall('agent_status', () => detectStalled({
      store, now: at, leaseFile: leaseFileOf(),
    })).filter((stall) => names.has(stall.agent) && (!cardRow || stall.cardId === cardRow.id));
    const stallByAgent = new Map(stalls.map((stall) => [stall.agent, stall]));
    agents = agents.map((item) => {
      const stall = stallByAgent.get(item.name);
      return stall
        ? { ...item, stalled: true, stallMin: stall.stallMin, stallMinutes: stall.stallMinutes, stallReason: stall.reason }
        : item;
    });
    return {
      at: report.at,
      agents,
      pings: report.pings.filter((item) => names.has(item.agent) && alive(item)),
      failures: report.failures.filter((item) => names.has(item.agent) && alive(item)),
      stalls,
    };
  };

  /**
   * agent_ping: шаблон пинга агенту (pingMessage) - без вызова модели; живому субагенту
   * своей сессии DSH пинг доставляется через subagents.sendMessage (как send_message).
   * Агент ищется среди свежих субагентов всех сессий (store heartbeat, k5932), своей
   * сессии и реестра store; агенту другой сессии пинг честно помечается remote и не
   * притворяется доставленным. Store-only агенту доставка остаётся хосту/оркестратору.
   * Ответ разбирает parsePingReply.
   */
  const agentPing = async ({ agent: requested } = {}) => {
    const name = requireText(requested, 'agent_ping.agent');
    const at = now();
    await heartbeat(at);
    const currentRows = await readLiveAgents();
    const live = collectLiveSources({
      store, currentRows, adapter: liveAgents, now: at, ttlMin: liveTtlMin,
    });
    const own = currentRows.find((session) => session.name === name) ?? null;
    const liveRow = live.byName.get(name) ?? null;
    const freshRow = liveRow?.fresh ? liveRow : null;
    const staleRow = liveRow && !liveRow.fresh ? liveRow : null;
    const known = store.agents.get(name);
    if (!own && !freshRow && !staleRow && !known) {
      fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_ping.agent: агент «' + name + '» не найден');
    }
    if (!own && !freshRow && known?.retiredAt) {
      fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_ping.agent: агент «' + name + '» уже вышел (retired)');
    }
    const report = configCall('agent_ping', () => collectAgentStatus({ store, now: at }));
    const stored = report.agents.find((item) => item.name === name) ?? null;
    const minutes = stored?.minutes ?? liveRow?.ageMin ?? 0;
    const status = own
      ? sessionStatusOf(own.status)
      : freshRow
        ? (freshRow.status === 'running' ? 'running' : 'idle')
        : staleRow
          ? (staleRow.status === 'running' ? 'stale' : 'idle')
          : (stored?.status ?? known.status ?? 'idle');
    const remote = !own && Boolean(freshRow);
    const owner = freshRow?.owner ?? own?.owner ?? live.currentOwner?.owner ?? null;
    const ownerLabel = freshRow?.ownerLabel ?? owner;
    const sessionId = freshRow?.sessionId ?? own?.sessionId ?? null;
    const message = pingMessage({ agent: name, minutes });
    let delivered = false;
    let messageId = null;
    let deliveryError = null;
    let deliveryNote = null;
    if (own && liveAgents && typeof liveAgents.send === 'function') {
      try {
        const sent = await liveAgents.send(name, message);
        delivered = true;
        messageId = sent?.messageId ?? null;
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        deliveryError = String(error?.message ?? error);
      }
    } else if (remote) {
      deliveryNote = 'агент «' + name + '» работает в другой сессии DSH'
        + (owner ? ' (' + (ownerLabel ?? owner) + ')' : '')
        + ': пинг из этой сессии недоступен, отправь из сессии-владельца';
    } else if (staleRow) {
      deliveryNote = 'heartbeat агента «' + name + '» протух (' + (staleRow.ageMin ?? '?') + ' мин): агент не активен';
    }
    return {
      agent: name,
      status,
      minutes,
      message,
      delivered,
      ...(owner ? { owner, ownerLabel: ownerLabel ?? owner } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(remote ? { remote: true } : {}),
      ...(staleRow ? { live: false, heartbeatStale: true, heartbeatAgeMin: staleRow.ageMin ?? null } : {}),
      ...(messageId === null ? {} : { messageId }),
      ...(deliveryError === null ? {} : { deliveryError }),
      ...(deliveryNote === null ? {} : { deliveryNote }),
    };
  };

  /**
   * agent_stop (k5931): остановить текущую работу живой сессии агента через
   * ctx.subagents.interrupt. Без DSH API/адаптера - явный отказ с инструкцией
   * (кнопка панели или interrupt_agent владельца).
   */
  const agentStop = async ({ agent: requested = null, reason = null } = {}) => {
    const name = requireText(requested, 'agent_stop.agent');
    const why = optionalText(reason, 'agent_stop.reason');
    const at = now();
    await heartbeat(at);
    const known = store.agents.get(name);
    const currentRows = await readLiveAgents();
    const live = collectLiveSources({
      store, currentRows, adapter: liveAgents, now: at, ttlMin: liveTtlMin,
    });
    const own = currentRows.find((session) => session.name === name) ?? null;
    const liveRow = live.byName.get(name) ?? null;
    const freshRow = liveRow?.fresh ? liveRow : null;
    if (!own && !freshRow && !known) fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_stop.agent: агент «' + name + '» не найден');
    if (!liveAgents || typeof liveAgents.stop !== 'function') {
      fail(ERROR_CODES.SESSION_STOP_UNAVAILABLE,
        'agent_stop: DSH API остановки сессии недоступен; останови сессию кнопкой панели «Стоп» или interrupt_agent владельца');
    }
    if (!own && freshRow && freshRow.local !== true) {
      const message = 'агент «' + name + '» работает в другой сессии DSH'
        + (freshRow.owner ? ' (' + (freshRow.ownerLabel ?? freshRow.owner) + ')' : '')
        + ': останови его из сессии-владельца или выведи кнопкой «Ретайр»';
      try {
        store.events.append({
          kind: 'agent_stop',
          ts: new Date(at).toISOString(),
          agent: name,
          actor,
          rulesVersion,
          payload: {
            agent: name, accepted: false, sessionId: freshRow.sessionId ?? null,
            reason: why, error: message, owner: freshRow.owner ?? null,
          },
        });
      } catch { /* событие не должно скрыть отказ остановки */ }
      fail(ERROR_CODES.SESSION_STOP_FAILED, 'agent_stop: сессия «' + name + '» не остановлена - ' + message);
    }
    let stopped;
    try {
      stopped = await liveAgents.stop(name);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      const message = String(error?.message ?? error);
      try {
        store.events.append({
          kind: 'agent_stop',
          ts: new Date(at).toISOString(),
          agent: name,
          actor,
          rulesVersion,
          payload: { agent: name, accepted: false, sessionId: null, reason: why, error: message },
        });
      } catch { /* событие не должно скрыть отказ остановки */ }
      fail(ERROR_CODES.SESSION_STOP_FAILED, 'agent_stop: сессия «' + name + '» не остановлена - ' + message);
    }
    const accepted = stopped?.accepted !== false;
    let released = { cardIds: [], measurementIds: [], retired: false };
    if (accepted) {
      try { store.agentLive?.remove?.(name); } catch { /* heartbeat протухнет сам */ }
      // k6008: остановка освобождает поток - замеры закрыты, карточка снята с running,
      // агент выведен; повторный spawn поднимает новый поток, а не остановленный.
      released = configCall('agent_stop', () => releaseStoppedAgent({
        store, agent: name, at, actor, rulesVersion,
      }));
    }
    const event = store.events.append({
      kind: 'agent_stop',
      ts: new Date(at).toISOString(),
      cardId: released.cardIds[0] ?? null,
      agent: name,
      actor,
      rulesVersion,
      payload: {
        agent: name,
        accepted,
        sessionId: stopped?.sessionId ?? null,
        reason: why,
        error: null,
      },
    });
    return {
      agent: name,
      stopped: accepted,
      accepted,
      sessionId: stopped?.sessionId ?? null,
      ...(accepted ? { released } : {}),
      ...(why === null ? {} : { reason: why }),
      eventId: event.id,
    };
  };

  /**
   * agent_handover (k5931): штатный перехват зависшего потока - новому агенту
   * в том же worktree, lease переходит, замеры закрываются/продолжаются с
   * сохранением оценки/сложности, файлы и дифф пишутся в tmp/handover-<card>.md,
   * старая сессия останавливается (ctx.subagents.interrupt), если stopSession.
   */
  const agentHandover = async ({
    card = null, agent: toAgent = null, reason = null, worktree = null,
    wipCommit = false, stopSession = true,
  } = {}) => {
    const cardId = requireText(card, 'agent_handover.card');
    const to = optionalText(toAgent, 'agent_handover.agent');
    const why = optionalText(reason, 'agent_handover.reason');
    const wt = optionalText(worktree, 'agent_handover.worktree');
    if (wipCommit !== undefined && wipCommit !== null && typeof wipCommit !== 'boolean') {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'agent_handover.wipCommit: true или false');
    }
    if (stopSession !== undefined && stopSession !== null && typeof stopSession !== 'boolean') {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'agent_handover.stopSession: true или false');
    }
    const shouldStop = stopSession !== false;
    let outcome;
    try {
      outcome = handover({
        store, cardId, toAgent: to, reason: why, worktree: wt, root: projectRoot,
        leaseFile: leaseFileOf(), now: now(), actor, rulesVersion,
        wipCommit: wipCommit === true, stopSession: shouldStop,
      });
    } catch (error) {
      if (error instanceof HandoverError) fail(error.code, error.message);
      if (error instanceof TypeError || error instanceof RangeError) {
        fail(ERROR_CODES.CONFIG, 'agent_handover: конфигурация или данные store невалидны - ' + error.message);
      }
      throw error;
    }
    try { store.agentLive?.remove?.(outcome.fromAgent); } catch { /* heartbeat протухнет сам */ }
    let sessionStopped = false;
    let sessionStopError = null;
    let sessionStopNote = null;
    if (!shouldStop) {
      sessionStopNote = 'stopSession=false: старая сессия не остановлена';
    } else if (!liveAgents || typeof liveAgents.stop !== 'function') {
      sessionStopNote = 'DSH API остановки сессии недоступен: останови старую сессию кнопкой панели «Стоп» или interrupt_agent';
    } else {
      try {
        const stopped = await liveAgents.stop(outcome.fromAgent);
        sessionStopped = stopped?.accepted !== false;
        const event = store.events.append({
          kind: 'agent_stop',
          ts: now().toISOString(),
          cardId,
          agent: outcome.fromAgent,
          actor,
          rulesVersion,
          payload: {
            agent: outcome.fromAgent,
            accepted: sessionStopped,
            sessionId: stopped?.sessionId ?? null,
            reason: 'handover',
            error: null,
          },
        });
        sessionStopNote = sessionStopped ? null : 'сессия не приняла interrupt';
        outcome.stopEventId = event.id;
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        sessionStopError = String(error?.message ?? error);
        try {
          store.events.append({
            kind: 'agent_stop',
            ts: now().toISOString(),
            cardId,
            agent: outcome.fromAgent,
            actor,
            rulesVersion,
            payload: {
              agent: outcome.fromAgent,
              accepted: false,
              sessionId: null,
              reason: 'handover',
              error: sessionStopError,
            },
          });
        } catch { /* аудит не должен терять результат перехвата */ }
      }
    }
    return {
      ...outcome,
      sessionStopped,
      ...(sessionStopError === null ? {} : { sessionStopError }),
      ...(sessionStopNote === null ? {} : { sessionStopNote }),
    };
  };

  /**
   * recover_agents (k5950): штатное восстановление после краша/рестарта DSH.
   * Карточки In Progress с открытым замером и неактивным агентом:
   *  - сессия inactive и континуируема -> короткое «продолжай с текущего места»
   *    в ту же сессию (send), lease/heartbeat продлеваются, событие agent_resume;
   *    нового агента, брифа и замера нет;
   *  - сессии нет/доставка не удалась -> fallback agent_handover в тот же
   *    worktree с handover-файлом и spawn_request нового агента (reused).
   * dryRun - только план, без сообщений, handover и событий.
   */
  const recoverAgents = async ({ dryRun = false, card = null, allowHandover = true } = {}) => {
    const cardId = optionalText(card, 'recover_agents.card');
    if (cardId !== null && !store.cards.get(cardId)) {
      fail(ERROR_CODES.CARD_NOT_FOUND, 'recover_agents.card: карточка «' + cardId + '» не найдена');
    }
    if (dryRun !== undefined && dryRun !== null && typeof dryRun !== 'boolean') {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'recover_agents.dryRun: true или false');
    }
    const at = now();
    // Сбой чтения дерева сессий - не доказательство, что сессия потеряна: без плана
    // и без destructive fallback (handover), честный отказ CONFIG.
    let rows = [];
    if (liveAgents) {
      try {
        const listed = await liveAgents.list();
        rows = Array.isArray(listed) ? listed.filter((row) => typeof row?.name === 'string' && row.name.trim()) : [];
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        fail(ERROR_CODES.CONFIG, 'recover_agents: список сессий DSH недоступен - ' + String(error?.message ?? error));
      }
    }
    const owner = liveAgents?.ownerOf?.()?.owner ?? null;
    const leaseFile = leaseFileOf();
    const plans = configCall('recover_agents', () => planRecovery({
      store, now: at, sessions: rows, cardId, owner, leaseFile, allowHandover,
    }));
    const send = liveAgents && typeof liveAgents.send === 'function'
      ? (plan, message) => liveAgents.send(plan.agent, message)
      : null;
    const beat = typeof store.agentLive?.beat === 'function'
      ? async ({ plan, sessionId }) => store.agentLive.beat({
        name: plan.agent,
        owner: owner ?? 'recovery',
        sessionId: sessionId ?? plan.sessionId ?? null,
        status: 'running',
        cardId: plan.cardId,
        model: plan.model ?? null,
        role: plan.role ?? null,
        now: now().toISOString(),
      })
      : null;
    const handoverCard = async ({ plan, reason }) => {
      const handed = handover({
        store, cardId: plan.cardId, toAgent: null, reason, worktree: plan.worktree ?? null,
        root: projectRoot, leaseFile: leaseFileOf(), now: now(), actor, rulesVersion,
        wipCommit: false, stopSession: false,
      });
      try { store.agentLive?.remove?.(handed.fromAgent); } catch { /* heartbeat протухнет сам */ }
      return handed;
    };
    const startFlow = async ({ cardId: targetCard, role }) => spawnRequest({ card: targetCard, role: role ?? DEFAULT_ROLE });
    const outcome = await recoverFromPlans({
      store, plans, now: at, actor, rulesVersion, leaseFile, owner,
      send, beat, handoverCard, startFlow, dryRun: dryRun === true, allowHandover,
    });
    return { ...outcome, owner };
  };

  return Object.freeze({ spawnRequest, agentStatus, agentPing, agentHandover, agentStop, recoverAgents });
}