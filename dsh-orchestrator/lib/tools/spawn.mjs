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
import { SPAWN_ROLES, chooseForStage } from '../services/spawn.mjs';
import { collectAgentStatus, pingMessage } from '../services/live-status.mjs';
import { EVENT_ACTORS } from '../store/events.mjs';

export const RULES_VERSION = '1';

/** Акторы вызова (§16.1) - тот же список, что у журнала событий. */
export const ACTORS = EVENT_ACTORS;

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  AGENT_NOT_FOUND: 'AGENT_NOT_FOUND',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  CONFIG: 'CONFIG',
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
export function createSpawnTools({ store, actor = 'lead', agent = null, rulesVersion = RULES_VERSION, liveAgents = null } = {}) {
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
    throw new TypeError('createSpawnTools.liveAgents: нужен адаптер {list, send} или null');
  }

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
   * spawn_request: решение сервиса assigned|idle с причиной, слотом и моделью.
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
    const outcome = configCall('spawn_request', () => chooseForStage(cardRow, stageRole, { store, now: new Date() }));
    const provenance = { requestedBy: actor, rulesVersion };
    if (outcome.assigned) return { decision: 'assigned', ...outcome.assigned, ...provenance };
    return { decision: 'idle', reason: outcome.idle.reason, detail: outcome.idle.detail ?? null, ...provenance };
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

  /** Запись живого субагента, которого нет в реестре store (после рестарта DSH и т.п.). */
  const sessionRecord = ({ session, at, cardsByAgent }) => ({
    name: session.name,
    baseName: null,
    model: null,
    status: sessionStatusOf(session.status),
    lastSeenAt: at,
    lastActionAt: null,
    lastActionLabel: 'session',
    cardId: cardsByAgent.get(session.name) ?? null,
    worktree: null,
    minutes: 0,
  });

  /**
   * agent_status: живой статус из collectAgentStatus плюс живые субагенты сессии DSH.
   * Живой субагент сессии важнее реестра store (running у хоста не даёт dead/stale);
   * агент, которого нет в store, попадает в отчёт по имени из дерева сессии.
   * Без фильтров отдаётся полный отчёт (панель «идёт/висит/ждёт/упал»).
   */
  const agentStatus = async ({ agent: requested = null, card = null } = {}) => {
    const cardId = optionalText(card, 'agent_status.card');
    const named = optionalText(requested, 'agent_status.agent') ?? agent;
    const cardRow = cardId === null ? null : store.cards.get(cardId);
    if (cardId !== null && !cardRow) {
      fail(ERROR_CODES.CARD_NOT_FOUND, 'agent_status.card: карточка «' + cardId + '» не найдена');
    }
    const report = configCall('agent_status', () => collectAgentStatus({ store, now: new Date() }));
    const live = await readLiveAgents();
    const liveByName = new Map(live.map((session) => [session.name, session]));
    const cardsByAgent = new Map();
    for (const cardItem of store.cards.list()) {
      if (cardItem.currentAgent && !cardsByAgent.has(cardItem.currentAgent)) cardsByAgent.set(cardItem.currentAgent, cardItem.id);
    }
    let agents = report.agents.map((item) => {
      const session = liveByName.get(item.name);
      if (!session) return item;
      return { ...item, status: sessionStatusOf(session.status) };
    });
    const seen = new Set(agents.map((item) => item.name));
    for (const session of live) {
      if (seen.has(session.name)) continue;
      seen.add(session.name);
      agents.push(sessionRecord({ session, at: report.at, cardsByAgent }));
    }
    if (named !== null) {
      if (!agents.some((item) => item.name === named)) {
        fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_status.agent: живого агента «' + named + '» нет');
      }
      agents = agents.filter((item) => item.name === named);
    }
    if (cardRow) agents = agents.filter((item) => item.cardId === cardRow.id);
    const names = new Set(agents.map((item) => item.name));
    const sessionNames = new Set(live.map((session) => session.name));
    // Живой субагент сессии не мёртв и не завис по данным store: его статус - от хоста.
    const alive = (item) => !sessionNames.has(item.agent);
    return {
      at: report.at,
      agents,
      pings: report.pings.filter((item) => names.has(item.agent) && alive(item)),
      failures: report.failures.filter((item) => names.has(item.agent) && alive(item)),
    };
  };

  /**
   * agent_ping: шаблон пинга агенту (pingMessage) - без вызова модели; живому субагенту
   * сессии DSH пинг доставляется через subagents.sendMessage (как send_message).
   * Агент ищется среди живых субагентов сессии, затем в реестре store; для store-only
   * агента доставка остаётся за хостом/оркестратором. Ответ разбирает parsePingReply.
   */
  const agentPing = async ({ agent: requested } = {}) => {
    const name = requireText(requested, 'agent_ping.agent');
    const live = (await readLiveAgents()).find((session) => session.name === name) ?? null;
    const known = store.agents.get(name);
    if (!live && !known) fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_ping.agent: агент «' + name + '» не найден');
    if (!live && known.retiredAt) fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_ping.agent: агент «' + name + '» уже вышел (retired)');
    const report = configCall('agent_ping', () => collectAgentStatus({ store, now: new Date() }));
    const stored = report.agents.find((item) => item.name === name) ?? null;
    const minutes = stored?.minutes ?? 0;
    const status = live ? sessionStatusOf(live.status) : (stored?.status ?? known.status ?? 'idle');
    const message = pingMessage({ agent: name, minutes });
    let delivered = false;
    let messageId = null;
    let deliveryError = null;
    if (live && liveAgents && typeof liveAgents.send === 'function') {
      try {
        const sent = await liveAgents.send(name, message);
        delivered = true;
        messageId = sent?.messageId ?? null;
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        deliveryError = String(error?.message ?? error);
      }
    }
    return {
      agent: name,
      status,
      minutes,
      message,
      delivered,
      ...(messageId === null ? {} : { messageId }),
      ...(deliveryError === null ? {} : { deliveryError }),
    };
  };

  return Object.freeze({ spawnRequest, agentStatus, agentPing });
}
