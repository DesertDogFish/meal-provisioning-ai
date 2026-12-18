/* Журнал событий панели: строка ленты, контракт инструмента log_tail,
   мок-транспорт и чистые правила - фильтрация на клиенте, пагинация по курсору
   и хранение фильтров в query-параметрах. Экран Journal ходит только сюда:
   замена мока на настоящий транспорт не меняет экран. */

import { errorFromEnvelope, malformedError, offlineError, type ToolError } from './errors';
import type { LogTailArgs, SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { Actor, EventEnvelope, JsonObject, JsonValue } from './types';

/* ---------- событие журнала ---------- */

/** Строка журнала в том виде, как её понимает экран: проекция EventEnvelope. */
export interface JournalEvent {
  id: number;
  /** ISO-время события, как отдал сервер */
  ts: string;
  /** тип события из реестра O.2 (kind на проводе) */
  type: string;
  /** действующее лицо: имя агента, а без него - роль (user/lead/system) */
  actor: string;
  /** рука эксперимента: 0 | 1, вне эксперимента - null */
  arm: 0 | 1 | null;
  cardId: string | null;
  payload: JsonObject;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Одно событие с провода: неверная форма - malformed, а не тихая пустая строка. */
export function parseJournalEvent(value: unknown): JournalEvent {
  if (!isObject(value)) throw malformedError('Событие журнала - не объект');
  const { id, ts, kind, agent, actor, arm, cardId, payload } = value;
  if (typeof id !== 'number' || !Number.isFinite(id)) throw malformedError('У события журнала нет числового id');
  if (typeof ts !== 'string' || !ts) throw malformedError('У события ' + id + ' нет времени ts');
  if (typeof kind !== 'string' || !kind) throw malformedError('У события ' + id + ' нет типа kind');
  return {
    id,
    ts,
    type: kind,
    actor: typeof agent === 'string' && agent ? agent : typeof actor === 'string' && actor ? actor : 'system',
    arm: arm === 0 || arm === 1 ? arm : null,
    cardId: typeof cardId === 'string' && cardId ? cardId : null,
    payload: isObject(payload) ? payload : {},
  };
}

/** Лента от новых к старым: по времени, при равенстве - по id. */
export function sortNewestFirst(events: readonly JournalEvent[]): JournalEvent[] {
  return [...events].sort((a, b) => b.ts.localeCompare(a.ts) || b.id - a.id);
}

/** Сегодняшний день панели (локальная зона) как YYYY-MM-DD - для подписей «Сегодня/Вчера». */
export function localDayKey(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

/* ---------- фильтры на клиенте ---------- */

export const ALL = 'all';

export interface JournalFilters {
  /** выбранные типы; пусто - все типы */
  types: string[];
  /** ALL - все акторы */
  actor: string;
  /** ALL - все карточки */
  card: string;
  /** YYYY-MM-DD, '' - без нижней границы */
  from: string;
  /** YYYY-MM-DD, '' - без верхней границы */
  to: string;
  search: string;
}

export const EMPTY_JOURNAL_FILTERS: JournalFilters = { types: [], actor: ALL, card: ALL, from: '', to: '', search: '' };

/** Мультиселект типов: пустой список значит «все», а не «ни одного». */
export function matchesType(event: JournalEvent, types: readonly string[]): boolean {
  return types.length === 0 || types.includes(event.type);
}

export function matchesActor(event: JournalEvent, actor: string): boolean {
  return actor === ALL || event.actor === actor;
}

export function matchesCard(event: JournalEvent, card: string): boolean {
  return card === ALL || event.cardId === card;
}

/** Период по дню события: границы включительно, пустая граница не ограничивает. */
export function matchesPeriod(event: JournalEvent, from: string, to: string): boolean {
  const day = event.ts.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function matchesSearch(event: JournalEvent, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  const haystack = [event.type, event.actor, event.cardId ?? '', JSON.stringify(event.payload)].join(' ').toLowerCase();
  return haystack.includes(query);
}

/** Все условия сразу: событие показывается, только если подходит под каждое. */
export function filterJournalEvents(events: readonly JournalEvent[], filters: JournalFilters): JournalEvent[] {
  return events.filter(
    (event) =>
      matchesType(event, filters.types)
      && matchesActor(event, filters.actor)
      && matchesCard(event, filters.card)
      && matchesPeriod(event, filters.from, filters.to)
      && matchesSearch(event, filters.search),
  );
}

/** Фильтры отличаются от пустых - нужна кнопка сброса. */
export function hasJournalFilters(filters: JournalFilters): boolean {
  return filters.types.length > 0
    || filters.actor !== ALL
    || filters.card !== ALL
    || filters.from !== ''
    || filters.to !== ''
    || filters.search.trim() !== '';
}

/* ---------- пагинация по курсору ---------- */

export interface JournalWindow {
  /** окно от новых к старым: всё показанное, а не одна страница */
  events: JournalEvent[];
  /** курсор следующей страницы: id последнего показанного; null - показано всё */
  nextCursor: number | null;
  total: number;
}

/**
 * Окно ленты по курсору: «показать ещё» расширяет окно на страницу после
 * последнего показанного события. Курсор - id, а не смещение: новые события
 * не сдвигают уже показанное, а пропавшее событие возвращает к первой странице.
 */
export function pageByCursor(events: readonly JournalEvent[], cursor: number | null, limit: number): JournalWindow {
  const size = Math.max(1, Math.floor(limit));
  const index = cursor === null ? -1 : events.findIndex((event) => event.id === cursor);
  const shownBefore = index + 1;
  const end = Math.min(events.length, Math.max(size, shownBefore + size));
  const shown = events.slice(0, end);
  return {
    events: shown,
    nextCursor: end < events.length ? shown[shown.length - 1]?.id ?? null : null,
    total: events.length,
  };
}

/* ---------- фильтры в query-параметрах ---------- */

export const JOURNAL_QUERY_KEYS = {
  types: 'type',
  actor: 'actor',
  card: 'card',
  from: 'from',
  to: 'to',
  search: 'q',
} as const;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** День YYYY-MM-DD существует в календаре - 2026-13-99 из адреса не станет фильтром. */
function isDayKey(value: string): boolean {
  if (!DAY_RE.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Только непустые значения: чистый журнал - чистый адрес. */
export function filtersToQuery(filters: JournalFilters): URLSearchParams {
  const query = new URLSearchParams();
  if (filters.types.length) query.set(JOURNAL_QUERY_KEYS.types, filters.types.join(','));
  if (filters.actor !== ALL) query.set(JOURNAL_QUERY_KEYS.actor, filters.actor);
  if (filters.card !== ALL) query.set(JOURNAL_QUERY_KEYS.card, filters.card);
  if (filters.from) query.set(JOURNAL_QUERY_KEYS.from, filters.from);
  if (filters.to) query.set(JOURNAL_QUERY_KEYS.to, filters.to);
  if (filters.search.trim()) query.set(JOURNAL_QUERY_KEYS.search, filters.search);
  return query;
}

/** Обратное чтение: мусор в адресе не ломает экран, а откатывается к значению по умолчанию. */
export function filtersFromQuery(query: URLSearchParams): JournalFilters {
  const types = [...new Set((query.get(JOURNAL_QUERY_KEYS.types) ?? '').split(',').map((type) => type.trim()).filter(Boolean))];
  const from = query.get(JOURNAL_QUERY_KEYS.from) ?? '';
  const to = query.get(JOURNAL_QUERY_KEYS.to) ?? '';
  return {
    types,
    actor: query.get(JOURNAL_QUERY_KEYS.actor) || ALL,
    card: query.get(JOURNAL_QUERY_KEYS.card) || ALL,
    from: isDayKey(from) ? from : '',
    to: isDayKey(to) ? to : '',
    search: query.get(JOURNAL_QUERY_KEYS.search) ?? '',
  };
}

/* ---------- контракт инструмента log_tail ---------- */

/** Тот же конверт {ok,...}, что у ToolTransport панели. */
export interface JournalToolTransport {
  call(name: 'log_tail', args: LogTailArgs): Promise<ToolEnvelope>;
}

export interface JournalLoadOptions {
  /** Размер страницы log_tail; экран по умолчанию берёт 50. */
  pageSize?: number;
}

export interface JournalApi {
  /** Вся лента: страницы log_tail добираются по курсору since, пока страница не станет короткой. */
  loadEvents(options?: JournalLoadOptions): Promise<JournalEvent[]>;
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGES = 100;

export function createJournalApi(transport: JournalToolTransport = createMockJournalTransport()): JournalApi {
  return {
    async loadEvents(options = {}) {
      const pageSize = Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE));
      const events: JournalEvent[] = [];
      let since: number | undefined;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const envelope = await transport.call('log_tail', {
          ...(since === undefined ? {} : { since }),
          limit: pageSize,
        });
        if (!envelope.ok) throw errorFromEnvelope(envelope);
        if (!Array.isArray(envelope.events)) throw malformedError('Ответ log_tail без списка events');
        const batch = envelope.events.map(parseJournalEvent);
        events.push(...batch);
        if (batch.length < pageSize) return events;
        const last = batch[batch.length - 1];
        if (!last || (since !== undefined && last.id <= since)) throw malformedError('log_tail не двигает курсор since');
        since = last.id;
      }
      throw malformedError('log_tail: больше ' + MAX_PAGES + ' страниц без конца');
    },
  };
}

/* ---------- мок-транспорт ---------- */

export interface MockJournalCall {
  name: 'log_tail';
  args: LogTailArgs;
}

export interface MockJournalState {
  events: EventEnvelope[];
  offline: boolean;
}

export interface MockJournalTransportOptions {
  seed?: EventEnvelope[];
}

export interface MockJournalTransport extends JournalToolTransport {
  calls(): readonly MockJournalCall[];
  failNext(name: 'log_tail', error: ToolError): void;
  setOffline(offline: boolean): void;
  snapshot(): MockJournalState;
}

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): SuccessEnvelope {
  return { ok: true, ...fields };
}

/** Событие для сида и тестов: остальные поля конверта - заглушки мока. */
export function journalEnvelope(input: {
  id: number;
  ts: string;
  kind: string;
  actor?: Actor;
  agent?: string | null;
  model?: string | null;
  cardId?: string | null;
  arm?: 0 | 1 | null;
  expId?: string | null;
  payload?: JsonObject;
}): EventEnvelope {
  return {
    id: input.id,
    ts: input.ts,
    kind: input.kind,
    cardId: input.cardId ?? null,
    agent: input.agent ?? null,
    model: input.model ?? null,
    actor: input.actor ?? (input.agent ? 'agent' : 'system'),
    expId: input.expId ?? null,
    arm: input.arm ?? null,
    payload: input.payload ?? {},
    rulesVersion: 'mock',
  };
}

/** Демо-лента: все типы событий журнала, разные акторы, дни и одна экспериментальная рука. */
export const SEED_JOURNAL_EVENTS: EventEnvelope[] = [
  journalEnvelope({ id: 108, ts: '2026-12-18T14:32:00', kind: 'ci', cardId: 'k4687', payload: { text: 'CI: прогон #4821 зелёный', run: 4821, status: 'green' } }),
  journalEnvelope({ id: 107, ts: '2026-12-18T14:28:00', kind: 'commit', agent: 'coder-1m', cardId: 'k4687', payload: { text: 'Коммит a1f3c2e — «store: card.moved»', commit: 'a1f3c2e' } }),
  journalEnvelope({ id: 106, ts: '2026-12-18T14:12:00', kind: 'transition', agent: 'coder-1m', cardId: 'k4687', payload: { text: 'Переход Todo → In Progress', from: 'todo', to: 'in_progress' } }),
  journalEnvelope({ id: 105, ts: '2026-12-18T13:55:00', kind: 'measure', actor: 'lead', agent: 'lead', arm: 1, expId: 'exp-7', cardId: 'k4687', payload: { text: 'Замер t_code — 22 мин', stage: 't_code', minutes: 22 } }),
  journalEnvelope({ id: 104, ts: '2026-12-18T13:40:00', kind: 'comment', actor: 'lead', agent: 'lead', cardId: 'k4687', payload: { text: 'Комментарий: «В Review не мержим до зелёного CI»', commentId: 'c91' } }),
  journalEnvelope({ id: 103, ts: '2026-12-18T13:32:00', kind: 'create', actor: 'lead', agent: 'lead', cardId: 'k4687', payload: { text: 'Карточка создана из эпика k4618', parent: 'k4618' } }),
  journalEnvelope({ id: 102, ts: '2026-12-18T12:04:00', kind: 'ci', cardId: 'k4657', payload: { text: 'CI на ПР #4819 красный: 2 упавших теста', run: 4819, status: 'red', failed: 2 } }),
  journalEnvelope({ id: 101, ts: '2026-12-18T11:50:00', kind: 'transition', agent: 'coder-3o', cardId: 'k4694', payload: { text: 'Переход In Progress → Review', from: 'in_progress', to: 'review' } }),
  journalEnvelope({ id: 100, ts: '2026-12-17T18:20:00', kind: 'transition', actor: 'lead', agent: 'lead', cardId: 'k4690', payload: { text: 'Переход Review → Done', from: 'review', to: 'done' } }),
  journalEnvelope({ id: 99, ts: '2026-12-17T17:05:00', kind: 'commit', agent: 'coder-3o', cardId: 'k4694', payload: { text: 'Коммит 7d0c9a1 — «test fixtures»', commit: '7d0c9a1' } }),
  journalEnvelope({ id: 98, ts: '2026-12-17T15:48:00', kind: 'transition', actor: 'lead', agent: 'lead', cardId: 'k4691', payload: { text: 'Переход Triage → Todo', from: 'triage', to: 'todo' } }),
  journalEnvelope({ id: 97, ts: '2026-12-17T11:15:00', kind: 'measure', actor: 'lead', agent: 'lead', arm: 0, expId: 'exp-7', cardId: 'k4694', payload: { text: 'Замер t_review — 3 мин', stage: 't_review', minutes: 3 } }),
  journalEnvelope({ id: 96, ts: '2026-12-16T19:02:00', kind: 'comment', actor: 'lead', agent: 'lead', cardId: 'k4691', payload: { text: 'Комментарий: «нужен отчёт с числами»', commentId: 'c87' } }),
  journalEnvelope({ id: 95, ts: '2026-12-16T16:44:00', kind: 'ci', cardId: 'k4700', payload: { text: 'CI: прогон #4802 зелёный', run: 4802, status: 'green' } }),
];

/**
 * Мок-бэкенд log_tail: состояние в памяти, ответы в том же конверте, что у сервера.
 * Поддерживает since/limit/kind/card как настоящий инструмент - экран можно
 * проверять без плагина, а замена на HttpTransport не меняет экран.
 */
export function createMockJournalTransport(options: MockJournalTransportOptions = {}): MockJournalTransport {
  const events: EventEnvelope[] = JSON.parse(JSON.stringify(options.seed ?? SEED_JOURNAL_EVENTS)) as EventEnvelope[];
  const failures: ToolError[] = [];
  const log: MockJournalCall[] = [];
  let offline = false;

  const call = async (name: 'log_tail', args: LogTailArgs): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const injected = failures.shift();
    if (injected) throw injected;
    if (offline) throw offlineError();
    const tail = events
      .filter((event) => args.since === undefined || event.id > args.since)
      .filter((event) => !args.kind || event.kind === args.kind)
      .filter((event) => !args.card || event.cardId === args.card)
      .sort((a, b) => a.id - b.id)
      .slice(0, args.limit ?? DEFAULT_PAGE_SIZE);
    return ok({ events: wire(tail) });
  };

  return {
    call,
    calls() {
      return log;
    },
    failNext(name, error) {
      if (name === 'log_tail') failures.push(error);
    },
    setOffline(value) {
      offline = value;
    },
    snapshot() {
      return { events: JSON.parse(JSON.stringify(events)) as EventEnvelope[], offline };
    },
  };
}
