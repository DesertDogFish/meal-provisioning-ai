/**
 * k1687 (R8): разбор неудачной отправки элемента очереди - вынесено из SyncManager.ts.
 *
 * Возвращает, сколько элементов снято с учёта (dropped): остальные остаются в очереди
 * с причиной в lastError (карантин / повтор / needsAuth).
 */
import { isConcurrentModification, notifyConcurrentModification } from '../utils/conflictSignal';

import { REPLAY_ATTEMPTS } from './replayBackoff';
import { classifyFailure, failureText, type StuckFailure } from './retryPolicy';
import { syncQueue } from './SyncQueue';
import { appendJournal, dropDetail, stuckDetail } from './syncJournal';
import { notifySyncDropped } from './syncNotice';

export interface SyncItemRef {
  id: string;
  updatedAt: number;
  entityType: string;
  entityId: string;
  action: string;
  retries: number;
}

function isGoneError(status: number | null, action: string): boolean {
  if (status !== 404) return false;
  return action !== 'create';
}

function describeFailure(status: number | null, err: unknown): string {
  const code = status != null ? `HTTP ${status}` : 'network';
  return `sync: ${code} — ${String(err)}`;
}

export async function recordStuck(item: SyncItemRef, failure: StuckFailure): Promise<void> {
    if (failure.quarantine) {
      await syncQueue.quarantine(item.id, failure.message, failure.httpStatus);
      return;
    }
    await syncQueue.incrementRetry(item.id, failure.message, {
      needsAuth: failure.needsAuth,
      status: failure.httpStatus,
    });
}

export async function handleSyncItemFailure(item: SyncItemRef, err: unknown, status: number | null): Promise<number> {
  let dropped = 0;
  // 409 бывает двух видов: конфликт версии (нужна перезагрузка/повтор) и
  // «правка не применима» (например, EXCLUDED_FROM_SHOPPING). Второй
  // повторять бессмысленно — снимаем задачу и объясняем причину.
  if (status === 409 && isConcurrentModification(err)) notifyConcurrentModification();
  if (status === 409 && !isConcurrentModification(err)) {
    const detail = String(
      (err as { detail?: unknown; error?: { detail?: unknown } })?.detail
      ?? (err as { error?: { detail?: unknown } })?.error?.detail
      ?? '',
    );
    const message = /EXCLUDED_FROM_SHOPPING/i.test(detail)
      ? 'Позиция исключена из закупки — правка снята с очереди'
      : 'Сервер отклонил правку (409) — она снята с очереди, локальные данные сохранены';
    if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
      dropped++;
      notifySyncDropped(message);
      await appendJournal('dropped', {
        entityType: item.entityType,
        entityId: item.entityId,
        detail: message,
      });
    }
    return dropped;
  }
  if (isGoneError(status, item.action)) {
    // 404 на delete — объект уже удалён, цель достигнута: задача уходит,
    // но это не «снято с учёта» (снимать нечего) и не успешная отправка.
    // 404 на update — объекта нет, повтор ничего не исправит: задача
    // снимается с учёта (dropped). Раньше ровно это застревало навсегда.
    // Локальные данные похода при этом НЕ стираются — снимаем только задачу.
    if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
      if (item.action !== 'delete') dropped++;
      await appendJournal(item.action === 'delete' ? 'sent' : 'dropped', {
        entityType: item.entityType,
        entityId: item.entityId,
        detail: item.action === 'delete'
          ? 'объект уже отсутствовал на сервере (404) — цель достигнута'
          : dropDetail({ status }),
      });
    }
    return dropped;
  }
  // 401/403 и всё прочее: элемент НЕ теряется, причина — в lastError.
  // Классификация одна на весь синк (`retryPolicy`): карантин для
  // постоянных ошибок, needsAuth для входа, обычный повтор для сети/5xx.
  const versionConflict = status === 409 && isConcurrentModification(err);
  const decision = classifyFailure({ status, detail: failureText(err), versionConflict });
  // Конфликт версии вне реплея: три попытки по прогонам, затем карантин.
  const exhausted = decision.kind === 'version' && item.retries + 1 >= REPLAY_ATTEMPTS;
  if (decision.quarantine || exhausted) {
    await syncQueue.quarantine(item.id, describeFailure(status, err), status);
    await appendJournal('stuck', {
      entityType: item.entityType,
      entityId: item.entityId,
      detail: stuckDetail({ status, needsAuth: decision.needsAuth, exhausted }),
    });
    return dropped;
  }
  await syncQueue.incrementRetry(item.id, describeFailure(status, err), {
    needsAuth: decision.needsAuth,
    status,
  });
  await appendJournal('stuck', {
    entityType: item.entityType,
    entityId: item.entityId,
    detail: stuckDetail({ status, needsAuth: decision.needsAuth }),
  });
  return dropped;
}
