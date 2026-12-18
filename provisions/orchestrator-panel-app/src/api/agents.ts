/* Агенты панели: live-статус пула (§13.6, реестр store.agents) и контракт
   инструмента agents_list поверх того же конверта {ok,...}, что card_* / experiment_*
   (Приложение F). Инструмент ещё не объявлен в toolContract панели, поэтому по
   умолчанию работает мок-бэкенд в памяти: экран не выдумывает данные сам, а ходит
   через тот же протокол вызовов, что и к настоящему серверу. */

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

export interface AgentsToolArgs {
  agents_list: AgentsListArgs;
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

export interface AgentsApi {
  list(input?: AgentsListArgs): Promise<AgentsPage>;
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

export function createAgentsApi(transport: AgentsToolTransport = createMockAgentsTransport()): AgentsApi {
  return {
    async list(input = {}) {
      const envelope = okOrThrow(await transport.call('agents_list', input));
      if (!Array.isArray(envelope.agents)) throw malformedError('Ответ agents_list без списка агентов');
      const cursor = typeof envelope.cursor === 'number' && Number.isFinite(envelope.cursor) ? envelope.cursor : 0;
      return { agents: envelope.agents.map(parseAgent), cursor };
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
export function createMockAgentsTransport(options: { seed?: MockAgentSeed } = {}): MockAgentsTransport {
  const state: MockAgentsState = {
    agents: JSON.parse(JSON.stringify(options.seed?.agents ?? SEED_AGENTS)) as Agent[],
    cursor: options.seed?.cursor ?? SEED_AGENTS_CURSOR,
  };
  const failures = new Map<AgentsToolName, ToolError[]>();
  const log: MockAgentCall[] = [];

  const handlers: { [K in AgentsToolName]: (args: AgentsToolArgs[K]) => ToolEnvelope } = {
    agents_list: (args) => {
      const cursor = args.cursor;
      if (cursor !== undefined && cursor !== null && (!Number.isInteger(cursor) || cursor < 0)) {
        return fail('VALIDATION', 'Курсор - целое неотрицательное число', 'Передай cursor из прошлого ответа или не передавай вовсе');
      }
      // Реестр мока между вызовами не меняется: отдаём тот же снимок и его курсор.
      return ok({ agents: wire(state.agents), cursor: state.cursor });
    },
  };

  const call = async <K extends AgentsToolName>(name: K, args: AgentsToolArgs[K]): Promise<ToolEnvelope> => {
    log.push({ name, args });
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
