/**
 * Перехват fetch для структурного лога запросов.
 *
 * На каждый вызов: correlationId (логическое действие) и requestId (попытка,
 * различает ретраи), заголовок X-Correlation-Id, длительность, статус, URL и
 * код ProblemDetail из тела ошибки. Тело ответа не потребляется - читается
 * клон. В лог не попадают ни заголовок Authorization, ни тело запроса.
 */

import { installDebugLogPanel } from '../utils/debugLogPanel';
import { installLogApi, logger as appLogger } from '../utils/logger';
import { readLogEnv } from '../utils/logTypes';
import type { Logger } from '../utils/logger';

export interface HttpLoggingOptions {
  logger?: Logger;
  fetchImpl?: typeof fetch;
  createId?: () => string;
  now?: () => number;
  getScreen?: () => string | undefined;
}

/** UUID для заголовка; crypto.randomUUID есть не везде (http, старый WebView). */
export function createCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if ('url' in input) return input.url;
  return input.href;
}

function requestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof Request !== 'undefined' && input instanceof Request) return input.method.toUpperCase();
  return 'GET';
}

/**
 * Добавляет X-Correlation-Id, сохраняя форму исходных заголовков: обычный объект
 * остаётся объектом (вызывающий код и тесты читают init.headers.Authorization),
 * Headers/массив нормализуются через Headers.
 */
function withCorrelationId(headersInit: HeadersInit | undefined, correlationId: string): HeadersInit {
  if (
    headersInit &&
    typeof headersInit === 'object' &&
    !Array.isArray(headersInit) &&
    !(typeof Headers !== 'undefined' && headersInit instanceof Headers)
  ) {
    return { ...(headersInit as Record<string, string>), 'X-Correlation-Id': correlationId };
  }
  const headers = new Headers(headersInit);
  headers.set('X-Correlation-Id', correlationId);
  return headers;
}

function pathOf(url: string): string {
  try {
    return new URL(url, 'http://local').pathname;
  } catch {
    return url;
  }
}

/** Код ошибки из ProblemDetail (клон ответа, оригинал не трогаем). */
async function readProblemCode(response: Response): Promise<string | undefined> {
  if (response.ok) return undefined;
  try {
    const text = await response.clone().text();
    if (!text.trim()) return undefined;
    const body = JSON.parse(text) as {
      type?: unknown;
      code?: unknown;
      title?: unknown;
      detail?: unknown;
      extensions?: { code?: unknown };
    };
    if (typeof body.code === 'string') return body.code;
    if (typeof body.extensions?.code === 'string') return body.extensions.code;
    // Бэкенд кладёт код в начало detail: "CONCURRENT_MODIFICATION: данные изменились…".
    const fromDetail = typeof body.detail === 'string' ? /^([A-Z][A-Z0-9_]{2,}):/.exec(body.detail) : null;
    if (fromDetail) return fromDetail[1];
    if (typeof body.type === 'string' && body.type !== 'about:blank') return body.type;
    return typeof body.title === 'string' ? body.title : undefined;
  } catch {
    return undefined;
  }
}

export function createLoggedFetch(options: HttpLoggingOptions = {}): typeof fetch {
  const logger = options.logger ?? appLogger;
  const createId = options.createId ?? createCorrelationId;
  const now = options.now ?? (() => Date.now());
  const getScreen = options.getScreen ?? (() => (typeof location === 'undefined' ? undefined : location.pathname));

  const logged: typeof fetch = async (input, init) => {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (typeof fetchImpl !== 'function') throw new Error('fetch недоступен');

    const method = requestMethod(input, init);
    const url = requestUrl(input);
    const screen = getScreen();
    const baseHeaders =
      init?.headers ?? (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined);
    // Ретрай той же операции приходит с тем же X-Correlation-Id: сохраняем его,
    // а requestId остаётся новым на каждую попытку.
    const correlationId = new Headers(baseHeaders).get('X-Correlation-Id') || createId();
    const requestId = createId();
    const startedAt = now();
    const context = {
      screen,
      action: `${method} ${pathOf(url)}`,
      correlationId,
      requestId,
      url,
    };

    const headers = withCorrelationId(baseHeaders, correlationId);

    logger.debug(`→ ${method} ${url}`, context);

    try {
      const response = await fetchImpl(input, { ...init, headers });
      const durationMs = now() - startedAt;
      const level = response.status >= 500 ? 'error' : response.status >= 400 ? 'warn' : 'debug';
      logger[level](`← ${method} ${url} ${response.status}`, {
        ...context,
        status: response.status,
        durationMs,
        code: await readProblemCode(response),
      });
      return response;
    } catch (error) {
      logger.error(`✕ ${method} ${url}`, { ...context, durationMs: now() - startedAt }, error);
      throw error;
    }
  };

  return logged;
}

installLogApi(appLogger);
if (readLogEnv().DEV) {
  installDebugLogPanel({ logger: appLogger });
}