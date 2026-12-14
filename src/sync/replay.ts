/**
 * Реплей состава приёма (`offline-replay-impl`, шаг 4; канон — раздел «Реплей» в
 * `tasks/offline-sync-autosolve.md`).
 *
 * Почему не «просто PUT из очереди». PUT composition — ПОЛНЫЙ желаемый набор:
 * сервер удаляет всё, чего нет в `items`. Отправить накопленное тело как есть
 * значит откатить ВСЁ, что другое устройство успело изменить, пока мы были
 * офлайн. Поэтому перед отправкой:
 *   1) берём базу слияния (как сервер выглядел до первой недосланной правки);
 *   2) читаем свежий состав с сервера;
 *   3) строим `local` из тела PUT поверх базы и сливаем по ключам (`mergePolicy`);
 *   4) отправляем слитый набор с НОВЫМ `Idempotency-Key` — тело зависит от
 *      текущего сервера, кэш ответа по старому ключу переиспользовать нельзя.
 *
 * Конфликт версии (409 CONCURRENT_MODIFICATION / 412 VERSION_CONFLICT) не
 * превращается в диалог: перечитываем, сливаем заново и повторяем — до
 * `REPLAY_ATTEMPTS`. Всё, что решили, пишется в журнал словами.
 */
import { isConcurrentModification } from '../utils/conflictSignal';
import { api } from '../api/client';
import type { CompositionPutRequest, CompositionResponse } from '../api/client';
import type { SyncQueueItem } from '../db/schema';
import { errorStatus, toApiError } from '../utils/apiError';

import { desiredRows, desiredSubstitutions } from './compositionDesired';
import { mergeComposition } from './mergePolicy';
import { REPLAY_ATTEMPTS, REPLAY_BACKOFF_MS, sleep } from './replayBackoff';
import { classifyFailure, failureText, type StuckFailure } from './retryPolicy';
import { resolveSyncRoute } from './syncRoutes';
import { compositionScope, getBase } from './syncBase';
import {
  appendJournal,
  attributionOf,
  dropDetail,
  mergeDetail,
  stuckDetail,
} from './syncJournal';

/** Итог одной попытки реплея глазами очереди синка. */
export type CompositionReplayResult =
  | { status: 'sent' }
  | { status: 'merged' }
  | { status: 'dropped'; message: string }
  | StuckFailure;

/**
 * Конфликт версии — тот, который лечится перечитыванием и повтором.
 *
 * Сейчас бэкенд отвечает 409 `CONCURRENT_MODIFICATION`; контракт версий (этап 3)
 * добавит 412 `VERSION_CONFLICT`. Оба означают одно: «состояние изменилось, тело
 * устарело», а не «правка недопустима».
 */
export function isVersionConflict(err: unknown): boolean {
  const status = errorStatus(err);
  if (status === 412) return true;
  if (isConcurrentModification(err)) return true;
  const parsed = toApiError(err);
  const text = `${parsed.detail ?? ''} ${parsed.title ?? ''} ${parsed.message ?? ''}`;
  return /VERSION_CONFLICT|CONCURRENT_MODIFICATION/i.test(text);
}

function compositionPath(entityId: string): string | null {
  const route = resolveSyncRoute({ entityType: 'composition', entityId, action: 'update' });
  return route?.path ?? null;
}

/** Тело из очереди в известной форме: очередь хранит Record<string, unknown>. */
function payloadOf(item: SyncQueueItem): CompositionPutRequest {
  const raw = item.payload as unknown as Partial<CompositionPutRequest>;
  return {
    items: Array.isArray(raw.items) ? raw.items : [],
    substitutions: Array.isArray(raw.substitutions) ? raw.substitutions : [],
  };
}

function statusMessage(status: number | null): string {
  return status == null ? 'сеть недоступна' : `HTTP ${status}`;
}

/**
 * Подготовить и отправить слитое тело состава. Возвращает итог для очереди;
 * журнал пишется здесь (единственный владелец решения).
 */
export async function replayComposition(item: SyncQueueItem): Promise<CompositionReplayResult> {
  const path = compositionPath(item.entityId);
  const [tripId = '', ...rest] = item.entityId.split('/');
  const mealId = rest.join('/');
  if (path == null || tripId === '' || mealId === '') {
    const message = 'Состав приёма без адреса — правка снята';
    await appendJournal('dropped', {
      entityType: item.entityType,
      entityId: item.entityId,
      detail: 'адрес состава не разобран (нет tripId/mealId) — правка снята',
    });
    return { status: 'dropped', message };
  }

  const scope = compositionScope(tripId, mealId);
  const payload = payloadOf(item);

  for (let attempt = 0; attempt < REPLAY_ATTEMPTS; attempt++) {
    // 1. База слияния: как сервер выглядел до первой недосланной правки.
    const base = await getBase(scope);

    // 2. Свежий серверный состав. 404 — приём/поход удалён: повтор бессмыслен.
    let server: CompositionResponse;
    try {
      server = await api.get<CompositionResponse>(path);
    } catch (err) {
      const status = errorStatus(err);
      if (status === 404) {
        const detail = dropDetail({ status });
        await appendJournal('dropped', { entityType: item.entityType, entityId: item.entityId, detail });
        return { status: 'dropped', message: 'Приём удалён на сервере — правка снята с очереди' };
      }
      const decision = classifyFailure({ status, detail: failureText(err) });
      // Временная ошибка (сеть/5xx): повторяем с паузой, пока есть попытки.
      // Постоянная (400/403/422/401) сразу объясняется в журнале.
      if (decision.kind === 'retry' && attempt < REPLAY_ATTEMPTS - 1) {
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
        continue;
      }
      const detail = stuckDetail({ status, needsAuth: decision.needsAuth });
      await appendJournal('stuck', { entityType: item.entityType, entityId: item.entityId, detail });
      return {
        status: 'stuck',
        message: `Не удалось прочитать состав с сервера (${statusMessage(status)}) — правка осталась в очереди`,
        needsAuth: decision.needsAuth,
        httpStatus: status,
        quarantine: decision.quarantine,
      };
    }

    // 3. `local` из тела PUT поверх базы + слияние по ключам.
    let body: CompositionPutRequest = payload;
    let merged = false;
    let detail = 'отправлено как есть: базы слияния нет — чужие правки могли быть перезаписаны';
    if (base != null) {
      const baseData = base.data as CompositionResponse;
      const localItems = desiredRows(baseData.items ?? [], payload);
      const localSubs = desiredSubstitutions(baseData.substitutions ?? [], payload);
      const result = mergeComposition(
        { items: baseData.items ?? [], substitutions: baseData.substitutions ?? [] },
        { items: localItems, substitutions: localSubs },
        { items: server.items ?? [], substitutions: server.substitutions ?? [] },
      );
      body = result.body;
      merged = result.decisions.tookLocal > 0 || result.decisions.removedLocal > 0;
      detail = merged
        ? mergeDetail(result.decisions, attributionOf(item))
        : 'отправлено: моих правок в этом составе нет';
    }

    // 4. PUT с НОВЫМ ключом идемпотентности: тело зависит от текущего сервера.
    try {
      await api.put(path, body, { headers: { 'Idempotency-Key': crypto.randomUUID() } });
      await appendJournal(merged ? 'merged' : 'sent', {
        entityType: item.entityType,
        entityId: item.entityId,
        detail,
      });
      return merged ? { status: 'merged' } : { status: 'sent' };
    } catch (err) {
      const status = errorStatus(err);
      // Конфликт версии: перечитываем и сливаем заново — но не бесконечно.
      if (isVersionConflict(err) && attempt < REPLAY_ATTEMPTS - 1) {
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
        continue;
      }
      if (isVersionConflict(err)) {
        const conflictDetail = stuckDetail({ status: 409, exhausted: true });
        await appendJournal('stuck', { entityType: item.entityType, entityId: item.entityId, detail: conflictDetail });
        return {
          status: 'stuck',
          message: 'Данные на сервере меняются слишком часто — правка попробует ещё раз позже',
          needsAuth: false,
          httpStatus: 409,
          quarantine: true,
        };
      }
      if (status === 404) {
        const dropMessage = dropDetail({ status });
        await appendJournal('dropped', { entityType: item.entityType, entityId: item.entityId, detail: dropMessage });
        return { status: 'dropped', message: 'Приём удалён на сервере — правка снята с очереди' };
      }
      if (status === 409) {
        // 409 без конфликта версии — «правка не применима» (например,
        // EXCLUDED_FROM_SHOPPING): повторять нечего.
        const raw = toApiError(err).detail ?? '';
        const dropMessage = dropDetail({ status, detail: raw });
        await appendJournal('dropped', { entityType: item.entityType, entityId: item.entityId, detail: dropMessage });
        return { status: 'dropped', message: dropMessage };
      }
      const decision = classifyFailure({ status, detail: failureText(err) });
      if (decision.kind === 'retry' && attempt < REPLAY_ATTEMPTS - 1) {
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
        continue;
      }
      const stuck = stuckDetail({ status, needsAuth: decision.needsAuth });
      await appendJournal('stuck', { entityType: item.entityType, entityId: item.entityId, detail: stuck });
      return {
        status: 'stuck',
        message: `Не удалось отправить состав (${statusMessage(status)}) — правка осталась в очереди`,
        needsAuth: decision.needsAuth,
        httpStatus: status,
        quarantine: decision.quarantine,
      };
    }
  }

  // Сюда не попадаем: последняя попытка всегда возвращает итог выше.
  return { status: 'stuck', message: 'Правка состава не отправлена', needsAuth: false, httpStatus: null, quarantine: false };
}
