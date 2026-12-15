/**
 * Единый структурный логгер фронтенда.
 *
 * Уровни debug/info/warn/error, контекст (экран, действие, карточка,
 * correlationId, requestId, длительность), redaction перед записью,
 * кольцевой буфер с зеркалом в localStorage и отправка warn/error пачками.
 *
 * Конфиг через env: VITE_LOG_LEVEL (debug|info|warn|error). Без него dev -
 * debug, прод-сборка - warn (прод не шумит). VITE_LOG_SEND=false выключает
 * отправку на бэкенд.
 */

import { LogBuffer } from './logBuffer';
import { redactContext, redactError, redactString } from './logRedaction';
import { LOG_LEVEL_WEIGHT, isLogLevel, readLogEnv } from './logTypes';
import type { LogContext, LogEntry, LogEnv, LogLevel } from './logTypes';
import { LogTransport } from './logTransport';

export interface LoggerOptions {
  level?: LogLevel;
  buffer?: LogBuffer;
  transport?: Pick<LogTransport, 'enqueue' | 'flush'> | null;
  context?: LogContext;
  /** Куда дублировать в консоль; null - только буфер. */
  consoleSink?: Pick<Console, LogLevel> | null;
  now?: () => Date;
}

let nextEntryId = 1;

/** Уровень из окружения: VITE_LOG_LEVEL, иначе warn в проде и debug в dev. */
export function resolveLogLevel(env: LogEnv = readLogEnv()): LogLevel {
  const raw = env.VITE_LOG_LEVEL?.trim().toLowerCase();
  if (isLogLevel(raw)) return raw;
  return env.PROD ? 'warn' : 'debug';
}

function formatEntry(entry: LogEntry): string {
  const context = Object.keys(entry.context).length > 0 ? ` ${JSON.stringify(entry.context)}` : '';
  const error = entry.error ? ` | ${entry.error.name}: ${entry.error.message}` : '';
  return `[${entry.level}] ${entry.message}${context}${error}`;
}

export class Logger {
  private level: LogLevel;
  private readonly baseContext: LogContext;
  private readonly buffer: LogBuffer;
  private readonly transport: Pick<LogTransport, 'enqueue' | 'flush'> | null;
  private readonly consoleSink: Pick<Console, LogLevel> | null;
  private readonly now: () => Date;
  private readonly listeners = new Set<(entry: LogEntry) => void>();

  constructor(options: LoggerOptions = {}) {
    this.level = options.level ?? resolveLogLevel();
    this.buffer = options.buffer ?? new LogBuffer();
    this.transport = options.transport ?? null;
    this.baseContext = options.context ?? {};
    this.consoleSink = options.consoleSink === undefined ? console : options.consoleSink;
    this.now = options.now ?? (() => new Date());
  }

  getLevel(): LogLevel {
    return this.level;
  }

  setLevel(level: LogLevel): void {
    this.level = level;
  }

  debug(message: string, context?: LogContext, error?: unknown): void {
    this.log('debug', message, context, error);
  }

  info(message: string, context?: LogContext, error?: unknown): void {
    this.log('info', message, context, error);
  }

  warn(message: string, context?: LogContext, error?: unknown): void {
    this.log('warn', message, context, error);
  }

  error(message: string, context?: LogContext, error?: unknown): void {
    this.log('error', message, context, error);
  }

  getEntries(): LogEntry[] {
    return this.buffer.snapshot();
  }

  clear(): void {
    this.buffer.clear();
  }

  subscribe(listener: (entry: LogEntry) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Текстовая выгрузка для агента: level - минимальный уровень (по умолчанию все). */
  exportText(level?: LogLevel): string {
    const min = level ? LOG_LEVEL_WEIGHT[level] : 0;
    return this.buffer
      .snapshot()
      .filter((entry) => LOG_LEVEL_WEIGHT[entry.level] >= min)
      .map((entry) => {
        const context = Object.keys(entry.context).length > 0 ? ` ${JSON.stringify(entry.context)}` : '';
        const error = entry.error ? ` | ${entry.error.name}: ${entry.error.message}` : '';
        return `${entry.ts} ${entry.level.toUpperCase()} ${entry.message}${context}${error}`;
      })
      .join('\n');
  }

  /** Дослать накопленную очередь (например, перед уходом со страницы). */
  async flushLogs(): Promise<void> {
    await this.transport?.flush();
  }

  private log(level: LogLevel, message: string, context?: LogContext, error?: unknown): void {
    if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[this.level]) return;

    const entry: LogEntry = {
      id: nextEntryId++,
      ts: this.now().toISOString(),
      level,
      message: redactString(message),
      context: redactContext({ ...this.baseContext, ...context }),
    };
    if (error !== undefined) entry.error = redactError(error);

    this.buffer.push(entry);
    this.consoleSink?.[level]?.(formatEntry(entry));
    if (this.transport && (level === 'warn' || level === 'error')) this.transport.enqueue(entry);
    for (const listener of this.listeners) listener(entry);
  }
}

declare global {
  interface Window {
    __logs?: (level?: LogLevel) => string;
    __logEntries?: () => LogEntry[];
    __logClear?: () => void;
  }
}

/** Ручки для агента в браузере: window.__logs() / __logEntries() / __logClear(). */
export function installLogApi(logger: Logger, target?: Window & typeof globalThis): () => void {
  const sink = target ?? (typeof window === 'undefined' ? null : window);
  if (!sink) return () => {};
  sink.__logs = (level?: LogLevel) => logger.exportText(level);
  sink.__logEntries = () => logger.getEntries();
  sink.__logClear = () => logger.clear();
  return () => {
    delete sink.__logs;
    delete sink.__logEntries;
    delete sink.__logClear;
  };
}

function createDefaultTransport(env: LogEnv = readLogEnv()): LogTransport | null {
  if (env.VITE_LOG_SEND === 'false' || env.MODE === 'test') return null;
  const apiUrl = env.VITE_API_URL || 'http://localhost:8080/api/v1';
  return new LogTransport({ endpoint: `${apiUrl}/client-logs` });
}

/** Общий экземпляр приложения: один буфер на все модули. */
export const logger = new Logger({ transport: createDefaultTransport() });