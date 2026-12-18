/* Triage-разбор карточки: оценка C с прогнозом, потоки по моделям, декомпозиция
   дочерних и два исхода - применить (карточка в Todo) или оставить в Triage
   с причиной. Контракт card_triage_plan (чтение) и card_triage_apply (запись)
   поверх общего конверта {ok,...} (Приложение F); по умолчанию работает
   мок-бэкенд в памяти: экран не выдумывает данные сам, а ходит через тот же
   протокол вызовов, что и к настоящему серверу. */

import { errorFromEnvelope, malformedError, ToolError } from './errors';
import type { ErrorEnvelope, SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- оценка C1-C5 ---------- */

export const TRIAGE_SIZES = ['C1', 'C2', 'C3', 'C4', 'C5'] as const;
export type TriageSize = (typeof TRIAGE_SIZES)[number];

/** База прогноза по уровню C, минуты: сервер может прислать свою в baseMinutes плана. */
export const TRIAGE_BASE_MINUTES: Record<TriageSize, number> = { C1: 8, C2: 12, C3: 21, C4: 30, C5: 40 };

export const TRIAGE_SIZE_NOTES: Record<TriageSize, string> = {
  C1: 'рутина',
  C2: 'локальная логика',
  C3: 'стыковка слоёв',
  C4: 'архитектура и нагрузка',
  C5: 'R&D: только декомпозиция',
};

export function isTriageSize(value: unknown): value is TriageSize {
  return typeof value === 'string' && (TRIAGE_SIZES as readonly string[]).includes(value);
}

/** Прогноз карточки: база уровня C из плана (калибровка k - на сервере). */
export function forecastMinutes(
  size: TriageSize,
  baseMinutes: Record<TriageSize, number> = TRIAGE_BASE_MINUTES,
): number {
  return baseMinutes[size];
}

export function forecastText(size: TriageSize, baseMinutes?: Record<TriageSize, number>): string {
  return '~' + forecastMinutes(size, baseMinutes) + ' мин · ' + TRIAGE_SIZE_NOTES[size];
}

/* ---------- разбор ---------- */

export interface TriageStream {
  /** стабильный id строки формы: s1, s2, … */
  id: string;
  /** id модели из пула (plan.models) */
  model: string;
  /** воркеров в потоке: целое ≥ 1 */
  count: number;
}

export interface TriageChild {
  title: string;
  note: string;
  estimate: TriageSize;
}

export type TriageOutcome = 'todo' | 'keep';

export interface TriageDraft {
  cardId: string;
  estimate: TriageSize | null;
  streams: TriageStream[];
  children: TriageChild[];
  rationale: string;
}

export interface TriageCard {
  id: string;
  title: string;
  column: string;
  priority: string;
  size: TriageSize | null;
  estimateMin: number | null;
  /** причина, по которой карточку уже оставляли в Triage */
  reason: string | null;
}

export interface TriageWip {
  /** WIP-лимит колонки, куда пойдут потоки (In Progress) */
  limit: number;
  /** уже занято в колонке */
  inProgress: number;
}

export interface TriageModel {
  id: string;
  label: string;
  /** всего воркеров модели в пуле */
  workers: number;
  /** свободно сейчас */
  free: number;
}

export interface TriagePlan {
  card: TriageCard;
  wip: TriageWip;
  models: TriageModel[];
  baseMinutes: Record<TriageSize, number>;
  draft: TriageDraft;
}

export interface TriageApplyInput {
  cardId: string;
  outcome: TriageOutcome;
  estimate: TriageSize;
  streams: TriageStream[];
  children: TriageChild[];
  rationale: string;
  /** обязательна для outcome=keep */
  reason?: string;
}

export interface TriageApplyResult {
  cardId: string;
  outcome: TriageOutcome;
  column: 'todo' | 'triage';
  estimateMin: number;
  /** комментарий-разбор, записанный к карточке */
  commentId: string;
  eventId: number;
  message: string;
}

/* ---------- валидация формы ---------- */

export interface TriageChildErrors {
  title?: string;
  note?: string;
}

export interface TriageErrors {
  estimate?: string;
  streams?: string;
  children?: string;
  /** ошибки строк детей по индексу */
  childRows: Record<number, TriageChildErrors>;
  reason?: string;
}

export interface TriageDraftInput {
  estimate: TriageSize | null;
  streams: readonly TriageStream[];
  children: readonly TriageChild[];
  reason?: string;
  /** keep требует причину, todo - полную декомпозицию */
  outcome?: TriageOutcome;
}

export function streamTotal(streams: readonly TriageStream[]): number {
  return streams.reduce((sum, stream) => sum + (Number.isFinite(stream.count) ? stream.count : 0), 0);
}

export function wipFree(wip: TriageWip): number {
  return Math.max(0, wip.limit - wip.inProgress);
}

/**
 * Правила разбора: оценка обязательна всегда; потоки - целые ≥ 1 и не больше WIP
 * (WIP проверяется, когда план загружен: wip=null - только структурные правила);
 * дети не пустые и с заголовком и кратким текстом - для применения в Todo;
 * оставить в Triage можно без декомпозиции, но с причиной.
 */
export function validateTriageDraft(draft: TriageDraftInput, wip: TriageWip | null = null): TriageErrors {
  const errors: TriageErrors = { childRows: {} };
  if (!draft.estimate) errors.estimate = 'Оценка обязательна: выбери C1-C5';

  const badCount = draft.streams.find((stream) => !Number.isInteger(stream.count) || stream.count < 1);
  if (badCount) {
    errors.streams = 'Потоков в строке - целое ≥ 1';
  } else if (wip && streamTotal(draft.streams) > wip.limit) {
    errors.streams = 'Потоков ' + streamTotal(draft.streams) + ' больше WIP ' + wip.limit + ' (свободно ' + wipFree(wip) + ')';
  }

  if (draft.outcome !== 'keep') {
    if (!draft.children.length) errors.children = 'Добавь хотя бы одну дочернюю карточку';
    draft.children.forEach((child, index) => {
      const row: TriageChildErrors = {};
      if (!child.title.trim()) row.title = 'Заголовок обязателен';
      if (!child.note.trim()) row.note = 'Кратко - одной строкой';
      if (Object.keys(row).length) errors.childRows[index] = row;
    });
  }

  if (draft.outcome === 'keep' && !draft.reason?.trim()) {
    errors.reason = 'Причина обязательна: почему карточка остаётся в Triage';
  }
  return errors;
}

export function hasTriageErrors(errors: TriageErrors): boolean {
  return (
    Boolean(errors.estimate || errors.streams || errors.children || errors.reason)
    || Object.keys(errors.childRows).length > 0
  );
}

/** Первая ошибка - для баннера и для отказа API до сети. */
export function firstTriageError(errors: TriageErrors): string {
  if (errors.estimate) return errors.estimate;
  if (errors.streams) return errors.streams;
  if (errors.children) return errors.children;
  const row = Object.values(errors.childRows)[0];
  if (row?.title) return row.title;
  if (row?.note) return row.note;
  if (errors.reason) return errors.reason;
  return 'Разбор не принят: проверь поля';
}

/* ---------- контракт инструментов card_triage_* ---------- */

export interface TriageToolArgs {
  card_triage_plan: { cardId: string };
  card_triage_apply: TriageApplyInput;
}

export type TriageToolName = keyof TriageToolArgs;

/** Транспорт card_triage_*: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface TriageToolTransport {
  call<K extends TriageToolName>(name: K, args: TriageToolArgs[K]): Promise<ToolEnvelope>;
}

export interface TriageApi {
  plan(cardId: string): Promise<TriagePlan>;
  apply(input: TriageApplyInput): Promise<TriageApplyResult>;
}

/* ---------- разбор конвертов ---------- */

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseCard(value: unknown): TriageCard {
  if (!isObject(value)) throw malformedError('Карточка Triage - не объект');
  const id = value.id;
  if (typeof id !== 'string' || !id) throw malformedError('У карточки Triage нет id');
  return {
    id,
    title: typeof value.title === 'string' ? value.title : '',
    column: typeof value.column === 'string' ? value.column : 'triage',
    priority: typeof value.priority === 'string' ? value.priority : 'P2',
    size: isTriageSize(value.size) ? value.size : null,
    estimateMin: typeof value.estimateMin === 'number' && Number.isFinite(value.estimateMin) ? value.estimateMin : null,
    reason: typeof value.reason === 'string' && value.reason ? value.reason : null,
  };
}

function parseWip(value: unknown): TriageWip {
  if (!isObject(value)) throw malformedError('Ответ card_triage_plan без WIP');
  if (typeof value.limit !== 'number' || !Number.isFinite(value.limit)) {
    throw malformedError('В WIP нет лимита');
  }
  return { limit: value.limit, inProgress: numberOr(value.inProgress, 0) };
}

function parseModel(value: unknown): TriageModel {
  if (!isObject(value)) throw malformedError('Модель пула - не объект');
  const id = value.id;
  if (typeof id !== 'string' || !id) throw malformedError('У модели пула нет id');
  return {
    id,
    label: typeof value.label === 'string' ? value.label : id,
    workers: numberOr(value.workers, 1),
    free: numberOr(value.free, 0),
  };
}

function parseModels(value: unknown): TriageModel[] {
  if (!Array.isArray(value)) throw malformedError('Ответ card_triage_plan без пула моделей');
  return value.map(parseModel);
}

function parseBaseMinutes(value: unknown): Record<TriageSize, number> {
  const base: Record<TriageSize, number> = { ...TRIAGE_BASE_MINUTES };
  if (!isObject(value)) return base;
  for (const size of TRIAGE_SIZES) {
    const minutes = value[size];
    if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0) base[size] = minutes;
  }
  return base;
}

function parseStreams(value: unknown): TriageStream[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw malformedError('Потоки разбора - не список');
  return value.map((item, index) => {
    if (!isObject(item)) throw malformedError('Поток разбора - не объект');
    const model = item.model;
    if (typeof model !== 'string' || !model) throw malformedError('У потока нет модели');
    return {
      id: typeof item.id === 'string' && item.id ? item.id : 's' + (index + 1),
      model,
      count: numberOr(item.count, 1),
    };
  });
}

function parseChildren(value: unknown): TriageChild[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw malformedError('Дочерние карточки разбора - не список');
  return value.map((item) => {
    if (!isObject(item)) throw malformedError('Дочерняя карточка разбора - не объект');
    if (typeof item.title !== 'string') throw malformedError('У дочерней карточки разбора нет заголовка');
    return {
      title: item.title,
      note: typeof item.note === 'string' ? item.note : '',
      estimate: isTriageSize(item.estimate) ? item.estimate : 'C2',
    };
  });
}

function parsePlan(envelope: SuccessEnvelope): TriagePlan {
  const card = parseCard(envelope.card);
  const wip = parseWip(envelope.wip);
  const models = parseModels(envelope.models);
  const baseMinutes = parseBaseMinutes(envelope.baseMinutes);
  const draftValue = isObject(envelope.draft) ? envelope.draft : {};
  return {
    card,
    wip,
    models,
    baseMinutes,
    draft: {
      cardId: card.id,
      estimate: isTriageSize(draftValue.estimate) ? draftValue.estimate : card.size,
      streams: parseStreams(draftValue.streams),
      children: parseChildren(draftValue.children),
      rationale: typeof draftValue.rationale === 'string' ? draftValue.rationale : '',
    },
  };
}

function parseApply(envelope: SuccessEnvelope): TriageApplyResult {
  const cardId = envelope.cardId;
  const outcome = envelope.outcome;
  const column = envelope.column;
  if (typeof cardId !== 'string' || !cardId) throw malformedError('Ответ card_triage_apply без cardId');
  if (outcome !== 'todo' && outcome !== 'keep') throw malformedError('Ответ card_triage_apply без исхода');
  if (column !== 'todo' && column !== 'triage') throw malformedError('Ответ card_triage_apply без колонки');
  if ((outcome === 'todo') !== (column === 'todo')) {
    throw malformedError('Исход card_triage_apply не сходится с колонкой');
  }
  const eventId = envelope.event;
  if (typeof eventId !== 'number') throw malformedError('Ответ card_triage_apply без события');
  return {
    cardId,
    outcome,
    column,
    estimateMin: numberOr(envelope.estimateMin, 0),
    commentId: typeof envelope.commentId === 'string' ? envelope.commentId : '',
    eventId,
    message: typeof envelope.message === 'string' ? envelope.message : '',
  };
}

/* ---------- клиент ---------- */

export function createTriageApi(transport: TriageToolTransport = createMockTriageTransport()): TriageApi {
  return {
    async plan(cardId) {
      const envelope = await transport.call('card_triage_plan', { cardId });
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      return parsePlan(envelope);
    },

    async apply(input) {
      /* те же правила до сети: WIP здесь неизвестен - его проверяет экран по плану и сервер */
      const errors = validateTriageDraft(input, null);
      if (hasTriageErrors(errors)) {
        throw new ToolError({ code: 'validation', message: firstTriageError(errors) });
      }
      const envelope = await transport.call('card_triage_apply', input);
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      return parseApply(envelope);
    },
  };
}

/* ---------- мок-бэкенд ---------- */

export interface MockTriageState {
  cards: TriageCard[];
  wip: TriageWip;
  models: TriageModel[];
  baseMinutes: Record<TriageSize, number>;
  /** применённые разборы - для проверок без сервера */
  applied: TriageApplyInput[];
  nextEvent: number;
  nextComment: number;
}

export interface MockTriageSeed {
  cards?: TriageCard[];
  wip?: TriageWip;
  models?: TriageModel[];
  baseMinutes?: Record<TriageSize, number>;
}

export interface MockTriageCall {
  name: TriageToolName;
  args: unknown;
}

export interface MockTriageTransport extends TriageToolTransport {
  calls(): readonly MockTriageCall[];
  failNext(name: TriageToolName, error: ToolError): void;
  snapshot(): MockTriageState;
}

export function makeTriageCard(id: string, patch: Partial<TriageCard> = {}): TriageCard {
  return {
    id,
    title: 'Карточка ' + id,
    column: 'triage',
    priority: 'P2',
    size: null,
    estimateMin: null,
    reason: null,
    ...patch,
  };
}

export const SEED_TRIAGE_CARD: TriageCard = makeTriageCard('k5265', {
  title: 'Панель: Triage - разбор карточки',
});

export const SEED_TRIAGE_WIP: TriageWip = { limit: 3, inProgress: 1 };

export const SEED_TRIAGE_MODELS: TriageModel[] = [
  { id: 'savant', label: 'Savant 1.4', workers: 1, free: 1 },
  { id: 'flash', label: 'Flash 4.1', workers: 2, free: 1 },
];

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function ok(fields: JsonObject = {}): SuccessEnvelope {
  return { ok: true, ...fields };
}

function fail(code: string, message: string, hint?: string): ToolEnvelope {
  const envelope: ErrorEnvelope = { ok: false, code, message };
  if (hint) envelope.hint = hint;
  return envelope;
}

/**
 * Мок-бэкенд card_triage_plan / card_triage_apply: состояние доски и пула в памяти,
 * ответы в том же конверте, что у сервера. Замена на настоящий транспорт не меняет экран.
 */
export function createMockTriageTransport(options: { seed?: MockTriageSeed } = {}): MockTriageTransport {
  const seed = options.seed ?? {};
  const state: MockTriageState = {
    cards: clone(seed.cards ?? [SEED_TRIAGE_CARD]),
    wip: clone(seed.wip ?? SEED_TRIAGE_WIP),
    models: clone(seed.models ?? SEED_TRIAGE_MODELS),
    baseMinutes: clone(seed.baseMinutes ?? TRIAGE_BASE_MINUTES),
    applied: [],
    nextEvent: 1,
    nextComment: 1,
  };
  const failures = new Map<TriageToolName, ToolError[]>();
  const log: MockTriageCall[] = [];

  const findCard = (cardId: string): TriageCard | undefined => state.cards.find((card) => card.id === cardId);

  const planHandler = (args: TriageToolArgs['card_triage_plan']): ToolEnvelope => {
    const card = findCard(args.cardId);
    if (!card) return fail('NOT_FOUND', 'Карточки ' + args.cardId + ' нет на доске', 'card_find покажет известные карточки');
    return ok({
      card: wire(card),
      wip: wire(state.wip),
      models: wire(state.models),
      baseMinutes: wire(state.baseMinutes),
      draft: wire({ cardId: card.id, estimate: card.size, streams: [], children: [], rationale: '' }),
    });
  };

  const applyHandler = (args: TriageApplyInput): ToolEnvelope => {
    const card = findCard(args.cardId);
    if (!card) return fail('NOT_FOUND', 'Карточки ' + args.cardId + ' нет на доске', 'card_find покажет известные карточки');
    if (card.column !== 'triage') {
      return fail('CONFLICT', 'Карточка ' + card.id + ' уже не в Triage (' + card.column + ')', 'Разбор применяется к карточке в Triage');
    }
    const errors = validateTriageDraft(args, state.wip);
    if (hasTriageErrors(errors)) {
      return fail('VALIDATION', firstTriageError(errors), 'Поля разбора: оценка, потоки, дочерние');
    }

    const minutes = forecastMinutes(args.estimate, state.baseMinutes);
    const event = state.nextEvent++;
    const commentId = 'c' + state.nextComment++;
    state.applied.push(clone(args));
    card.size = args.estimate;
    card.estimateMin = minutes;

    if (args.outcome === 'todo') {
      card.column = 'todo';
      card.reason = null;
      return ok({
        cardId: card.id,
        outcome: 'todo',
        column: 'todo',
        estimateMin: minutes,
        commentId,
        event,
        message: 'Разбор применён: ' + card.id + ' → Todo · ' + args.estimate + ' · ~' + minutes + ' мин',
      });
    }

    card.reason = args.reason?.trim() ?? '';
    return ok({
      cardId: card.id,
      outcome: 'keep',
      column: 'triage',
      estimateMin: minutes,
      commentId,
      event,
      message: 'Оставлено в Triage: ' + card.id + ' · причина записана',
    });
  };

  const handlers: { [K in TriageToolName]: (args: TriageToolArgs[K]) => ToolEnvelope } = {
    card_triage_plan: planHandler,
    card_triage_apply: applyHandler,
  };

  const call = async <K extends TriageToolName>(name: K, args: TriageToolArgs[K]): Promise<ToolEnvelope> => {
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
      return clone(state);
    },
  };
}
