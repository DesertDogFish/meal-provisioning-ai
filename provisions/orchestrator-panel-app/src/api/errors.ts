/* Ошибки слоя данных: один код для UI (баннер, тост, «Повторить») и серверный код
   инструмента сохраняется отдельно - по нему чинит оркестратор, а не панель. */

import type { JsonObject } from './types';
import type { ErrorEnvelope } from './toolContract';

export type ToolErrorCode =
  | 'offline'
  | 'timeout'
  | 'not_found'
  | 'forbidden'
  | 'needs_owner_instruction'
  | 'needs_decision'
  | 'validation'
  | 'conflict'
  | 'rate_limited'
  | 'server'
  | 'malformed'
  | 'unknown';

export interface ToolErrorInit {
  code: ToolErrorCode;
  message: string;
  hint?: string;
  serverCode?: string;
  details?: JsonObject;
  cause?: unknown;
}

const RETRYABLE: ReadonlySet<ToolErrorCode> = new Set<ToolErrorCode>([
  'offline',
  'timeout',
  'rate_limited',
  'server',
]);

export class ToolError extends Error {
  readonly code: ToolErrorCode;
  readonly hint?: string;
  readonly serverCode?: string;
  readonly details?: JsonObject;
  readonly retryable: boolean;

  constructor(init: ToolErrorInit) {
    super(init.message, { cause: init.cause });
    this.name = 'ToolError';
    this.code = init.code;
    this.hint = init.hint;
    this.serverCode = init.serverCode;
    this.details = init.details;
    this.retryable = RETRYABLE.has(init.code);
  }
}

export function isToolError(value: unknown): value is ToolError {
  return value instanceof ToolError;
}

export function isOfflineError(value: unknown): boolean {
  return isToolError(value) && value.code === 'offline';
}

/** Любое брошенное значение приводится к ToolError: UI не должен ловить string/undefined. */
export function toToolError(value: unknown): ToolError {
  if (isToolError(value)) return value;
  if (value instanceof Error) {
    return new ToolError({ code: 'unknown', message: value.message, cause: value });
  }
  return new ToolError({ code: 'unknown', message: String(value) });
}

export function toolErrorMessage(value: unknown): string {
  const error = toToolError(value);
  return error.hint ? error.message + ' - ' + error.hint : error.message;
}

/** Коды сервера (SCREAMING_SNAKE из конверта) -> код панели. */
export function mapServerCode(code: string): ToolErrorCode {
  switch (code) {
    case 'CARD_NOT_FOUND':
    case 'NOT_FOUND':
    case 'RELEASE_NOT_FOUND':
    case 'COMMENT_NOT_FOUND':
      return 'not_found';
    case 'FORBIDDEN':
    case 'UNAUTHORIZED':
    case 'NEEDS_OWNER_PERMISSION':
      return 'forbidden';
    case 'NEEDS_OWNER_INSTRUCTION':
      return 'needs_owner_instruction';
    case 'NEEDS_DECISION':
      return 'needs_decision';
    case 'VALIDATION':
    case 'INVALID_ARGUMENT':
    case 'BAD_REQUEST':
    case 'SETTING_UNKNOWN':
    case 'MOVE_REJECTED':
    case 'NEEDS_CONFIRM':
      return 'validation';
    case 'CONFLICT':
    case 'CONCURRENT_MODIFICATION':
    case 'RELEASE_BLOCKED':
    case 'RELEASE_NOT_LOCKED':
    case 'RELEASE_CHECKS_RED':
    case 'RELEASE_SCOPE_BUSY':
      return 'conflict';
    case 'RATE_LIMITED':
      return 'rate_limited';
    case 'INTERNAL':
    case 'SERVER_ERROR':
      return 'server';
    default:
      return 'unknown';
  }
}

function withoutUndefined(envelope: ErrorEnvelope): JsonObject {
  const details: JsonObject = {};
  for (const [key, value] of Object.entries(envelope)) {
    if (value !== undefined) details[key] = value;
  }
  return details;
}

export function errorFromEnvelope(envelope: ErrorEnvelope): ToolError {
  return new ToolError({
    code: mapServerCode(envelope.code),
    message: envelope.message,
    hint: envelope.hint,
    serverCode: envelope.code,
    details: withoutUndefined(envelope),
  });
}

export function offlineError(message = 'Нет связи с плагином оркестратора', cause?: unknown): ToolError {
  return new ToolError({ code: 'offline', message, cause });
}

export function timeoutError(timeoutMs: number): ToolError {
  return new ToolError({ code: 'timeout', message: 'Инструмент не ответил за ' + timeoutMs + ' мс' });
}

export function malformedError(message: string): ToolError {
  return new ToolError({ code: 'malformed', message });
}