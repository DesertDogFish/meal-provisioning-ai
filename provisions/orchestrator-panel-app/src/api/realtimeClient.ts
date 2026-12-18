/* Realtime-клиент панели поверх канала плагина (k4875): курсор since = id последнего
   применённого события, дедуп по id, добор после разрыва с тем же курсором, отписка.
   Push идёт по логическому каналу mux DSH (S0), фолбэк - поллинг log_tail через EventSource.
   Транспорт поставляет события; смысл событий разбирают экраны. */

import { isOfflineError, offlineError, toToolError, ToolError } from './errors';
import { applyEvents, defaultScheduler, type EventSource, type Scheduler } from './realtime';
import type { EventEnvelope, JsonValue } from './types';

export type ChannelState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'offline';

/** Колбэки одной попытки подписки: транспорт сообщает о связи и событиях. */
export interface ChannelHandlers {
  /** Подписка принята сервером: добор с since доставлен или идёт. */
  onOpen(): void;
  /** Событие канала; порядок и дедуп - забота клиента. */
  onEvent(event: EventEnvelope): void;
  /** Связь потеряна; клиент переподключится с тем же курсором. */
  onClose(error?: unknown): void;
}

export interface ChannelAttempt {
  /** Отписка: закрыть канал или снять таймер. Повторный вызов безопасен. */
  close(): void;
}

/** Data-интерфейс плагина: одна попытка подписки с добором от since. */
export interface ChannelTransport {
  connect(since: number | null, handlers: ChannelHandlers): ChannelAttempt;
}

export interface RealtimeClientOptions {
  transport: ChannelTransport;
  onEvents: (events: EventEnvelope[]) => void;
  onState?: (state: ChannelState, error?: ToolError) => void;
  /** Курсор после перезагрузки панели: продолжаем с последнего применённого события. */
  initialCursor?: number | null;
  /** Задержка переподключения: base * 2^попытка, не больше max. */
  retryBaseMs?: number;
  retryMaxMs?: number;
  scheduler?: Scheduler;
  /** Проверка связи: без сети состояние offline, а не reconnecting. */
  isOnline?: () => boolean;
}

export interface RealtimeClient {
  start(): void;
  stop(): void;
  /** Переподключиться сейчас, сбросив задержку (кнопка «Повторить»). */
  retry(): void;
  state(): ChannelState;
  cursor(): number | null;
}

function defaultIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Клиент канала: одна активная попытка, переподключение с тем же курсором и дедуп по id. */
export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const scheduler = options.scheduler ?? defaultScheduler;
  const retryBaseMs = options.retryBaseMs ?? 1000;
  const retryMaxMs = options.retryMaxMs ?? 30_000;
  const isOnline = options.isOnline ?? defaultIsOnline;

  let cursor: number | null = options.initialCursor ?? null;
  let state: ChannelState = 'idle';
  let running = false;
  let failures = 0;
  let attempt: ChannelAttempt | null = null;
  let timer: unknown = null;

  const setState = (next: ChannelState, error?: ToolError): void => {
    if (state === next && error === undefined) return;
    state = next;
    options.onState?.(next, error);
  };

  const clearTimer = (): void => {
    if (timer === null) return;
    scheduler.clearTimeout(timer);
    timer = null;
  };

  const scheduleRetry = (): void => {
    if (!running) return;
    clearTimer();
    const delay = Math.min(retryBaseMs * 2 ** (failures - 1), retryMaxMs);
    timer = scheduler.setTimeout(() => {
      timer = null;
      connect();
    }, delay);
  };

  const connect = (): void => {
    if (!running) return;
    clearTimer();
    let closed = false;
    const handlers: ChannelHandlers = {
      onOpen() {
        if (closed || !running) return;
        failures = 0;
        setState('connected');
      },
      onEvent(event) {
        if (closed || !running) return;
        const result = applyEvents([event], cursor);
        if (!result.applied.length) return;
        cursor = result.cursor;
        options.onEvents(result.applied);
      },
      onClose(error) {
        if (closed) return;
        closed = true;
        if (!running) return;
        failures += 1;
        const online = isOnline();
        const reason = error ?? (online ? undefined : offlineError());
        const offline = isOfflineError(reason) || !online;
        setState(offline ? 'offline' : 'reconnecting', reason === undefined ? undefined : toToolError(reason));
        scheduleRetry();
      },
    };
    let inner: ChannelAttempt;
    try {
      inner = options.transport.connect(cursor, handlers);
    } catch (error) {
      handlers.onClose(error);
      return;
    }
    // Синхронный отказ внутри connect уже закрыл попытку - не сохраняем мёртвую.
    if (closed) {
      inner.close();
      return;
    }
    attempt = {
      close() {
        closed = true;
        inner.close();
      },
    };
  };

  return {
    start() {
      if (running) return;
      running = true;
      failures = 0;
      setState('connecting');
      connect();
    },
    stop() {
      if (!running) return;
      running = false;
      clearTimer();
      attempt?.close();
      attempt = null;
      failures = 0;
      setState('idle');
    },
    retry() {
      if (!running) return;
      failures = 0;
      attempt?.close();
      attempt = null;
      connect();
    },
    state: () => state,
    cursor: () => cursor,
  };
}

/* ---------- фолбэк: поллинг log_tail ---------- */

export interface PollingTransportOptions {
  source: EventSource;
  /** Интервал между страницами; полная страница значит «есть ещё» - добор сразу. */
  intervalMs?: number;
  limit?: number;
  scheduler?: Scheduler;
}

/**
 * Поллинг как транспорт канала: одна попытка - цикл запросов по курсору.
 * Ошибка запроса закрывает попытку, и клиент переподключается с тем же since.
 */
export function createPollingTransport(options: PollingTransportOptions): ChannelTransport {
  const intervalMs = options.intervalMs ?? 3000;
  const limit = options.limit ?? 200;
  const scheduler = options.scheduler ?? defaultScheduler;

  return {
    connect(since, handlers) {
      let cursor = since;
      let active = true;
      let timer: unknown = null;

      const stop = (): void => {
        active = false;
        if (timer !== null) scheduler.clearTimeout(timer);
        timer = null;
      };
      const schedule = (ms: number): void => {
        if (!active) return;
        timer = scheduler.setTimeout(() => {
          timer = null;
          void poll();
        }, ms);
      };
      const poll = async (): Promise<void> => {
        if (!active) return;
        let batch: EventEnvelope[];
        try {
          batch = await options.source.fetch(cursor, limit);
        } catch (error) {
          if (!active) return;
          stop();
          handlers.onClose(error);
          return;
        }
        if (!active) return;
        handlers.onOpen();
        for (const event of batch) {
          if (cursor === null || event.id > cursor) cursor = event.id;
          handlers.onEvent(event);
        }
        schedule(batch.length >= limit ? 0 : intervalMs);
      };

      void poll();
      return { close: stop };
    },
  };
}

/* ---------- push: логический канал mux DSH ---------- */

/**
 * Логический канал мультиплексора DSH: один поток в общем WebSocket /api/remote.mux.
 * Открывает сторона плагина (S0); здесь - только кадры подписки:
 *   клиент -> узел: {op:'subscribe', id, channel, since, kinds?, cardId?}
 *                   {op:'unsubscribe', id}
 *   узел -> клиент: {op:'subscribed', id} | {op:'event', id, event} | {op:'error', id, code?, message?}
 * Добор после разрыва делает узел по since - клиент лишь повторяет подписку с тем же курсором.
 */
export interface MuxChannel {
  send(frame: JsonValue): void;
  close(): void;
  /** Кадр узла - недоверенный: форму проверяет транспорт. */
  onFrame: ((frame: unknown) => void) | null;
  onClose: ((error?: unknown) => void) | null;
}

export interface MuxTransportOptions {
  /** Новый логический канал в mux на каждую попытку подписки. */
  open: () => MuxChannel;
  /** Логический канал сервера; по умолчанию 'events'. */
  channel?: string;
  /** Фильтры серверного канала (k4875). */
  kinds?: string[];
  cardId?: string;
}

function frameObject(value: unknown): { [key: string]: unknown } | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as { [key: string]: unknown }
    : null;
}

function eventFromFrame(value: unknown): EventEnvelope | null {
  const frame = frameObject(value);
  if (!frame) return null;
  const { id, kind } = frame;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 0) return null;
  if (typeof kind !== 'string' || !kind) return null;
  /* Полный контракт события гарантирует сервер: клиенту для курсора и ленты
     нужны id/kind, остальные поля панель читает как есть. */
  return frame as unknown as EventEnvelope;
}

export function createMuxTransport(options: MuxTransportOptions): ChannelTransport {
  const channel = options.channel ?? 'events';
  let nextId = 0;

  return {
    connect(since, handlers) {
      const stream = options.open();
      const id = channel + ':' + (++nextId);
      let closed = false;
      let subscribed = false;

      const detach = (): void => {
        stream.onFrame = null;
        stream.onClose = null;
      };
      const shutdown = (): void => {
        if (closed) return;
        closed = true;
        if (subscribed) {
          try {
            stream.send({ op: 'unsubscribe', id });
          } catch {
            // Канал уже закрыт - отписка не нужна.
          }
        }
        detach();
        stream.close();
      };
      const fail = (error: unknown): void => {
        if (closed) return;
        shutdown();
        handlers.onClose(error);
      };

      stream.onFrame = (raw) => {
        const frame = frameObject(raw);
        if (closed || !frame || frame.id !== id) return;
        if (frame.op === 'subscribed') {
          subscribed = true;
          handlers.onOpen();
        } else if (frame.op === 'event') {
          const event = eventFromFrame(frame.event);
          if (event) handlers.onEvent(event);
        } else if (frame.op === 'error') {
          fail(new ToolError({ code: 'server', message: typeof frame.message === 'string' ? frame.message : 'Канал отклонил подписку' }));
        }
        // Незнакомый кадр игнорируется: протокол узла может расти.
      };
      stream.onClose = (error) => {
        if (closed) return;
        closed = true;
        detach();
        handlers.onClose(error);
      };
      try {
        stream.send({
          op: 'subscribe',
          id,
          channel,
          since,
          ...(options.kinds ? { kinds: options.kinds } : {}),
          ...(options.cardId ? { cardId: options.cardId } : {}),
        });
      } catch (error) {
        fail(error);
      }
      return { close: shutdown };
    },
  };
}