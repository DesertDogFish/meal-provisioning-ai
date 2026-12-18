/* Агенты панели: live-статус пула (§13.6, реестр store.agents) и контракт
   инструментов agents_* поверх того же конверта {ok,...}, что card_* / experiment_*
   (Приложение F): список, пинг и вывод агента из пула. Инструменты ещё не объявлены
   в toolContract панели, поэтому по умолчанию работает мок-бэкенд в памяти: экран
   не выдумывает данные сам, а ходит через тот же протокол вызовов, что и к настоящему серверу. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { ErrorEnvelope, SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- агент ---------- */

/** Живые статусы §13.6 плюс терминальный retired (схема v4, k4831). */
export const AGENT_STATUSES = ['running', 'idle', 'stale', 'dead', 'retired'] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];

export const AGENT_STATUS_LABELS: Record<AgentStatus, string> = {
  running: 'идёт',
  idle: 'ждёт',
  stale: 'висит',
  dead: 'упал',
  retired: 'выведен',
};

export function isAgentStatus(value: unknown): value is AgentStatus {
  return typeof value === 'string' && (AGENT_STATUSES as readonly string[]).includes(value);
}

export interface Agent {
  /** имя экземпляра агента: coder-1m, reviewer-2j */
  id: string;
  status: AgentStatus;
  /** карточка, взятая агентом; null - свободен */
  cardId: string | null;
  model: string | null;
  /** ISO последнего контакта (heartbeat или действие) */
  lastContactAt: string | null;
  /** рука эксперимента A/B (0/1), если агент в нём */
  arm: 0 | 1 | null;
}

/* ---------- формат для экрана ---------- */

/** Относительное время контакта: «только что», «12 мин назад», «3 ч назад», «2 дн назад». */
export function formatContact(iso: string | null, now: number = Date.now()): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const ageMin = Math.floor((now - ms) / 60_000);
  if (ageMin < 1) return 'только что';
  if (ageMin < 60) return ageMin + ' мин назад';
  const hours = Math.floor(ageMin / 60);
  if (hours < 24) return hours + ' ч назад';
  return Math.floor(hours / 24) + ' дн назад';
}

/* ---------- контракт инструмента agents_list ---------- */

export interface AgentsListArgs {
  /** Курсор прошлого ответа: продолжение с этого места; пусто - с начала. */
  cursor?: number | null;
}

export interface AgentPingArgs {
  /** Имя экземпляра агента: coder-1m, reviewer-2j. */
  id: string;
}

export interface AgentRetireArgs {
  id: string;
  /** Причина вывода обязательна: пустая отклоняется инструментом. */
  reason: string;
}

export interface AgentsToolArgs {
  agents_list: AgentsListArgs;
  agent_ping: AgentPingArgs;
  agent_retire: AgentRetireArgs;
}

export type AgentsToolName = keyof AgentsToolArgs;

/** Транспорт agents_*: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface AgentsToolTransport {
  call<K extends AgentsToolName>(name: K, args: AgentsToolArgs[K]): Promise<ToolEnvelope>;
}

export interface AgentsPage {
  agents: Agent[];
  /** Курсор ответа: его передают в следующий вызов, чтобы не терять место. */
  cursor: number;
}

/** Действия над агентом: пинг heartbeat и вывод из пула. */
export interface AgentActions {
  /** Пинг: ответ - строка агента с обновлённым lastContactAt. */
  pingAgent(id: string): Promise<Agent>;
  /** Вывод из пула: причина обязательна; ответ - строка со статусом retired. */
  retireAgent(id: string, reason: string): Promise<Agent>;
}

export interface AgentsApi {
  list(input?: AgentsListArgs): Promise<AgentsPage>;
  /** Порт действий; клиент без него работает только на чтение (кнопок в экране нет). */
  actions?: AgentActions;
}

/** Клиент по умолчанию: и список, и действия над агентом. */
export interface AgentsClient extends AgentsApi {
  actions: AgentActions;
}

/* ---------- разбор конвертов ---------- */

function okOrThrow(envelope: ToolEnvelope): SuccessEnvelope {
  if (envelope.ok) return envelope;
  throw errorFromEnvelope(envelope);
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function parseAgent(value: unknown): Agent {
  if (!isObject(value)) throw malformedError('Агент - не объект');
  const { id, status } = value;
  if (typeof id !== 'string' || !id) throw malformedError('У агента нет id');
  if (!isAgentStatus(status)) throw malformedError('У агента ' + id + ' неизвестный статус');
  const arm = value.arm;
  return {
    id,
    status,
    cardId: stringOrNull(value.cardId),
    model: stringOrNull(value.model),
    lastContactAt: stringOrNull(value.lastContactAt),
    arm: arm === 0 || arm === 1 ? arm : null,
  };
}

/** Ответ действия: в конверте обязана быть обновлённая строка агента. */
function parseAgentResult(envelope: SuccessEnvelope, tool: string): Agent {
  if (!('agent' in envelope)) throw malformedError('Ответ ' + tool + ' без агента');
  return parseAgent(envelope.agent);
}

export function createAgentsApi(transport: AgentsToolTransport = createMockAgentsTransport()): AgentsClient {
  return {
    async list(input = {}) {
      const envelope = okOrThrow(await transport.call('agents_list', input));
      if (!Array.isArray(envelope.agents)) throw malformedError('Ответ agents_list без списка агентов');
      const cursor = typeof envelope.cursor === 'number' && Number.isFinite(envelope.cursor) ? envelope.cursor : 0;
      return { agents: envelope.agents.map(parseAgent), cursor };
    },
    actions: {
      async pingAgent(id) {
        return parseAgentResult(okOrThrow(await transport.call('agent_ping', { id })), 'agent_ping');
      },
      async retireAgent(id, reason) {
        return parseAgentResult(okOrThrow(await transport.call('agent_retire', { id, reason })), 'agent_retire');
      },
    },
  };
}

/* ---------- мок-бэкенд ---------- */

export interface MockAgentsState {
  agents: Agent[];
  cursor: number;
}

export interface MockAgentSeed {
  agents?: Agent[];
  cursor?: number;
}

export interface MockAgentsOptions {
  seed?: MockAgentSeed;
  /** Задержка ответа, мс: экран проверяется в состоянии загрузки. 0 (по умолчанию) - сразу. */
  delayMs?: number;
}

export interface MockAgentCall {
  name: AgentsToolName;
  args: unknown;
}

export interface MockAgentsTransport extends AgentsToolTransport {
  calls(): readonly MockAgentCall[];
  failNext(name: AgentsToolName, error: ToolError): void;
  snapshot(): MockAgentsState;
}

/** Снимок пула для демо и тестов: по одному агенту на каждый статус. */
export const SEED_AGENTS: Agent[] = [
  { id: 'lead', status: 'running', cardId: null, model: 'sub/subq-savant-1.4', lastContactAt: '2026-12-18T04:53:00Z', arm: null },
  { id: 'coder-3au', status: 'running', cardId: 'k5088', model: 'sub/subq-savant-1.4', lastContactAt: '2026-12-18T04:49:00Z', arm: 0 },
  { id: 'coder-2ag', status: 'idle', cardId: null, model: 'opencode-go/deepseek-v4.1-flash', lastContactAt: '2026-12-18T04:20:00Z', arm: 1 },
  { id: 'coder-1m', status: 'stale', cardId: 'k5076', model: 'opencode-go/deepseek-v4.1-flash', lastContactAt: '2026-12-18T03:40:00Z', arm: null },
  { id: 'reviewer-1m', status: 'dead', cardId: 'k5076', model: 'sub/subq-savant-1.4', lastContactAt: '2026-12-18T02:15:00Z', arm: 0 },
  { id: 'coder-0x', status: 'retired', cardId: null, model: 'opencode-go/deepseek-v4.1-flash', lastContactAt: '2026-12-17T18:20:00Z', arm: null },
];

export const SEED_AGENTS_CURSOR = 7;

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): ToolEnvelope {
  return { ok: true, ...fields } as ToolEnvelope;
}

function fail(code: string, message: string, hint?: string): ToolEnvelope {
  const envelope: ErrorEnvelope = { ok: false, code, message };
  if (hint) envelope.hint = hint;
  return envelope;
}

/**
 * Мок-бэкенд agents_list: состояние реестра в памяти, ответы в том же конверте,
 * что у сервера. Замена на настоящий транспорт не меняет экран.
 */
export function createMockAgentsTransport(options: MockAgentsOptions = {}): MockAgentsTransport {
  const state: MockAgentsState = {
    agents: JSON.parse(JSON.stringify(options.seed?.agents ?? SEED_AGENTS)) as Agent[],
    cursor: options.seed?.cursor ?? SEED_AGENTS_CURSOR,
  };
  const delayMs = options.delayMs ?? 0;
  const failures = new Map<AgentsToolName, ToolError[]>();
  const log: MockAgentCall[] = [];

  const findAgent = (id: string): Agent | undefined => state.agents.find((agent) => agent.id === id);
  /** Действие считается контактом: lastContactAt обновляется и в ответе, и в реестре. */
  const touch = (agent: Agent): ToolEnvelope => {
    agent.lastContactAt = new Date().toISOString();
    return ok({ agent: wire(agent) });
  };

  const handlers: { [K in AgentsToolName]: (args: AgentsToolArgs[K]) => ToolEnvelope } = {
    agents_list: (args) => {
      const cursor = args.cursor;
      if (cursor !== undefined && cursor !== null && (!Number.isInteger(cursor) || cursor < 0)) {
        return fail('VALIDATION', 'Курсор - целое неотрицательное число', 'Передай cursor из прошлого ответа или не передавай вовсе');
      }
      // Реестр мока меняется только действиями: отдаём текущий снимок и его курсор.
      return ok({ agents: wire(state.agents), cursor: state.cursor });
    },
    agent_ping: ({ id }) => {
      const agent = findAgent(id);
      if (!agent) return fail('NOT_FOUND', 'Агент ' + id + ' не найден');
      if (agent.status === 'retired') return fail('CONFLICT', 'Агент ' + id + ' выведен: пинг невозможен');
      return touch(agent);
    },
    agent_retire: ({ id, reason }) => {
      if (!reason.trim()) return fail('VALIDATION', 'Причина ретайра обязательна');
      const agent = findAgent(id);
      if (!agent) return fail('NOT_FOUND', 'Агент ' + id + ' не найден');
      if (agent.status === 'retired') return fail('CONFLICT', 'Агент ' + id + ' уже выведен');
      agent.status = 'retired';
      agent.cardId = null;
      return touch(agent);
    },
  };

  const call = async <K extends AgentsToolName>(name: K, args: AgentsToolArgs[K]): Promise<ToolEnvelope> => {
    log.push({ name, args });
    if (delayMs > 0) await new Promise<void>((resolve) => { setTimeout(resolve, delayMs); });
    const queued = failures.get(name);
    const injected = queued?.shift();
    if (injected) throw injected;
    return handlers[name](args);
  };

  return {
    call,
    calls() {
      return log;
    },
    failNext(name, error) {
      const queue = failures.get(name) ?? [];
      queue.push(error);
      failures.set(name, queue);
    },
    snapshot() {
      return JSON.parse(JSON.stringify(state)) as MockAgentsState;
    },
  };
}
