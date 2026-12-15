/** Общие типы структурного лога: уровни, контекст, запись. */

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

/** Вес уровня: фильтр пропускает запись, если её вес не ниже порога. */
export const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && (LOG_LEVELS as readonly string[]).includes(value);
}

/** Контекст записи: экран, действие, карточка, корреляция, длительность и т. п. */
export type LogContext = Record<string, unknown>;

export interface LogEntryError {
  name: string;
  message: string;
  stack?: string;
}

export interface LogEntry {
  id: number;
  ts: string;
  level: LogLevel;
  message: string;
  context: LogContext;
  error?: LogEntryError;
}
/** Переменные окружения, которые читает логгер (подмножество import.meta.env). */
export interface LogEnv {
  PROD?: boolean;
  DEV?: boolean;
  MODE?: string;
  VITE_LOG_LEVEL?: string;
  VITE_LOG_SEND?: string;
  VITE_API_URL?: string;
}

/**
 * Окружение Vite. Каст, а не import.meta.env напрямую: в точечном typecheck
 * (scripts/typecheck-scope.mjs) src/vite-env.d.ts не входит в программу и
 * import.meta.env не типизирован; в полной сборке типы vite/client совместимы.
 */
export function readLogEnv(): LogEnv {
  const meta = import.meta as ImportMeta & { env?: LogEnv };
  return meta.env ?? {};
}
