/* История событий карточки: тот же контракт log_tail, что у журнала (journal.ts),
   но лента одной карточки - фильтр card, пагинация по курсору since и дедуп по id.
   Экран ходит только сюда: замена мока на настоящий транспорт не меняет ленту. */

import { errorFromEnvelope, malformedError } from './errors';
import {
  createMockJournalTransport,
  parseJournalEvent,
  type JournalEvent,
  type JournalToolTransport,
} from './journal';
import type { LogTailArgs } from './toolContract';
import type { JsonObject } from './types';

/** Размер страницы по умолчанию: тот же, что у журнала. */
export const CARD_EVENTS_PAGE_SIZE = 50;

export interface CardEventsOptions {
  /** Курсор: id последнего показанного события; страница берётся строго после него. */
  since?: number | null;
  limit?: number;
  /** Фильтр по типу события (kind на проводе). */
  kind?: string;
}

export interface CardEventsPage {
  /** Только новые события: по возрастанию id, без дублей и не старше курсора. */
  events: JournalEvent[];
  /** Курсор следующей страницы: id последнего события; null - ничего не загружено. */
  cursor: number | null;
  /** Страница полная - возможно, есть ещё. */
  hasMore: boolean;
}

export interface CardEventsApi {
  list(cardId: string, options?: CardEventsOptions): Promise<CardEventsPage>;
}

export interface AppliedPage<T> {
  events: T[];
  cursor: number | null;
  duplicates: number;
}

/**
 * Одна страница ленты по курсору: по возрастанию id, без дублей и не старше курсора -
 * то же правило, что у realtime.applyEvents (realtime.ts), но для строк журнала.
 */
export function applyPage<T extends { id: number }>(batch: readonly T[], cursor: number | null): AppliedPage<T> {
  const fresh = batch
    .filter((event) => cursor === null || event.id > cursor)
    .sort((a, b) => a.id - b.id);
  const byId = new Map<number, T>();
  for (const event of fresh) if (!byId.has(event.id)) byId.set(event.id, event);
  const events = [...byId.values()];
  const last = events[events.length - 1];
  return { events, cursor: last ? last.id : cursor, duplicates: batch.length - events.length };
}

/** Слияние страниц для ленты: дубли по id отбрасываются, порядок - от новых к старым. */
export function mergeEvents(current: readonly JournalEvent[], next: readonly JournalEvent[]): JournalEvent[] {
  return applyPage([...current, ...next], null).events.sort((a, b) => b.id - a.id);
}

/** Время события коротко: ДД.ММ ЧЧ:ММ из ISO-строки; нераспознанное возвращается как есть. */
export function formatEventTime(ts: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(ts);
  return match ? match[3] + '.' + match[2] + ' ' + match[4] + ':' + match[5] : ts;
}

/** Payload одной строкой: пары «ключ: значение», длинное обрезается. */
export function payloadBrief(payload: JsonObject, maxLength = 120): string {
  const entries = Object.entries(payload);
  if (entries.length === 0) return 'без payload';
  const text = entries
    .map(([key, value]) => key + ': ' + (typeof value === 'string' ? value : JSON.stringify(value)))
    .join(' · ');
  return text.length > maxLength ? text.slice(0, maxLength - 1) + '…' : text;
}

export function createCardEventsApi(transport: JournalToolTransport = createMockJournalTransport()): CardEventsApi {
  return {
    async list(cardId, options = {}) {
      if (!cardId) throw malformedError('cardEvents: нужен cardId');
      const limit = Math.max(1, Math.floor(options.limit ?? CARD_EVENTS_PAGE_SIZE));
      const since = options.since ?? null;
      const args: LogTailArgs = {
        card: cardId,
        limit,
        ...(since === null ? {} : { since }),
        ...(options.kind ? { kind: options.kind } : {}),
      };
      const envelope = await transport.call('log_tail', args);
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      if (!Array.isArray(envelope.events)) throw malformedError('Ответ log_tail без списка events');
      const batch = envelope.events.map(parseJournalEvent);
      const page = applyPage(batch, since);
      return { events: page.events, cursor: page.cursor, hasMore: page.events.length > 0 && batch.length >= limit };
    },
  };
}
