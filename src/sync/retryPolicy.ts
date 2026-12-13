/**
 * Политика повторов синка (`offline-replay-impl`, шаг 9; аудит
 * `offline-flow-audit.md`, находка 3).
 *
 * Зачем отдельный модуль: одно и то же решение принимают `SyncManager`
 * (обычная отправка) и три реплея (состав, «взято», приём). Если каждый решает
 * сам, «застряло» снова смешивается с «сеть моргнула»: элемент с 400 вечно
 * повторяется, а элемент с сетевой ошибкой выглядит безнадёжным.
 *
 * Классы (что делать дальше):
 *  - `auth`       — 401 (и 403, который говорит про вход/токен): ждём вход;
 *  - `quarantine` — 400/403/422: повтор не поможет, пока правку не поправят;
 *  - `version`    — 409, который лечится перечитыванием (конфликт версии);
 *  - `conflict`   — 409 «правка не применима» (например, EXCLUDED_FROM_SHOPPING);
 *  - `gone`       — 404: объекта нет (политику снятия решает вызывающий);
 *  - `retry`      — сеть/5xx/остальное: обычный повтор с паузой.
 */
import { toApiError } from '../utils/apiError';

export type FailureKind = 'auth' | 'quarantine' | 'retry' | 'version' | 'conflict' | 'gone';

export interface FailureInput {
  status: number | null;
  detail?: string;
  /** 409 именно из-за версии (CONCURRENT_MODIFICATION / VERSION_CONFLICT). */
  versionConflict?: boolean;
}

export interface FailureDecision {
  kind: FailureKind;
  /** Ждём повторного входа: элемент не теряется, помечается `needsAuth`. */
  needsAuth: boolean;
  /** Карантин: сам не отправляется, только по кнопке «Повторить». */
  quarantine: boolean;
}

/**
 * Статусы, по которым повтор бессмыслен: сервер уже сказал «так не пойдёт».
 * 403 здесь, когда это «нет прав», а не «истекла сессия» (см. `looksLikeAuth`).
 */
export const QUARANTINE_STATUSES: readonly number[] = [400, 403, 422];

/** Признаки того, что 403 на самом деле про вход, а не про роль. */
const AUTH_HINT = /\b(unauthori[sz]ed|unauthenticated|jwt|token|expired|authentication|session)\b|войти|вход|истек/i;

/**
 * 401 всегда про вход. 403 двойственный: Spring отдаёт его и «нет прав», и
 * «токен не принят», поэтому различаем по тексту ошибки, а не по догадке.
 */
export function looksLikeAuth(status: number | null, detail = ''): boolean {
  if (status === 401) return true;
  return status === 403 && AUTH_HINT.test(detail);
}

/** Текст ошибки одной строкой: detail → message → title (как в `apiError`). */
export function failureText(err: unknown): string {
  const parsed = toApiError(err);
  return parsed.detail ?? parsed.message ?? parsed.title ?? '';
}

export function classifyFailure({ status, detail = '', versionConflict = false }: FailureInput): FailureDecision {
  if (looksLikeAuth(status, detail)) return { kind: 'auth', needsAuth: true, quarantine: false };
  if (status === 409) {
    return versionConflict
      ? { kind: 'version', needsAuth: false, quarantine: false }
      : { kind: 'conflict', needsAuth: false, quarantine: false };
  }
  if (status === 404) return { kind: 'gone', needsAuth: false, quarantine: false };
  if (status != null && QUARANTINE_STATUSES.includes(status)) {
    return { kind: 'quarantine', needsAuth: false, quarantine: true };
  }
  return { kind: 'retry', needsAuth: false, quarantine: false };
}

/**
 * Итог «застряло» у реплея: очередь и экран получают одну форму, а не каждый
 * свой набор полей. `httpStatus = null` — запрос не дошёл (сеть).
 */
export interface StuckFailure {
  status: 'stuck';
  message: string;
  needsAuth: boolean;
  httpStatus: number | null;
  /** Карантин: повтор только по кнопке «Повторить». */
  quarantine: boolean;
}

/** Элемент очереди в карантине: сам не отправляется. */
export function isQuarantined(item: { stuckAt?: number }): boolean {
  return item.stuckAt != null;
}

import { errorStatus } from '../utils/apiError';

import { REPLAY_ATTEMPTS, REPLAY_BACKOFF_MS, sleep } from './replayBackoff';

/** k1687 (R8): повтор запроса с бэкоффом - вынесено из SyncManager. */
export async function withSyncRetry<T>(call: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await call();
      } catch (err) {
        const { kind } = classifyFailure({ status: errorStatus(err), detail: failureText(err) });
        if (kind !== 'retry' || attempt >= REPLAY_ATTEMPTS - 1) throw err;
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
      }
    }
}
