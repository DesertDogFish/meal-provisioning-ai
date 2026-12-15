/**
 * Отправка warn/error-логов на бэкенд пачками.
 *
 * Очередь живёт в памяти: при обрыве сети пачка не теряется, а ждёт
 * следующего enqueue/flush и уходит с ТЕМИ ЖЕ correlationId/requestId -
 * идентификаторы хранятся вместе с элементом очереди, а не генерируются
 * заново при повторе. Очередь ограничена maxQueue: при переполнении
 * выбрасываются самые старые записи.
 */

import type { LogEntry } from './logTypes';

export interface LogTransportOptions {
  endpoint: string;
  fetchImpl?: typeof fetch;
  /** Сколько записей отправлять одной пачкой (по умолчанию 20). */
  batchSize?: number;
  /** Предел очереди ожидания (по умолчанию 100). */
  maxQueue?: number;
  /** Поставщик access-токена для заголовка Authorization (в тело он не попадает). */
  getAuthToken?: () => string | null;
  onSendError?: (error: unknown) => void;
}

interface LogPayloadEntry {
  ts: string;
  level: LogEntry['level'];
  message: string;
  context: Record<string, string>;
  error?: { name: string; message: string; stack?: string };
}

const DEFAULT_BATCH_SIZE = 20;
const DEFAULT_MAX_QUEUE = 100;

const MAX_CONTEXT_VALUE = 500;
const MAX_CONTEXT_KEYS = 20;
const MAX_ERROR_STACK = 4000;

/** Контекст - плоские строки: бэкенд принимает Map<String,String> и не парсит вложенное. */
function stringifyContext(context: LogEntry['context']): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(context).slice(0, MAX_CONTEXT_KEYS)) {
    const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
    result[key] = text.length > MAX_CONTEXT_VALUE ? `${text.slice(0, MAX_CONTEXT_VALUE)}…` : text;
  }
  return result;
}

function toPayload(entry: LogEntry): LogPayloadEntry {
  return {
    ts: entry.ts,
    level: entry.level,
    message: entry.message,
    context: stringifyContext(entry.context),
    ...(entry.error
      ? {
          error: {
            name: entry.error.name.slice(0, 120),
            message: entry.error.message.slice(0, 2000),
            ...(entry.error.stack ? { stack: entry.error.stack.slice(0, MAX_ERROR_STACK) } : {}),
          },
        }
      : {}),
  };
}

function defaultAuthToken(): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem('accessToken');
  } catch {
    return null;
  }
}

export class LogTransport {
  private readonly endpoint: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly batchSize: number;
  private readonly maxQueue: number;
  private readonly getAuthToken: () => string | null;
  private readonly onSendError?: (error: unknown) => void;
  private queue: LogEntry[] = [];
  private inFlight: Promise<void> | null = null;

  constructor(options: LogTransportOptions) {
    this.endpoint = options.endpoint;
    this.fetchImpl = options.fetchImpl;
    this.batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
    this.maxQueue = options.maxQueue ?? DEFAULT_MAX_QUEUE;
    this.getAuthToken = options.getAuthToken ?? defaultAuthToken;
    this.onSendError = options.onSendError;
  }

  get pending(): number {
    return this.queue.length;
  }

  enqueue(entry: LogEntry): void {
    this.queue.push(entry);
    if (this.queue.length > this.maxQueue) {
      this.queue.splice(0, this.queue.length - this.maxQueue);
    }
    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }
  }

  /** Отправляет одну пачку; параллельные вызовы ждут тот же промис. */
  flush(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (this.queue.length === 0) return Promise.resolve();

    const batch = this.queue.slice(0, this.batchSize);
    this.inFlight = this.send(batch)
      .then(() => {
        this.queue.splice(0, batch.length);
      })
      .catch((error: unknown) => {
        this.onSendError?.(error);
      })
      .finally(() => {
        this.inFlight = null;
      });
    return this.inFlight;
  }

  private async send(batch: LogEntry[]): Promise<void> {
    const fetchImpl = this.fetchImpl ?? globalThis.fetch;
    if (typeof fetchImpl !== 'function') throw new Error('fetch недоступен');

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const correlationId = batch[batch.length - 1]?.context.correlationId;
    if (typeof correlationId === 'string' && correlationId) {
      headers['X-Correlation-Id'] = correlationId;
    }
    const token = this.getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetchImpl(this.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ entries: batch.map(toPayload) }),
      keepalive: true,
    });

    if (response.ok) return;
    // 4xx кроме 401/429 - контракт или размер: повтор не поможет, пачку выбрасываем.
    if (response.status >= 400 && response.status < 500 && response.status !== 401 && response.status !== 429) {
      return;
    }
    throw new Error(`log endpoint responded ${response.status}`);
  }
}