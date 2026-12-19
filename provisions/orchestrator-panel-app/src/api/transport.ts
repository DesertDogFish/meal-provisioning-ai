/* Транспорт слоя данных: тонкая граница «инструмент -> HTTP-роут плагина».
   Конкретный роут фиксирует спайк S0 (epic §L.3); по умолчанию POST {baseUrl}/tools/{name}.
   Транспорт отвечает за сеть, таймаут и JSON; смысл конверта разбирает tools.ts. */

import { errorFromEnvelope, malformedError, offlineError, timeoutError, ToolError, type ToolErrorCode } from './errors';
import type { ErrorEnvelope, SuccessEnvelope, ToolArgs, ToolEnvelope, ToolName } from './toolContract';
import type { JsonObject, JsonValue } from './types';

export interface ToolTransport {
  call<K extends ToolName>(name: K, args: ToolArgs<K>): Promise<ToolEnvelope>;
}

export interface HttpTransportOptions {
  /** Префикс клиентских роутов плагина. */
  baseUrl?: string;
  /** Свой путь до инструмента (если роут отличается от соглашения). */
  endpoint?: (name: ToolName) => string;
  /** Подмена fetch в тестах. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Заголовки сессии/токена - читаются перед каждым вызовом. */
  headers?: () => Record<string, string>;
  /** Проверка связи (по умолчанию navigator.onLine, вне браузера - online). */
  isOnline?: () => boolean;
}

const DEFAULT_BASE_URL = '/api/orchestrator';
const DEFAULT_TIMEOUT_MS = 15000;

export function isJsonObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function httpCodeToErrorCode(status: number): ToolErrorCode {
  if (status === 401 || status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 429) return 'rate_limited';
  if (status === 400 || status === 422) return 'validation';
  if (status >= 500) return 'server';
  return 'unknown';
}

/** Конверт {ok,...} из тела ответа; всё остальное - malformed, а не молчаливый undefined. */
export function parseEnvelope(value: JsonValue): ToolEnvelope {
  if (!isJsonObject(value)) throw malformedError('Ответ инструмента - не объект');
  const ok = value.ok;
  if (ok === true) return value as SuccessEnvelope;
  if (ok === false) {
    const code = typeof value.code === 'string' ? value.code : 'UNKNOWN';
    const message = typeof value.message === 'string' ? value.message : 'Инструмент вернул ошибку';
    const hint = typeof value.hint === 'string' ? value.hint : undefined;
    const envelope = { ...value, ok: false, code, message } as ErrorEnvelope;
    if (hint) envelope.hint = hint;
    return envelope;
  }
  throw malformedError('В ответе инструмента нет поля ok');
}

function defaultIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

async function readJson(response: Response): Promise<JsonValue> {
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw malformedError('Ответ инструмента - не JSON (HTTP ' + response.status + ')');
  }
  return parsed as JsonValue;
}

function problemMessage(body: JsonValue): string | null {
  if (!isJsonObject(body)) return null;
  for (const key of ['message', 'detail', 'title']) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

export function createHttpTransport(options: HttpTransportOptions = {}): ToolTransport {
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const endpoint = options.endpoint ?? ((name: ToolName) => baseUrl + '/tools/' + name);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const isOnline = options.isOnline ?? defaultIsOnline;

  const call = async <K extends ToolName>(name: K, args: ToolArgs<K>): Promise<ToolEnvelope> => {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (!fetchImpl) throw offlineError('fetch недоступен в этом окружении');
    if (!isOnline()) throw offlineError();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(endpoint(name), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(options.headers?.() ?? {}),
        },
        body: JSON.stringify(args),
        signal: controller.signal,
        credentials: 'same-origin',
      });
    } catch (error) {
      if (controller.signal.aborted) throw timeoutError(timeoutMs);
      throw offlineError(undefined, error);
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw offlineError('Плагин оркестратора недоступен (HTTP ' + response.status + ')');
    }

    const body = await readJson(response);

    if (!response.ok) {
      const envelope = isJsonObject(body) && body.ok === false ? parseEnvelope(body) : null;
      if (envelope && envelope.ok === false) throw errorFromEnvelope(envelope);
      throw new ToolError({
        code: httpCodeToErrorCode(response.status),
        message: problemMessage(body) ?? 'HTTP ' + response.status,
      });
    }

    return parseEnvelope(body);
  };

  return { call };
}
