/* Очередь Review: классификация карточек колонки Review (review-drain, k5024)
   и контракт инструмента review_queue_list поверх общего конверта {ok,...}.
   Инструмент ещё не объявлен в toolContract панели, поэтому по умолчанию работает
   мок-бэкенд в памяти: экран не выдумывает данные сам, а ходит через тот же
   протокол вызовов, что и к настоящему серверу. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- классификация (порядок гейтов как в review-drain) ---------- */

export const REVIEW_KLASSES = ['READY', 'WAIT_ITER', 'WAIT_REVIEW', 'NO_CODE'] as const;
export type ReviewKlass = (typeof REVIEW_KLASSES)[number];

/** Порядок показа и сортировки: готовые к закрытию первыми - их очередь разгружает. */
export const REVIEW_KLASS_ORDER: readonly ReviewKlass[] = REVIEW_KLASSES;

export const REVIEW_KLASS_LABELS: Record<ReviewKlass, string> = {
  READY: 'готово к закрытию',
  WAIT_ITER: 'ждёт итерации',
  WAIT_REVIEW: 'ждёт ревью',
  NO_CODE: 'без кода',
};

export function isReviewKlass(value: unknown): value is ReviewKlass {
  return typeof value === 'string' && (REVIEW_KLASSES as readonly string[]).includes(value);
}

/* ---------- карточка и сводка ---------- */

export interface ReviewQueueCard {
  /** id карточки: k5096 */
  cardId: string;
  title: string;
  klass: ReviewKlass;
  /** код: в origin/dev есть коммит с id карточки */
  hasCommit: boolean;
  /** ревью: approve в tasks/reviews.jsonl или waiver «ревью:<id>» */
  hasApprove: boolean;
  /** итерация: строка карточки в tasks/metrics-log.md */
  hasIteration: boolean;
  /** комментарий-доказательство: approve / block / отчёт в карточке */
  hasComment: boolean;
}

export interface ReviewQueueSummary {
  ready: number;
  waitIter: number;
  waitReview: number;
  noCode: number;
}

/** Класс по гейтам: первое невыполненное условие решает (review-drain.classify). */
export function classifyReviewCard(flags: Pick<ReviewQueueCard, 'hasCommit' | 'hasApprove' | 'hasIteration'>): ReviewKlass {
  if (!flags.hasCommit) return 'NO_CODE';
  if (!flags.hasApprove) return 'WAIT_REVIEW';
  if (!flags.hasIteration) return 'WAIT_ITER';
  return 'READY';
}

/** Карточка из гейтов: klass не задаётся руками, а выводится - дубль правила невозможен. */
export function makeReviewCard(input: Omit<ReviewQueueCard, 'klass'>): ReviewQueueCard {
  return { ...input, klass: classifyReviewCard(input) };
}

export function summarizeReviewQueue(cards: readonly ReviewQueueCard[]): ReviewQueueSummary {
  const summary: ReviewQueueSummary = { ready: 0, waitIter: 0, waitReview: 0, noCode: 0 };
  for (const card of cards) {
    if (card.klass === 'READY') summary.ready += 1;
    else if (card.klass === 'WAIT_ITER') summary.waitIter += 1;
    else if (card.klass === 'WAIT_REVIEW') summary.waitReview += 1;
    else summary.noCode += 1;
  }
  return summary;
}

/** Почему карточка ещё не закрыта: первый невыполненный гейт. */
export function whyText(card: ReviewQueueCard): string {
  if (!card.hasCommit) return 'нет коммита карточки в origin/dev';
  if (!card.hasApprove) return 'нет approve ревьюера или waiver';
  if (!card.hasIteration) return 'нет строки итерации в metrics-log';
  return 'код, ревью и итерация на месте';
}

/** Что нужно сделать, чтобы карточка стала готовой к закрытию. */
export function needText(card: ReviewQueueCard): string {
  if (!card.hasCommit) return 'влитый коммит с id карточки';
  if (!card.hasApprove) return 'approve ревью или waiver «ревью:' + card.cardId + '»';
  if (!card.hasIteration) return 'закрыть итерацию';
  return 'выполнить команду закрытия';
}

/** Ретро по умолчанию для закрытия уже влитой карточки. */
export const CLOSE_RETRO = 'review-drain: карточка уже влита в origin/dev, ревью и итерация записаны - закрываю после сверки Review';

/** Команда закрытия - только текст для показа и копирования: панель карточки не закрывает. */
export function closeCommand(cardId: string, retro: string = CLOSE_RETRO): string {
  return 'node scripts/card.mjs close ' + cardId + ' --retro "' + retro + '"';
}

/* ---------- контракт инструмента review_queue_list ---------- */

export type ReviewQueueListArgs = Record<string, never>;

export interface ReviewQueueToolArgs {
  review_queue_list: ReviewQueueListArgs;
}

export type ReviewQueueToolName = keyof ReviewQueueToolArgs;

/** Транспорт review_*: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface ReviewQueueToolTransport {
  call<K extends ReviewQueueToolName>(name: K, args: ReviewQueueToolArgs[K]): Promise<ToolEnvelope>;
}

export interface ReviewQueuePage {
  cards: ReviewQueueCard[];
  summary: ReviewQueueSummary;
}

export interface ReviewQueueApi {
  list(input?: ReviewQueueListArgs): Promise<ReviewQueuePage>;
}

/* ---------- разбор конверта ---------- */

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boolField(value: JsonObject, key: string, cardId: string): boolean {
  const field = value[key];
  if (typeof field !== 'boolean') throw malformedError('У карточки ' + cardId + ' нет поля ' + key);
  return field;
}

function numberField(value: JsonObject, key: string): number {
  const field = value[key];
  if (typeof field !== 'number' || !Number.isFinite(field)) throw malformedError('В сводке Review нет числа ' + key);
  return field;
}

function parseCard(value: unknown): ReviewQueueCard {
  if (!isObject(value)) throw malformedError('Карточка Review - не объект');
  const cardId = value.cardId;
  if (typeof cardId !== 'string' || !cardId) throw malformedError('У карточки Review нет cardId');
  const klass = value.klass;
  if (!isReviewKlass(klass)) throw malformedError('У карточки ' + cardId + ' неизвестный класс: ' + String(klass));
  const card: ReviewQueueCard = {
    cardId,
    title: typeof value.title === 'string' ? value.title : '',
    klass,
    hasCommit: boolField(value, 'hasCommit', cardId),
    hasApprove: boolField(value, 'hasApprove', cardId),
    hasIteration: boolField(value, 'hasIteration', cardId),
    hasComment: boolField(value, 'hasComment', cardId),
  };
  const expected = classifyReviewCard(card);
  if (klass !== expected) {
    throw malformedError('У карточки ' + cardId + ' класс ' + klass + ' не сходится с гейтами (' + expected + ')');
  }
  return card;
}

function parseSummary(value: unknown, cards: ReviewQueueCard[]): ReviewQueueSummary {
  if (!isObject(value)) throw malformedError('Ответ review_queue_list без сводки');
  const summary: ReviewQueueSummary = {
    ready: numberField(value, 'ready'),
    waitIter: numberField(value, 'waitIter'),
    waitReview: numberField(value, 'waitReview'),
    noCode: numberField(value, 'noCode'),
  };
  const expected = summarizeReviewQueue(cards);
  if (
    summary.ready !== expected.ready
    || summary.waitIter !== expected.waitIter
    || summary.waitReview !== expected.waitReview
    || summary.noCode !== expected.noCode
  ) {
    throw malformedError('Сводка review_queue_list не сходится с карточками');
  }
  return summary;
}

export function createReviewQueueApi(
  transport: ReviewQueueToolTransport = createMockReviewQueueTransport(),
): ReviewQueueApi {
  return {
    async list(input = {}) {
      const envelope = await transport.call('review_queue_list', input);
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      if (!Array.isArray(envelope.cards)) throw malformedError('Ответ review_queue_list без списка карточек');
      const cards = envelope.cards.map(parseCard);
      return { cards, summary: parseSummary(envelope.summary, cards) };
    },
  };
}

/* ---------- мок-бэкенд ---------- */

export interface MockReviewQueueState {
  cards: ReviewQueueCard[];
}

export interface MockReviewQueueSeed {
  cards?: ReviewQueueCard[];
}

export interface MockReviewQueueCall {
  name: ReviewQueueToolName;
  args: unknown;
}

export interface MockReviewQueueTransport extends ReviewQueueToolTransport {
  calls(): readonly MockReviewQueueCall[];
  failNext(name: ReviewQueueToolName, error: ToolError): void;
  snapshot(): MockReviewQueueState;
}

/** Демо-снимок: все четыре класса, чтобы экран проверялся без сервера. */
export const SEED_REVIEW_CARDS: ReviewQueueCard[] = [
  makeReviewCard({ cardId: 'k4603', title: 'Поиск: регистр в запросе', hasCommit: true, hasApprove: true, hasIteration: true, hasComment: true }),
  makeReviewCard({ cardId: 'k4994', title: 'Отчёт review-drain: числа на живой доске', hasCommit: true, hasApprove: true, hasIteration: false, hasComment: true }),
  makeReviewCard({ cardId: 'k5088', title: 'Панель: экран «Агенты»', hasCommit: true, hasApprove: false, hasIteration: false, hasComment: true }),
  makeReviewCard({ cardId: 'k5076', title: 'ADR 0001: SQLite - единственный писатель', hasCommit: true, hasApprove: false, hasIteration: false, hasComment: false }),
  makeReviewCard({ cardId: 'k4702', title: 'Поиск: падает на пустом запросе', hasCommit: true, hasApprove: false, hasIteration: false, hasComment: true }),
  makeReviewCard({ cardId: 'k4712', title: 'Журнал: примеры событий', hasCommit: true, hasApprove: true, hasIteration: false, hasComment: false }),
  makeReviewCard({ cardId: 'k5101', title: 'Метрики: пустое состояние', hasCommit: false, hasApprove: false, hasIteration: false, hasComment: false }),
  makeReviewCard({ cardId: 'k5105', title: 'Доска: архивация Done', hasCommit: false, hasApprove: false, hasIteration: false, hasComment: true }),
];

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): SuccessEnvelope {
  return { ok: true, ...fields };
}

/**
 * Мок-бэкенд review_queue_list: состояние очереди в памяти, ответы в том же
 * конверте, что у сервера. Замена на настоящий транспорт не меняет экран.
 */
export function createMockReviewQueueTransport(options: { seed?: MockReviewQueueSeed } = {}): MockReviewQueueTransport {
  const state: MockReviewQueueState = {
    cards: JSON.parse(JSON.stringify(options.seed?.cards ?? SEED_REVIEW_CARDS)) as ReviewQueueCard[],
  };
  const failures = new Map<ReviewQueueToolName, ToolError[]>();
  const log: MockReviewQueueCall[] = [];

  const handlers: { [K in ReviewQueueToolName]: (args: ReviewQueueToolArgs[K]) => ToolEnvelope } = {
    review_queue_list: () => ok({ cards: wire(state.cards), summary: wire(summarizeReviewQueue(state.cards)) }),
  };

  const call = async <K extends ReviewQueueToolName>(name: K, args: ReviewQueueToolArgs[K]): Promise<ToolEnvelope> => {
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
      return JSON.parse(JSON.stringify(state)) as MockReviewQueueState;
    },
  };
}
