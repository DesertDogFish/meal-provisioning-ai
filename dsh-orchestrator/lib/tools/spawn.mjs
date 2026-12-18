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
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system', agent?: string|null, rulesVersion?: string}} params
 *   store - результат openStore; actor - кто просит (§16.1); agent - имя агента-исполнителя:
 *   без аргумента agent_status показывает его собственный статус; rulesVersion - версия
 *   правил, под которой принято решение (возвращается в ответе spawn_request).
 */
export function createSpawnTools({ store, actor = 'lead', agent = null, rulesVersion = RULES_VERSION } = {}) {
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
   * agent_status: живой статус из collectAgentStatus - по агенту, по карточке или весь срез.
   * Без фильтров отдаётся полный отчёт (панель «идёт/висит/ждёт/упал»).
   */
  const agentStatus = ({ agent: requested = null, card = null } = {}) => {
    const cardId = optionalText(card, 'agent_status.card');
    const named = optionalText(requested, 'agent_status.agent') ?? agent;
    const cardRow = cardId === null ? null : store.cards.get(cardId);
    if (cardId !== null && !cardRow) {
      fail(ERROR_CODES.CARD_NOT_FOUND, 'agent_status.card: карточка «' + cardId + '» не найдена');
    }
    const report = configCall('agent_status', () => collectAgentStatus({ store, now: new Date() }));
    let agents = report.agents;
    if (named !== null) {
      if (!agents.some((item) => item.name === named)) {
        fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_status.agent: живого агента «' + named + '» нет');
      }
      agents = agents.filter((item) => item.name === named);
    }
    if (cardRow) agents = agents.filter((item) => item.cardId === cardRow.id);
    const names = new Set(agents.map((item) => item.name));
    return {
      at: report.at,
      agents,
      pings: report.pings.filter((item) => names.has(item.agent)),
      failures: report.failures.filter((item) => names.has(item.agent)),
    };
  };

  /**
   * agent_ping: шаблон пинга зависшему агенту (pingMessage) - без вызова модели.
   * Отправка не здесь: хост/оркестратор доставляет message, ответ разбирает parsePingReply.
   */
  const agentPing = ({ agent: requested } = {}) => {
    const name = requireText(requested, 'agent_ping.agent');
    const known = store.agents.get(name);
    if (!known) fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_ping.agent: агент «' + name + '» не найден');
    if (known.retiredAt) fail(ERROR_CODES.AGENT_NOT_FOUND, 'agent_ping.agent: агент «' + name + '» уже вышел (retired)');
    const report = configCall('agent_ping', () => collectAgentStatus({ store, now: new Date() }));
    const live = report.agents.find((item) => item.name === name) ?? null;
    const minutes = live?.minutes ?? 0;
    return {
      agent: name,
      status: live?.status ?? known.status ?? 'idle',
      minutes,
      message: pingMessage({ agent: name, minutes }),
    };
  };

  return Object.freeze({ spawnRequest, agentStatus, agentPing });
}
