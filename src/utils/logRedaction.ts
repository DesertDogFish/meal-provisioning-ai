/**
 * Redaction логов: токены, пароли, cookie, секреты в URL и PII не должны
 * попадать ни в консоль, ни в буфер, ни в отправку на бэкенд.
 *
 * Правило по ключу важнее значения: поле password/token/authorization
 * вырезается целиком, даже если выглядит безобидно. Строки дополнительно
 * чистятся от Bearer/JWT, секретов в query-параметрах, e-mail и телефонов.
 */

import type { LogContext, LogEntryError } from './logTypes';

export const REDACTED = '[REDACTED]';

const MAX_STRING_LENGTH = 2000;
const MAX_DEPTH = 6;

const SENSITIVE_KEY =
  /(pass(word|wd)?|pwd|token|secret|authorization|cookie|session|api[-_]?key|private[-_]?key|credential|otp)/i;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g;
const URL_SECRET = /([?&](?:token|access_token|refresh_token|password|secret|api_key|key)=)[^&\s#]+/gi;
const TEXT_SECRET = /\b(password|passwd|token|access_token|refresh_token|secret|api_key)=[^&\s,;]+/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?<!\w)\+\d[\d\s()-]{8,}\d(?!\w)/g;

/** Чистит одну строку и ограничивает её длину. */
export function redactString(value: string): string {
  const truncated = value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value;
  return truncated
    .replace(BEARER, `Bearer ${REDACTED}`)
    .replace(JWT, REDACTED)
    .replace(URL_SECRET, `$1${REDACTED}`)
    .replace(TEXT_SECRET, `$1=${REDACTED}`)
    .replace(EMAIL, REDACTED)
    .replace(PHONE, REDACTED);
}

/** Рекурсивно чистит произвольное значение (объект, массив, примитив). */
export function redactValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (depth > MAX_DEPTH) return '[Truncated]';
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return redactError(value);
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    const items = value.map((item) => redactValue(item, depth + 1, seen));
    seen.delete(value);
    return items;
  }

  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = SENSITIVE_KEY.test(key) ? REDACTED : redactValue(item, depth + 1, seen);
  }
  seen.delete(value);
  return result;
}

export function redactContext(context: LogContext): LogContext {
  const redacted = redactValue(context);
  return redacted !== null && typeof redacted === 'object' && !Array.isArray(redacted)
    ? (redacted as LogContext)
    : {};
}

export function redactError(error: unknown): LogEntryError {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: redactString(error.message),
      ...(error.stack ? { stack: redactString(error.stack) } : {}),
    };
  }
  return { name: 'UnknownError', message: redactString(String(error)) };
}