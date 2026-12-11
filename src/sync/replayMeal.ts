/**
 * Реплей правки приёма (`offline-replay-impl`, шаг 7; канон — раздел «Реплей» в
 * `tasks/offline-sync-autosolve.md`).
 *
 * Почему не «просто PUT патча из очереди». PUT
 * `/trips/{t}/days/{d}/meals/{m}` принимает ПОЛНЫЙ `TripMealRequest`
 * (тип приёма и блюдо обязательны): патч без `recipeId` сервер отвергнет, а
 * тело, собранное из одного патча, затёрло бы поля, которые правили другие
 * устройства. Поэтому перед отправкой читаем поход и собираем тело из
 * СЕРВЕРНЫХ полей + патча.
 *
 * Патч — уже дифф, поэтому отдельная база слияния здесь не нужна (в отличие от
 * состава): `mergeMealPatch` с базой = сервером берёт у себя только реально
 * изменённые поля.
 */
import { api } from '../api/client';
import type { SyncQueueItem } from '../db/schema';
import type { Trip, TripMeal } from '../types';
import { errorStatus, toApiError } from '../utils/apiError';

import { mergeMealPatch } from './mergePolicy';
import type { MealFields } from './mergePolicy';
import { REPLAY_ATTEMPTS, REPLAY_BACKOFF_MS, sleep } from './replayBackoff';
import { isVersionConflict } from './replay';
import { classifyFailure, failureText, type StuckFailure } from './retryPolicy';
import {
  appendJournal,
  attributionOf,
  deviceLabel,
  dropDetail,
  stuckDetail,
} from './syncJournal';
import { resolveSyncRoute } from './syncRoutes';

/** Итог попытки правки приёма глазами очереди синка. */
export type MealReplayResult =
  | { status: 'sent' }
  | { status: 'merged' }
  | { status: 'dropped'; message: string }
  | StuckFailure;

/** Тело PUT приёма — ровно то, что ждёт `TripMealRequest`. */
export interface TripMealBody {
  mealType: string;
  recipeId: string;
  peopleOverride: number | null;
  sortOrder: number;
}

/** Патч из очереди: только поля, которые реально правит экран. */
export function mealPatchOf(item: SyncQueueItem): MealFields {
  const raw = (item.payload ?? {}) as Record<string, unknown>;
  const patch: MealFields = {};
  if (typeof raw.mealType === 'string') patch.mealType = raw.mealType;
  if (typeof raw.recipeId === 'string') patch.recipeId = raw.recipeId;
  if (typeof raw.recipeId === 'number') patch.recipeId = String(raw.recipeId);
  if (raw.recipeId === null) patch.recipeId = null;
  if (typeof raw.sortOrder === 'number') patch.sortOrder = raw.sortOrder;
  return patch;
}

/**
 * Тело PUT: серверные поля, поверх них только реально изменённые поля патча.
 * `peopleOverride` приходит с сервера как есть — правка типа не должна его терять.
 * null — у серверного приёма нет обязательных полей (отправлять нечего).
 */
export function prepareMealBody(server: TripMeal, patch: MealFields): TripMealBody | null {
  const serverFields: MealFields = {
    mealType: server.mealType,
    recipeId: server.recipeId,
    sortOrder: server.sortOrder,
  };
  const merged = mergeMealPatch(serverFields, patch, serverFields);
  if (merged.mealType == null || merged.recipeId == null) return null;
  return {
    mealType: merged.mealType,
    recipeId: String(merged.recipeId),
    peopleOverride: server.peopleOverride ?? null,
    sortOrder: merged.sortOrder ?? 0,
  };
}

/** Поля, которые патч реально поменял относительно сервера (для журнала). */
function changedFields(server: TripMeal, patch: MealFields): string[] {
  const keys: Array<keyof MealFields> = ['mealType', 'recipeId', 'sortOrder'];
  return keys.filter((key) => patch[key] != null && String(patch[key]) !== String(server[key]));
}

function findMeal(trip: Trip, dayId: string, mealId: string): TripMeal | null {
  const day = trip.days?.find((d) => String(d.id) === dayId);
  return day?.meals?.find((m) => String(m.id) === mealId) ?? null;
}

function statusMessage(status: number | null): string {
  return status == null ? 'сеть недоступна' : `HTTP ${status}`;
}

/**
 * Подготовить и отправить правку приёма. Возвращает итог для очереди; журнал
 * пишется здесь (единственный владелец решения).
 */
export async function replayMealUpdate(item: SyncQueueItem): Promise<MealReplayResult> {
  const [tripId = '', dayId = '', mealId = ''] = item.entityId.split('/');
  const route = resolveSyncRoute({ entityType: 'meal', entityId: item.entityId, action: 'update' });
  if (tripId === '' || dayId === '' || mealId === '' || route == null) {
    await appendJournal('dropped', {
      entityType: item.entityType,
      entityId: item.entityId,
      detail: 'адрес приёма не разобран (нет tripId/dayId/mealId) — правка снята',
    });
    return { status: 'dropped', message: 'Приём без адреса — правка снята с очереди' };
  }

  const patch = mealPatchOf(item);
  const tripPath = `/trips/${tripId}`;

  for (let attempt = 0; attempt < REPLAY_ATTEMPTS; attempt++) {
    // 1. Свежий приём с сервера: тело PUT собирается из его полей.
    let trip: Trip;
    try {
      trip = await api.get<Trip>(tripPath);
    } catch (err) {
      const status = errorStatus(err);
      if (status === 404) {
        await appendJournal('dropped', { entityType: item.entityType, entityId: item.entityId, detail: dropDetail({ status }) });
        return { status: 'dropped', message: 'Поход удалён на сервере — правка снята с очереди' };
      }
      const decision = classifyFailure({ status, detail: failureText(err) });
      // Временная ошибка (сеть/5xx): повторяем с паузой, пока есть попытки.
      if (decision.kind === 'retry' && attempt < REPLAY_ATTEMPTS - 1) {
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
        continue;
      }
      const detail = stuckDetail({ status, needsAuth: decision.needsAuth });
      await appendJournal('stuck', { entityType: item.entityType, entityId: item.entityId, detail });
      return {
        status: 'stuck',
        message: `Не удалось прочитать поход с сервера (${statusMessage(status)}) — правка осталась в очереди`,
        needsAuth: decision.needsAuth,
        httpStatus: status,
        quarantine: decision.quarantine,
      };
    }

    // 2. Приёма на сервере нет (удалён другим устройством) — повторять нечего.
    const meal = findMeal(trip, dayId, mealId);
    if (meal == null) {
      await appendJournal('dropped', {
        entityType: item.entityType,
        entityId: item.entityId,
        detail: 'приём удалён на сервере (404) — правка снята',
      });
      return { status: 'dropped', message: 'Приём удалён на сервере — правка снята с очереди' };
    }

    // 3. Тело: серверные поля + только изменённые поля патча.
    const body = prepareMealBody(meal, patch);
    if (body == null) {
      await appendJournal('dropped', {
        entityType: item.entityType,
        entityId: item.entityId,
        detail: 'у приёма на сервере нет типа или блюда — правка снята',
      });
      return { status: 'dropped', message: 'Приём на сервере неполный — правка снята с очереди' };
    }
    const changed = changedFields(meal, patch);

    // 4. PUT с НОВЫМ ключом идемпотентности: тело зависит от текущего сервера.
    try {
      await api.put(route.path, body, { headers: { 'Idempotency-Key': crypto.randomUUID() } });
      const who = deviceLabel(attributionOf(item));
      await appendJournal(changed.length > 0 ? 'merged' : 'sent', {
        entityType: item.entityType,
        entityId: item.entityId,
        detail: changed.length > 0
          ? `слито: моё — ${changed.join(', ')}${who ? ` (${who})` : ''}; остальное с сервера`
          : 'отправлено: моих правок в приёме нет — поля с сервера',
      });
      return changed.length > 0 ? { status: 'merged' } : { status: 'sent' };
    } catch (err) {
      const status = errorStatus(err);
      // Конфликт версии: перечитываем и собираем тело заново, но не бесконечно.
      if (isVersionConflict(err) && attempt < REPLAY_ATTEMPTS - 1) {
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
        continue;
      }
      if (isVersionConflict(err)) {
        await appendJournal('stuck', {
          entityType: item.entityType,
          entityId: item.entityId,
          detail: stuckDetail({ status: 409, exhausted: true }),
        });
        return {
          status: 'stuck',
          message: 'Данные на сервере меняются слишком часто — правка попробует ещё раз позже',
          needsAuth: false,
          httpStatus: 409,
          quarantine: true,
        };
      }
      if (status === 404) {
        const detail = dropDetail({ status });
        await appendJournal('dropped', { entityType: item.entityType, entityId: item.entityId, detail });
        return { status: 'dropped', message: 'Приём удалён на сервере — правка снята с очереди' };
      }
      if (status === 409) {
        const raw = toApiError(err).detail ?? '';
        const detail = dropDetail({ status, detail: raw });
        await appendJournal('dropped', { entityType: item.entityType, entityId: item.entityId, detail });
        return { status: 'dropped', message: detail };
      }
      const decision = classifyFailure({ status, detail: failureText(err) });
      if (decision.kind === 'retry' && attempt < REPLAY_ATTEMPTS - 1) {
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
        continue;
      }
      const detail = stuckDetail({ status, needsAuth: decision.needsAuth });
      await appendJournal('stuck', { entityType: item.entityType, entityId: item.entityId, detail });
      return {
        status: 'stuck',
        message: `Не удалось отправить правку приёма (${statusMessage(status)}) — правка осталась в очереди`,
        needsAuth: decision.needsAuth,
        httpStatus: status,
        quarantine: decision.quarantine,
      };
    }
  }

  // Сюда не попадаем: последняя попытка всегда возвращает итог выше.
  return { status: 'stuck', message: 'Правка приёма не отправлена', needsAuth: false, httpStatus: null, quarantine: false };
}
