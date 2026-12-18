/* Глобальный поиск карточек: контракт инструмента card_search поверх общего
   конверта {ok,...} (Приложение F) и мок-транспорт в памяти. Инструмент ещё не
   объявлен в toolContract панели - как agents_list / review_queue_list, экран
   ходит через тот же протокол, что и к настоящему серверу. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import { COLUMN_IDS, type ColumnId, type JsonObject, type JsonValue } from './types';

/** Потолок выдачи поиска: в выпадающем списке шапки не больше 8 строк. */
export const SEARCH_MAX_RESULTS = 8;

export type SearchMatchType = 'id' | 'title';

/** Один результат: карточка, её колонка и чем совпал запрос. */
export interface CardSearchHit {
  cardId: string;
  title: string;
  column: ColumnId;
  matchType: SearchMatchType;
}

export interface CardSearchArgs {
  query: string;
  limit?: number;
}

/* ---------- контракт инструмента card_search ---------- */

export interface SearchToolArgs {
  card_search: CardSearchArgs;
}

export type SearchToolName = keyof SearchToolArgs;

/** Транспорт card_search: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface SearchToolTransport {
  call<K extends SearchToolName>(name: K, args: SearchToolArgs[K]): Promise<ToolEnvelope>;
}

export interface SearchRequest {
  query: string;
  /** Отмена устаревшего запроса: после abort результат не применяется. */
  signal?: AbortSignal;
}

export interface SearchApi {
  search(request: SearchRequest | string): Promise<CardSearchHit[]>;
}

/* ---------- отмена ---------- */

function abortError(): Error {
  const error = new Error('Поиск отменён');
  error.name = 'AbortError';
  return error;
}

export function isAbortError(value: unknown): boolean {
  return typeof value === 'object' && value !== null && (value as { name?: unknown }).name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/* ---------- подсветка совпадения ---------- */

export interface MatchParts {
  before: string;
  match: string;
  after: string;
}

/** Разбивает текст на «до / совпадение / после» без учёта регистра: для <mark>. */
export function matchParts(text: string, query: string): MatchParts {
  const needle = query.trim();
  const index = needle ? text.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  if (index < 0) return { before: text, match: '', after: '' };
  return {
    before: text.slice(0, index),
    match: text.slice(index, index + needle.length),
    after: text.slice(index + needle.length),
  };
}

/* ---------- разбор конверта ---------- */

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseHit(value: JsonValue): CardSearchHit {
  if (!isObject(value)) throw malformedError('Результат поиска - не объект');
  const cardId = value.cardId;
  const title = value.title;
  const column = value.column;
  const matchType = value.matchType;
  if (typeof cardId !== 'string' || !cardId) throw malformedError('У результата поиска нет cardId');
  if (typeof title !== 'string') throw malformedError('У результата поиска ' + cardId + ' нет title');
  if (typeof column !== 'string' || !(COLUMN_IDS as readonly string[]).includes(column)) {
    throw malformedError('У результата поиска ' + cardId + ' неизвестная колонка');
  }
  if (matchType !== 'id' && matchType !== 'title') {
    throw malformedError('У результата поиска ' + cardId + ' неизвестный matchType');
  }
  return { cardId, title, column: column as ColumnId, matchType };
}

function clampLimit(limit: number | undefined): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return SEARCH_MAX_RESULTS;
  return Math.max(1, Math.min(SEARCH_MAX_RESULTS, Math.floor(limit)));
}

export function createSearchApi(transport: SearchToolTransport = createMockSearchTransport()): SearchApi {
  return {
    async search(request) {
      const { query, signal } = typeof request === 'string' ? { query: request } : request;
      throwIfAborted(signal);
      const envelope = await transport.call('card_search', { query });
      throwIfAborted(signal);
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      if (!Array.isArray(envelope.cards)) throw malformedError('Ответ card_search без списка карточек');
      return envelope.cards.map(parseHit).slice(0, SEARCH_MAX_RESULTS);
    },
  };
}

/* ---------- мок-бэкенд ---------- */

/** Карточка мок-каталога: id, заголовок и колонка доски. */
export interface SearchCard {
  cardId: string;
  title: string;
  column: ColumnId;
}

export interface MockSearchState {
  cards: SearchCard[];
}

export interface MockSearchSeed {
  cards?: SearchCard[];
}

export interface MockSearchCall {
  name: SearchToolName;
  args: unknown;
}

export interface MockSearchTransport extends SearchToolTransport {
  calls(): readonly MockSearchCall[];
  failNext(name: SearchToolName, error: ToolError): void;
  snapshot(): MockSearchState;
}

/** Демо-каталог: id совпадают с карточками панели, чтобы Enter открывал живой drawer. */
export const SEED_SEARCH_CARDS: SearchCard[] = [
  { cardId: 'k4702', title: 'Поиск: падает на пустом запросе', column: 'triage' },
  { cardId: 'k4705', title: 'README: описать флоу карточки', column: 'triage' },
  { cardId: 'k4708', title: 'Drawer не открывается на 1024 px', column: 'triage' },
  { cardId: 'k4710', title: 'Тултип: не показывать на тач', column: 'triage' },
  { cardId: 'k4712', title: 'Журнал: примеры событий', column: 'triage' },
  { cardId: 'k4618', title: 'EPIC: оркестратор как плагин', column: 'todo' },
  { cardId: 'k4688', title: 'Колонка Done: свёрнутый режим', column: 'todo' },
  { cardId: 'k4687', title: 'Флоу + store: событие двигает карточку', column: 'in_progress' },
  { cardId: 'k4657', title: 'Ретраи и сбои провайдера', column: 'in_progress' },
  { cardId: 'k4694', title: 'Тестовые фикстуры: 30 падений', column: 'review' },
  { cardId: 'k4701', title: 'E2E: пустой Triage', column: 'testing' },
  { cardId: 'k4700', title: 'Релиз 1.4: выкладка панели', column: 'pre_release' },
  { cardId: 'k4596', title: 'Поиск: пустой запрос', column: 'done' },
  { cardId: 'k4603', title: 'Поиск: регистр в запросе', column: 'archive' },
];

type MatchRank = 0 | 1 | 2;

function matchRank(card: SearchCard, needle: string): MatchRank | null {
  const id = card.cardId.toLowerCase();
  if (id === needle) return 0;
  if (id.startsWith(needle)) return 1;
  if (card.title.toLowerCase().includes(needle)) return 2;
  return null;
}

/** Чистый поиск: точный id, префикс id, затем текст заголовка; порядок внутри ранга - порядок каталога. */
export function searchCards(cards: readonly SearchCard[], query: string, limit = SEARCH_MAX_RESULTS): CardSearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const ranked: { card: SearchCard; rank: MatchRank }[] = [];
  for (const card of cards) {
    const rank = matchRank(card, needle);
    if (rank !== null) ranked.push({ card, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank);
  return ranked.slice(0, clampLimit(limit)).map(({ card, rank }) => ({
    cardId: card.cardId,
    title: card.title,
    column: card.column,
    matchType: rank === 2 ? 'title' : 'id',
  }));
}

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): SuccessEnvelope {
  return { ok: true, ...fields };
}

/**
 * Мок-бэкенд card_search: каталог в памяти, ответы в том же конверте, что у сервера.
 * Замена на настоящий транспорт не меняет ни экран, ни его тесты.
 */
export function createMockSearchTransport(options: { seed?: MockSearchSeed } = {}): MockSearchTransport {
  const state: MockSearchState = {
    cards: JSON.parse(JSON.stringify(options.seed?.cards ?? SEED_SEARCH_CARDS)) as SearchCard[],
  };
  const failures = new Map<SearchToolName, ToolError[]>();
  const log: MockSearchCall[] = [];

  const handlers: { [K in SearchToolName]: (args: SearchToolArgs[K]) => ToolEnvelope } = {
    card_search: (args) => {
      const query = typeof args.query === 'string' ? args.query : '';
      return ok({ cards: wire(searchCards(state.cards, query, args.limit)) });
    },
  };

  const call = async <K extends SearchToolName>(name: K, args: SearchToolArgs[K]): Promise<ToolEnvelope> => {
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
      return JSON.parse(JSON.stringify(state)) as MockSearchState;
    },
  };
}
