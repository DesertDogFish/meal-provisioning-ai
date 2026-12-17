/* Realtime панели: контракт клиента из UI-DATA-MODEL §8, транспорт не важен.
   Курсор since = id последнего применённого события; дедупликация по id; при разрыве
   переподключение с тем же курсором и добор пропущенного; порядок применения - по id.
   Транспорт (подписка плагина или поллинг log_tail) поставляет EventSource снаружи - итог S0. */

import { toToolError, type ToolError } from './errors';
import type { EventEnvelope } from './types';

export interface EventSource {
  fetch(since: number | null, limit: number): Promise<EventEnvelope[]>;
}

export interface Scheduler {
  setTimeout(handler: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const defaultScheduler: Scheduler = {
  setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type RealtimeState = 'idle' | 'connecting' | 'online' | 'offline';

export interface RealtimeClientOptions {
  source: EventSource;
  onEvents: (events: EventEnvelope[]) => void;
  onState?: (state: RealtimeState, error?: ToolError) => void;
  /** Интервал поллинга/повтора после разрыва. */
  intervalMs?: number;
  /** Размер страницы: полная страница значит «может быть ещё», добор идёт сразу. */
  limit?: number;
  /** Курсор после перезагрузки панели: продолжаем с последнего применённого события. */
  initialCursor?: number | null;
  scheduler?: Scheduler;
}

export interface RealtimeClient {
  start(): void;
  stop(): void;
  /** Один запрос-применение; вручную - для тестов и кнопки «Повторить». */
  pollOnce(): Promise<void>;
  state(): RealtimeState;
  cursor(): number | null;
}

export interface ApplyResult {
  applied: EventEnvelope[];
  cursor: number | null;
  duplicates: number;
}

/** Отбирает новые события: по возрастанию id, без дублей и не старше курсора. */
export function applyEvents(batch: readonly EventEnvelope[], cursor: number | null): ApplyResult {
  const seen = new Set<number>();
  const applied: EventEnvelope[] = [];
  let next = cursor;
  let duplicates = 0;
  for (const event of [...batch].sort((a, b) => a.id - b.id)) {
    if (seen.has(event.id) || (next !== null && event.id <= next)) {
      duplicates += 1;
      continue;
    }
    seen.add(event.id);
    applied.push(event);
    next = event.id;
  }
  return { applied, cursor: next, duplicates };
}

export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const intervalMs = options.intervalMs ?? 3000;
  const limit = options.limit ?? 200;
  const scheduler = options.scheduler ?? defaultScheduler;

  let cursor: number | null = options.initialCursor ?? null;
  let state: RealtimeState = 'idle';
  let running = false;
  let inFlight = false;
  let timer: unknown = null;

  const setState = (next: RealtimeState, error?: ToolError): void => {
    if (state === next && !error) return;
    state = next;
    options.onState?.(next, error);
  };

  const schedule = (ms: number): void => {
    if (!running) return;
    if (timer !== null) scheduler.clearTimeout(timer);
    timer = scheduler.setTimeout(() => {
      timer = null;
      void pollOnce();
    }, ms);
  };

  const pollOnce = async (): Promise<void> => {
    if (inFlight) return;
    inFlight = true;
    let delay = intervalMs;
    try {
      const batch = await options.source.fetch(cursor, limit);
      const result = applyEvents(batch, cursor);
      cursor = result.cursor;
      if (result.applied.length) options.onEvents(result.applied);
      setState('online');
      // Полная страница - вероятно, есть ещё: добираем сразу, не ждём тик.
      delay = batch.length >= limit ? 0 : intervalMs;
    } catch (error) {
      setState('offline', toToolError(error));
      // Курсор не двигается: при восстановлении связи доберём пропущенное тем же since.
    } finally {
      inFlight = false;
      schedule(delay);
    }
  };

  return {
    start() {
      if (running) return;
      running = true;
      setState('connecting');
      schedule(0);
    },
    stop() {
      running = false;
      if (timer !== null) scheduler.clearTimeout(timer);
      timer = null;
      setState('idle');
    },
    pollOnce,
    state: () => state,
    cursor: () => cursor,
  };
}

/** EventSource поверх инструмента log_tail (поллинг до решения S0 о подписке). */
export function toolsEventSource(
  logTail: (args?: { kind?: string; card?: string; since?: number; limit?: number }) => Promise<EventEnvelope[]>,
  filter: { kind?: string; card?: string } = {},
): EventSource {
  return {
    fetch: (since, limit) =>
      logTail({ ...filter, ...(since === null ? {} : { since }), limit }),
  };
}
