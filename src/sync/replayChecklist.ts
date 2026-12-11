/**
 * Реплей «взято» и факта количества (`offline-replay-impl`, шаг 4б; канон —
 * `offline-sync-autosolve.md`, «Реплей»).
 *
 * Почему не «просто PUT из очереди». PUT чеклиста и факта — ПОЛНАЯ замена
 * набора: сервер удаляет всё, чего нет в теле. Отправить накопленное тело как
 * есть значит откатить всё, что другое устройство успело изменить, пока мы
 * были офлайн. Поэтому перед отправкой:
 *   1) берём базу слияния (как сервер выглядел до первой недосланной правки);
 *   2) читаем свежий серверный набор;
 *   3) сливаем по ключам (`mergeBought` / `mergeActual`);
 *   4) отправляем слитое с НОВЫМ `Idempotency-Key` на каждую попытку.
 *
 * Конфликт версии (409 CONCURRENT_MODIFICATION / 412 VERSION_CONFLICT) не
 * превращается в диалог: перечитываем, сливаем заново и повторяем — до
 * `REPLAY_ATTEMPTS`. Всё, что решили, пишется в журнал словами.
 */
import { getServerBoughtResult, syncServerBought } from '../api/checklist';
import { getServerActualQtyResult, syncServerActualQty } from '../api/checklistActual';
import { clearBoughtWal } from '../offline/boughtWal';
import {
  loadActualQtyCached,
  loadBoughtCached,
  replaceActualQtyCached,
  setBoughtCached,
  setDirtyCached,
} from '../repositories/ChecklistStore';

import {
  localActualMap,
  mapToRecord,
  mergeActualWithDetail,
  mergeBoughtWithDetail,
  serverActualMap,
  withDisplayKeys,
  type ActualQtyMap,
  type MergeOutcome,
} from './checklistMerge';
import { REPLAY_ATTEMPTS, REPLAY_BACKOFF_MS, sleep } from './replayBackoff';
import { isVersionConflict } from './replay';
import { classifyFailure, type StuckFailure } from './retryPolicy';
import {
  checklistActualScope,
  checklistScope,
  getBase,
  rememberBase,
} from './syncBase';
import {
  appendJournal,
  dropDetail,
  stuckDetail,
  withAttribution,
  type MergeAttribution,
} from './syncJournal';

/** Итог реплея глазами очереди синка (те же исходы, что у состава). */
export type ChecklistReplayResult =
  | { status: 'sent' }
  | { status: 'merged' }
  | { status: 'dropped'; message: string }
  | StuckFailure;

type ServerRead<V> =
  | { ok: true; value: V }
  | { ok: false; status?: number; detail?: string };

interface SendOutcome {
  ok: boolean;
  status?: number;
  detail?: string;
}

interface ReplaySpec<V> {
  entityType: 'checklist' | 'checklistActual';
  entityId: string;
  scope: string;
  /** Человеческое название правки для текстов исхода. */
  noun: string;
  local: V;
  readServer: () => Promise<ServerRead<V>>;
  merge: (base: V, local: V, server: V) => MergeOutcome<V>;
  send: (value: V) => Promise<SendOutcome>;
  /** Записать отправленное в локальный кэш (то, что уехало, = то, что видно). */
  apply: (value: V) => void;
  /** k1717: кто и когда правил — подпись в журнале решения. */
  attribution?: MergeAttribution;
}

function statusMessage(status?: number): string {
  return status == null ? 'сеть недоступна' : `HTTP ${status}`;
}

/**
 * Один цикл «прочитать → слить → отправить» с политикой исходов:
 * 404 → `dropped`, 409 без конфликта версии → `dropped`,
 * 409 CONCURRENT_MODIFICATION / 412 VERSION_CONFLICT → до 3 попыток → `stuck`,
 * сеть/5xx/401/403 → `stuck` (элемент и база остаются).
 */
async function runReplay<V>(spec: ReplaySpec<V>): Promise<ChecklistReplayResult> {
  const { entityType, entityId, noun } = spec;
  for (let attempt = 0; attempt < REPLAY_ATTEMPTS; attempt++) {
    const server = await spec.readServer();
    if (!server.ok) {
      const status = server.status ?? null;
      if (status === 404) {
        const detail = dropDetail({ status });
        await appendJournal('dropped', { entityType, entityId, detail });
        return { status: 'dropped', message: 'Данные удалены на сервере — правка снята с очереди' };
      }
      const decision = classifyFailure({ status, detail: server.detail });
      // Временная ошибка (сеть/5xx): повторяем с паузой, пока есть попытки.
      if (decision.kind === 'retry' && attempt < REPLAY_ATTEMPTS - 1) {
        await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
        continue;
      }
      const detail = stuckDetail({ status, needsAuth: decision.needsAuth });
      await appendJournal('stuck', { entityType, entityId, detail });
      return {
        status: 'stuck',
        message: `Не удалось прочитать ${noun} с сервера (${statusMessage(status ?? undefined)}) — правка осталась в очереди`,
        needsAuth: decision.needsAuth,
        httpStatus: status,
        quarantine: decision.quarantine,
      };
    }

    // База: «сервер до первой правки». Нет базы (кэш чистили) — фиксируем
    // текущий сервер и честно пишем это в журнал: merge вырождается в «как есть».
    const base = await getBase(spec.scope);
    let value = spec.local;
    let detail = 'отправлено как есть: базы слияния нет — чужие правки могли быть перезаписаны';
    let merged = false;
    if (base != null) {
      const outcome = spec.merge(base.data as V, spec.local, server.value);
      value = outcome.value;
      detail = outcome.detail;
      merged = outcome.merged;
    } else {
      await rememberBase(spec.scope, server.value);
    }

    const sent = await spec.send(value);
    if (sent.ok) {
      spec.apply(value);
      await appendJournal(merged ? 'merged' : 'sent', {
        entityType,
        entityId,
        detail: withAttribution(detail, spec.attribution),
      });
      return merged ? { status: 'merged' } : { status: 'sent' };
    }

    const conflict = isVersionConflict({ status: sent.status, detail: sent.detail });
    if (conflict && attempt < REPLAY_ATTEMPTS - 1) {
      await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
      continue;
    }
    if (conflict) {
      const conflictDetail = stuckDetail({ status: 409, exhausted: true });
      await appendJournal('stuck', { entityType, entityId, detail: conflictDetail });
      return {
        status: 'stuck',
        message: `Данные на сервере меняются слишком часто (${noun}) — правка попробует ещё раз позже`,
        needsAuth: false,
        httpStatus: 409,
        quarantine: true,
      };
    }
    if (sent.status === 404) {
      const dropMessage = dropDetail({ status: 404 });
      await appendJournal('dropped', { entityType, entityId, detail: dropMessage });
      return { status: 'dropped', message: dropMessage };
    }
    if (sent.status === 409) {
      // 409 без конфликта версии — «правка не применима» (например,
      // EXCLUDED_FROM_SHOPPING): повторять нечего.
      const dropMessage = dropDetail({ status: 409, detail: sent.detail });
      await appendJournal('dropped', { entityType, entityId, detail: dropMessage });
      return { status: 'dropped', message: dropMessage };
    }
    const decision = classifyFailure({ status: sent.status ?? null, detail: sent.detail });
    if (decision.kind === 'retry' && attempt < REPLAY_ATTEMPTS - 1) {
      await sleep(REPLAY_BACKOFF_MS[attempt] ?? 0);
      continue;
    }
    const stuck = stuckDetail({ status: sent.status, needsAuth: decision.needsAuth });
    await appendJournal('stuck', { entityType, entityId, detail: stuck });
    return {
      status: 'stuck',
      message: `Не удалось отправить ${noun} (${statusMessage(sent.status)}) — правка осталась в очереди`,
      needsAuth: decision.needsAuth,
      httpStatus: sent.status ?? null,
      quarantine: decision.quarantine,
    };
  }
  // Сюда не попадаем: последняя попытка всегда возвращает итог выше.
  return { status: 'stuck', message: 'Правка не отправлена', needsAuth: false, httpStatus: null, quarantine: false };
}

/**
 * Реплей «взято»: читает набор из локального кэша, сливает с серверным и
 * отправляет. Вызывается из очереди синка (`checklist`-элемент).
 */
export async function replayBought(
  tripId: string,
  attribution?: MergeAttribution,
): Promise<ChecklistReplayResult> {
  const local = [...loadBoughtCached(tripId)];
  return runReplay<string[]>({
    entityType: 'checklist',
    entityId: tripId,
    scope: checklistScope(tripId),
    attribution,
    noun: 'отметки',
    local,
    readServer: async () => {
      const result = await getServerBoughtResult(tripId);
      return result.ok
        ? { ok: true, value: result.keys }
        : { ok: false, status: result.status, detail: result.detail };
    },
    merge: mergeBoughtWithDetail,
    send: async (keys) => {
      const result = await syncServerBought(tripId, keys, { idempotencyKey: crypto.randomUUID() });
      return { ok: result.ok, status: result.status, detail: result.detail };
    },
    apply: (keys) => {
      setBoughtCached(tripId, new Set(keys));
      setDirtyCached(tripId, 'bought', false);
      // k1648: реплей очереди успешен — WAL больше не нужен (Dexie уже принял клик).
      clearBoughtWal(tripId);
    },
  });
}

/**
 * Реплей факта количества: та же политика, ключи нормализуются до продукта,
 * единицы сравниваются через `checkUnits` (см. `checklistMerge`).
 */
export async function replayActualQty(
  tripId: string,
  attribution?: MergeAttribution,
): Promise<ChecklistReplayResult> {
  const current = loadActualQtyCached(tripId);
  const local = mapToRecord(localActualMap(current));
  return runReplay<ActualQtyMap>({
    entityType: 'checklistActual',
    entityId: tripId,
    scope: checklistActualScope(tripId),
    attribution,
    noun: 'фактическое количество',
    local,
    readServer: async () => {
      const result = await getServerActualQtyResult(tripId);
      return result.ok
        ? { ok: true, value: mapToRecord(serverActualMap(result.items)) }
        : { ok: false, status: result.status, detail: result.detail };
    },
    merge: (base, local, server) =>
      mergeActualWithDetail(localActualMap(base), localActualMap(local), localActualMap(server)),
    send: async (value) => {
      const result = await syncServerActualQty(tripId, value, { idempotencyKey: crypto.randomUUID() });
      return { ok: result.ok, status: result.status, detail: result.detail };
    },
    apply: (value) => {
      replaceActualQtyCached(tripId, withDisplayKeys(loadActualQtyCached(tripId), value));
      setDirtyCached(tripId, 'actualQty', false);
    },
  });
}
