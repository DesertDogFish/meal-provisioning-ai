/* Реальный транспорт панели: только хост-роуты плагина /api/orchestrator/*.
   Имена и пути роутов - как в dsh-orchestrator/lib/services/panel-routes.mjs (PANEL_ROUTES).
   Моков здесь нет: инструмент без хост-роута получает честное «не подключено». */

import { errorFromEnvelope, malformedError, offlineError, timeoutError, ToolError } from './errors';
import { getAtPath } from './jsonPath';
import { httpCodeToErrorCode, isJsonObject, parseEnvelope } from './transport';
import type { ToolTransport } from './transport';
import type { ToolArgs, ToolEnvelope, ToolName } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/** Префикс клиентских роутов плагина: тот же, что PANEL_BASE у хоста. */
export const PANEL_BASE = '/api/orchestrator';

/** Роуты хоста: имя обработчика -> метод и путь (порядок и имена - PANEL_ROUTES). */
export const PANEL_ROUTES = {
  health: { method: 'GET', path: '/health' },
  board: { method: 'GET', path: '/board' },
  card: { method: 'GET', path: '/card' },
  move: { method: 'POST', path: '/card/move' },
  comment: { method: 'POST', path: '/card/comment' },
  change: { method: 'POST', path: '/card/change' },
  ack: { method: 'POST', path: '/card/ack' },
  attach: { method: 'POST', path: '/card/attach' },
  detach: { method: 'POST', path: '/card/detach' },
  attachment: { method: 'GET', path: '/card/attachment' },
  flowEvent: { method: 'POST', path: '/flow/event' },
  metrics: { method: 'GET', path: '/metrics' },
  journal: { method: 'GET', path: '/journal' },
  settings: { method: 'GET', path: '/settings' },
  settingsChange: { method: 'POST', path: '/settings/change' },
  soul: { method: 'GET', path: '/soul' },
  soulInsert: { method: 'POST', path: '/soul/insert' },
  soulSet: { method: 'POST', path: '/soul/set' },
  soulRestore: { method: 'POST', path: '/soul/restore' },
} as const satisfies Record<string, { method: 'GET' | 'POST'; path: string }>;

export type PanelRouteName = keyof typeof PANEL_ROUTES;

/** Query роута: пустые значения не пишутся (хост сам считает их «не задано»). */
export type PanelQuery = Record<string, string | number | undefined>;

export interface PanelHttpOptions {
  /** Префикс роутов; по умолчанию PANEL_BASE (относительный адрес страницы). */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Заголовки сессии/токена - читаются перед каждым запросом. */
  headers?: () => Record<string, string>;
  /** Рабочий каталог проекта: уходит query-параметром workspaceId, как у прежнего клиента. */
  workspaceId?: () => string | undefined;
  /** Проверка связи (по умолчанию navigator.onLine, вне браузера - online). */
  isOnline?: () => boolean;
}

export interface PanelHttp {
  request(route: PanelRouteName, options?: { query?: PanelQuery; body?: Record<string, unknown> }): Promise<JsonValue>;
}

const DEFAULT_TIMEOUT_MS = 15000;

function defaultIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Адрес роута: база, путь, непустые query и workspaceId. */
function routeUrl(route: { path: string }, baseUrl: string, query: PanelQuery = {}, workspaceId?: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '') continue;
    params.set(key, String(value));
  }
  if (workspaceId) params.set('workspaceId', workspaceId);
  const search = params.toString();
  return baseUrl + route.path + (search ? '?' + search : '');
}

/** Конверт отказа из тела ответа, если он там есть: {ok:false, code, message}. */
function payloadError(payload: JsonValue): ToolError | null {
  if (!isJsonObject(payload) || payload.ok !== false) return null;
  const envelope = parseEnvelope(payload);
  return envelope.ok ? null : errorFromEnvelope(envelope);
}

/** Тело ответа как объект: не-объект - это сломанный контракт роута, а не пустота. */
function asObject(value: JsonValue, route: string): JsonObject {
  if (!isJsonObject(value)) throw malformedError('Роут ' + route + ': ответ не объект');
  return value;
}

function listOf(value: JsonValue | undefined): JsonValue[] {
  return Array.isArray(value) ? value : [];
}

/**
 * HTTP-клиент роутов панели: тот же контракт, что у прежнего client.js панели
 * (same-origin fetch, конверт {ok,...}, таймаут и offline как отдельные ошибки).
 */
export function createPanelHttp(options: PanelHttpOptions = {}): PanelHttp {
  const baseUrl = (options.baseUrl ?? PANEL_BASE).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const isOnline = options.isOnline ?? defaultIsOnline;

  /** Запрос к роуту: сеть и таймаут; отказ сети - offline, обрыв по таймауту - timeout. */
  async function send(
    routeName: PanelRouteName,
    { query, body }: { query?: PanelQuery; body?: Record<string, unknown> } = {},
  ): Promise<Response> {
    const route = PANEL_ROUTES[routeName];
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (!fetchImpl) throw offlineError('fetch недоступен в этом окружении');
    if (!isOnline()) throw offlineError();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(routeUrl(route, baseUrl, query, options.workspaceId?.()), {
        method: route.method,
        headers: {
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(options.headers?.() ?? {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
        credentials: 'same-origin',
      });
    } catch (error) {
      if (controller.signal.aborted) throw timeoutError(timeoutMs);
      throw offlineError(undefined, error);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Тело ответа: конверт отказа - ToolError, не-JSON на ошибке - код по HTTP-статусу. */
  async function read(routeName: PanelRouteName, response: Response): Promise<JsonValue> {
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw offlineError('Плагин оркестратора недоступен (HTTP ' + response.status + ')');
    }

    let payload: JsonValue = null;
    const text = await response.text();
    if (text !== '') {
      try {
        payload = JSON.parse(text) as JsonValue;
      } catch {
        if (!response.ok) {
          throw new ToolError({
            code: httpCodeToErrorCode(response.status),
            message: 'Роут ' + routeName + ': HTTP ' + response.status,
          });
        }
        throw malformedError('Роут ' + routeName + ': ответ не JSON (HTTP ' + response.status + ')');
      }
    }

    if (!response.ok) {
      throw payloadError(payload) ?? new ToolError({
        code: httpCodeToErrorCode(response.status),
        message: 'Роут ' + routeName + ': HTTP ' + response.status,
      });
    }
    const error = payloadError(payload);
    if (error) throw error;
    return payload;
  }

  async function request(
    routeName: PanelRouteName,
    requestOptions: { query?: PanelQuery; body?: Record<string, unknown> } = {},
  ): Promise<JsonValue> {
    return read(routeName, await send(routeName, requestOptions));
  }

  return { request };
}

/** Ошибка инструмента без хост-роута: честный текст вместо моковых данных. */
export function notConnected(name: ToolName): ToolError {
  return new ToolError({
    code: 'unknown',
    message: 'Инструмент «' + name + '» не подключён: у плагина оркестратора нет хост-роута',
    hint: 'Данные панели идут через роуты ' + PANEL_BASE + '/*',
    serverCode: 'NOT_CONNECTED',
  });
}

/**
 * Тот же ToolTransport, что у fakeTransport, но поверх роутов хоста.
 * Инструменты без точного роута (или с ответом, который не совпадает с контрактом)
 * не подменяются моком - они получают notConnected.
 */
export function createPanelTransport(options: PanelHttpOptions = {}): ToolTransport {
  const http = createPanelHttp(options);

  const call = async <K extends ToolName>(name: K, args: ToolArgs<K>): Promise<ToolEnvelope> => {
    switch (name) {
      case 'card_show': {
        const input = args as ToolArgs<'card_show'>;
        const payload = asObject(await http.request('card', { query: { id: input.id } }), 'card');
        return {
          ok: true,
          card: payload,
          comments: listOf(payload.comments),
          children: listOf(payload.children),
          events: listOf(payload.events),
        };
      }
      case 'card_change': {
        const input = args as ToolArgs<'card_change'>;
        return asObject(await http.request('change', { body: { id: input.id, patch: input.patch } }), 'change') as ToolEnvelope;
      }
      case 'card_comment': {
        const input = args as ToolArgs<'card_comment'>;
        const payload = asObject(await http.request('comment', {
          body: { id: input.id, content: input.text, requiresAck: input.requiresAck },
        }), 'comment');
        const comment = asObject(payload.comment, 'comment.comment');
        return { ok: true, commentId: String(comment.id) };
      }
      case 'flow_event': {
        const input = args as ToolArgs<'flow_event'>;
        const payload = asObject(await http.request('flowEvent', {
          body: { card: input.card, event: input.event, decision: input.decision },
        }), 'flowEvent');
        return { ok: true, from: String(payload.from), to: String(payload.to), event: Number(payload.eventId) };
      }
      case 'metric_show': {
        const input = args as ToolArgs<'metric_show'>;
        const metrics = await http.request('metrics', { query: { from: input.from, to: input.to, metrics: input.metrics?.join(',') } });
        return { ok: true, metrics };
      }
      case 'log_tail': {
        const input = args as ToolArgs<'log_tail'>;
        return asObject(await http.request('journal', {
          query: { kind: input.kind, card: input.card, since: input.since, limit: input.limit },
        }), 'journal') as ToolEnvelope;
      }
      case 'setting_show': {
        const input = args as ToolArgs<'setting_show'>;
        const payload = asObject(await http.request('settings'), 'settings');
        const settings = asObject(payload.settings, 'settings.settings');
        const key = input.key ?? null;
        const value = key === null ? null : getAtPath(settings, key);
        if (key !== null && value === undefined) {
          throw new ToolError({ code: 'not_found', message: 'Настройка «' + key + '» не найдена' });
        }
        return { ok: true, settings: settings as JsonValue, key, value: value ?? null };
      }
      case 'setting_change': {
        const input = args as ToolArgs<'setting_change'>;
        const payload = asObject(await http.request('settingsChange', {
          body: { key: input.key, value: input.value, ownerInstruction: input.ownerInstruction },
        }), 'settingsChange');
        return payload as ToolEnvelope;
      }
      default:
        throw notConnected(name);
    }
  };

  return { call };
}
