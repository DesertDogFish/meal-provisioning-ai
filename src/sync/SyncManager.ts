/**
 * Очередь офлайн-изменений (IndexedDB) -> сервер.
 *
 * Владелец 07.11.2026: автосинк должен идти сам, раз в 5 минут по умолчанию,
 * с настраиваемым интервалом (`syncSettings`), плюс принудительный запуск
 * кнопкой в боковом меню. До этой правки `startAutoSync()` не вызывался НИГДЕ,
 * поэтому очередь никогда не разбиралась.
 *
 * k757: карта маршрутов вынесена в `syncRoutes.ts`, пометка состава — в
 * `syncCompositionMark.ts`; публичный API модуля сохранён реэкспортом.
 */
import { isConcurrentModification, notifyConcurrentModification } from '../api/conflictSignal';
import type { SyncQueueItem } from '../db/schema';
import { errorStatus } from '../utils/apiError';

import { networkMonitor } from './NetworkMonitor';
import { REPLAY_ATTEMPTS, REPLAY_BACKOFF_MS, sleep } from './replayBackoff';
import { classifyFailure, failureText, isQuarantined, type StuckFailure } from './retryPolicy';
import { syncQueue } from './SyncQueue';
import { getSyncSettings, subscribeSyncSettings } from './syncSettings';
import { resolveSyncRoute } from './syncRoutes';
import { isCompositionTripMark } from './syncCompositionMark';
import { notifySyncDropped } from './syncNotice';
import { replayComposition } from './replay';
import { replayBought } from './replayChecklist';
import { replayMealUpdate } from './replayMeal';
import { clearBaseIfDrained, checklistScope, compositionScope } from './syncBase';
import { appendJournal, attributionOf, dropDetail, stuckDetail } from './syncJournal';

export { COMPOSITION_OFFLINE_MEAL, compositionOfflineEntityId } from './syncCompositionMark';
export { isSyncableEntityType, resolveSyncRoute, syncPathFor } from './syncRoutes';

/**
 * Почему прогон синка не отправил всё, что хотел. Нужен, чтобы UI не выдавал
 * «успешно» за то, что успехом не является (см. Task 4 / k272):
 *   offline   — сети нет, очередь НЕ проверялась (статус «нет сети / не проверено»);
 *   busy      — прогон уже идёт;
 *   empty     — сеть есть, отправлять нечего (это НЕ «всё на сервере»);
 *   remaining — часть элементов осталась в очереди после прогона;
 *   succeeded — очередь разобрана.
 */
export type SyncOutcome = 'offline' | 'busy' | 'empty' | 'remaining' | 'succeeded';

export interface SyncRunResult {
  /** успешно отправлено записей */
  sent: number;
  /** осталось в очереди (ошибки/повторы) */
  failed: number;
  /** сколько записей было в очереди на старте */
  total: number;
  /** запуск пропущен: нет сети или уже идёт синхронизация */
  skipped: boolean;
  /** снято с учёта: сервер ответил 404 на правку удалённого объекта */
  dropped: number;
  /** что означает прогон по существу (offline != empty != succeeded) */
  reason: SyncOutcome;
}

export interface SyncState {
  syncing: boolean;
  /** сколько позиций сейчас в локальной очереди */
  pending: number;
  /** время последнего ЗАВЕРШЁННОГО (не offline) прогона (ms) */
  lastRunAt: number | null;
  lastSent: number;
  lastFailed: number;
  /** сколько снято с учёта в последнем прогоне */
  lastDropped: number;
  /**
   * Исход последнего прогона. null — ещё ни один не завершался (не проверено);
   * offline — сеть недоступна; succeeded — прогон прошёл (но это про отправку,
   * а не про «данные на сервере прочитались»).
   */
  lastOutcome: SyncOutcome | null;
  /**
   * offline-replay-impl (шаг 3): данные для экрана «Синхронизация»
   * (`tasks/offline-sync-ui.md`). Здесь — только то, что реально известно
   * ядру: журнал, очередь и текущий прогон. Никаких «примерно».
   */
  /** сколько объектов «застряли» — по последнему решению в журнале */
  stuckCount: number;
  /** сколько элементов очереди ждут повторного входа (401/403) */
  authWaiting: number;
  /** элемент, который отправляется прямо сейчас (null — прогон не идёт) */
  currentItemId: string | null;
  /** размер прогона и сколько уже обработано */
  runTotal: number;
  runDone: number;
  /** когда сработает следующий автосинк (null — таймер выключен) */
  nextRunAt: number | null;
}

/**
 * Ошибка, по которой элемент нужно снять с учёта, а не ретраить бесконечно.
 *
 * Политика 404 (явная, покрыта тестами в SyncManager.status.test.ts):
 *  - delete на 404 — объект уже удалён, цель достигнута: задача уходит из очереди,
 *    но это НЕ «снято с учёта» (dropped), потому что снимать нечего — sent=0;
 *  - update на 404 — объекта на сервере уже нет, повтор ничего не исправит:
 *    задача снимается с очереди (dropped), локальные данные НЕ стираются;
 *  - create на 404 — это НЕ «объект удалён», а неверный адрес/контракт: такой
 *    элемент остаётся с lastError, иначе опечатка (как /products/{id}) молча
 *    съедала бы правку.
 */


function isGoneError(status: number | null, action: string): boolean {
  if (status !== 404) return false;
  return action !== 'create';
}

function describeFailure(status: number | null, err: unknown): string {
  const code = status != null ? `HTTP ${status}` : 'network';
  return `sync: ${code} — ${String(err)}`;
}

/**
 * Очередь офлайн-изменений (IndexedDB) -> сервер.
 *
 * Владелец 07.11.2026: автосинк должен идти сам, раз в 5 минут по умолчанию,
 * с настраиваемым интервалом (`syncSettings`), плюс принудительный запуск
 * кнопкой в боковом меню. До этой правки `startAutoSync()` не вызывался НИГДЕ,
 * поэтому очередь никогда не разбиралась.
 */
export class SyncManager {
  private isSyncing = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private started = false;
  private unsubscribers: Array<() => void> = [];
  private state: SyncState = {
    syncing: false,
    pending: 0,
    lastRunAt: null,
    lastSent: 0,
    lastFailed: 0,
    lastDropped: 0,
    lastOutcome: null,
    stuckCount: 0,
    authWaiting: 0,
    currentItemId: null,
    runTotal: 0,
    runDone: 0,
    nextRunAt: null,
  };
  private listeners = new Set<(s: SyncState) => void>();

  getState(): SyncState {
    return { ...this.state };
  }

  subscribe(cb: (s: SyncState) => void): () => void {
    this.listeners.add(cb);
    return () => { this.listeners.delete(cb); };
  }

  private patch(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    const snapshot = this.getState();
    this.listeners.forEach((l) => l(snapshot));
  }

  /** Пересчитать «в очереди N» (для меню/статуса). */
  async refreshPending(): Promise<number> {
    try {
      const items = await syncQueue.getAll();
      // k1651 (P2): «взято» (checklist) имеет СВОЙ канал записи (прямой PUT +
      // досылка по online + dirty-флаг), его копия в общей очереди — страховка.
      // В счётчике «изменений» его не считаем, иначе одно действие показывалось
      // как два («4 изменения» при 3 правках после reload).
      // Пометка похода состава (`{tripId}/*`) — служебное состояние, а не
      // правка: одна правка состава должна давать «1 ждёт», а не 2.
      const userEdits = items.filter((i) => i.entityType !== 'checklist' && !isCompositionTripMark(i));
      // «Застряло» и «ждёт входа» считаются здесь же: это ОДНО чтение
      // очереди + журнала, и экран получает цифры без своих запросов.
      const authWaiting = items.filter((i) => i.needsAuth).length;
      // «Застряло» = карантин, а не любая неудача: элемент с сетевой ошибкой
      // повторяется сам, и показывать его безнадёжным нельзя.
      const stuckCount = items.filter(isQuarantined).length;
      this.patch({ pending: userEdits.length, authWaiting, stuckCount });
      return userEdits.length;
    } catch {
      return this.state.pending;
    }
  }

  /** Отправить всё, что накопилось. Существующий контракт: Promise<void>. */
  async syncAll(): Promise<void> {
    await this.runSync();
  }

  /** Принудительный запуск (кнопка в меню) - возвращает статистику для тоста. */
  async forceSync(): Promise<SyncRunResult> {
    return this.runSync();
  }

  private async runSync(): Promise<SyncRunResult> {
    if (this.isSyncing) {
      return {
        sent: 0, failed: this.state.pending, total: this.state.pending,
        skipped: true, dropped: 0, reason: 'busy',
      };
    }
    if (!networkMonitor.isOnline()) {
      // Нет сети: очередь НЕ проверялась. Статус «не проверено», а не «успешно»,
      // и время последнего успешного прогона не трогаем — иначе «Последняя: 10:00»
      // рядом с «офлайн» читается как «в 10:00 всё уехало».
      const pending = await this.refreshPending();
      this.patch({ lastOutcome: 'offline' });
      return { sent: 0, failed: pending, total: pending, skipped: true, dropped: 0, reason: 'offline' };
    }
    this.isSyncing = true;
    this.patch({ syncing: true });
    let sent = 0;
    let dropped = 0;
    // total присваивается сразу после чтения очереди — стартовый 0 не нужен
    // (lint: no-useless-assignment); значение всё равно задаётся до первого чтения.
    let total: number;
    try {
      const items = await syncQueue.getAll();
      total = items.length;
      // Прогресс прогона виден экрану: сколько всего и сколько обработано.
      this.patch({ runTotal: total, runDone: 0, currentItemId: null });
      /*
       * k388: досылка состава приёма.
       *
       * У типа `composition` в очереди два вида записей:
       *  - правка приёма (payload — тело PUT composition);
       *  - пометка похода (`{tripId}/*`, payload.offline) — это состояние, а не
       *    запрос. Пока она стоит, офлайн-ответ состава не больше чем набор
       *    локальных правок похода.
       *
       * Пометка ставится ПЕРВОЙ, поэтому к моменту её обработки уже известно,
       * сколько правок похода дослано (sentComposition) и сколько осталось.
       * Снимаем её только когда досылать нечего и неудач нет — иначе UI
       * откатился бы к серверному снимку, ещё не зная о недосланной правке.
       */
      const failedComposition = new Map<string, number>();
      /*
       * Пометки похода судятся В КОНЦЕ прогона, а не по месту в очереди: к тому
       * моменту уже известно, что реально ушло, что сорвалось и что осталось.
       * Снимаем пометку только если у похода не осталось недосланных правок
       * состава — иначе UI откатился бы к серверному снимку, ещё не зная о правке.
       */
      const pendingMarks = new Map<string, string>(); // tripId -> id элемента
      for (const [position, item] of items.entries()) {
        // Карантин (400/403/422, исчерпанный 409): сам не отправляется.
        // Единственный выход — кнопка «Повторить», она снимает карантин.
        if (isQuarantined(item)) continue;
        this.patch({ currentItemId: item.id, runDone: position });
        try {
          // Пометка похода распознаётся по entityId (`{tripId}/*`): payload у
          // неё служебный, и опираться на него в коде, который его же и пишет,
          // — лишняя точка отказа.
          if (isCompositionTripMark(item)) {
            pendingMarks.set(item.entityId.split('/')[0] ?? '', item.id);
            continue;
          }
          if (item.entityType === 'composition' || item.entityType === 'shopping'
            || item.entityType === 'checksGrand') {
            // PUT composition / shopping-exclusions / checks-grand — полное
            // ЖЕЛАЕМОЕ состояние, а не инкремент: если в очереди есть БОЛЕЕ
            // ПОЗДНЯЯ правка той же сущности, этот снимок только откатил бы её —
            // выкидываем (offline-trip-edits: исключения и общая сумма чека).
            const index = items.indexOf(item);
            const newer = index >= 0 && items.some((o, idx) => idx > index
              && o.entityType === item.entityType && o.entityId === item.entityId);
            if (newer) {
              await syncQueue.removeIfUnchanged(item.id, item.updatedAt);
              continue;
            }
          }
          // Состав приёма: адрес — составной (`tripId/mealId`), владелец
          // адреса один — compositionOffline.compositionRoutePath.
          const { api } = await import('../api/client');
          /*
           * offline-replay-impl (шаг 4): состав уходит не «как есть», а через
           * автосолв — GET свежего сервера + слияние по ключам + PUT с новым
           * ключом идемпотентности. Конфликт версии лечится перечитыванием
           * внутри реплея, а не диалогом «Данные изменились».
           */
          if (item.entityType === 'composition') {
            const [replayTrip = '', ...replayRest] = item.entityId.split('/');
            const replayScope = compositionScope(replayTrip, replayRest.join('/'));
            const outcome = await replayComposition(item);
            if (outcome.status === 'dropped') {
              if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
                dropped++;
                notifySyncDropped(outcome.message);
                await clearBaseIfDrained(replayScope);
              }
            } else if (outcome.status === 'stuck') {
              // Элемент остаётся: база нужна следующей попытке.
              await this.recordStuck(item, outcome);
            } else if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
              sent++;
              // База «до первой правки» больше не нужна: иначе следующее
              // слияние примет старое серверное за «серверное сейчас».
              await clearBaseIfDrained(replayScope);
            }
            continue;
          }
          /*
           * offline-replay-impl (шаг 4б): «взято» уходит так же, как состав, —
           * свежий GET + слияние с базой + PUT с новым ключом идемпотентности.
           * Это элемент-подстраховка, который ставит tripStaging, когда прямой
           * PUT не дошёл; исходы и база ведутся в replayChecklist.
           */
          if (item.entityType === 'checklist') {
            const scope = checklistScope(item.entityId);
            const outcome = await replayBought(item.entityId, attributionOf(item));
            if (outcome.status === 'dropped') {
              if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
                dropped++;
                notifySyncDropped(outcome.message);
                await clearBaseIfDrained(scope);
              }
            } else if (outcome.status === 'stuck') {
              // Элемент остаётся: база нужна следующей попытке.
              await this.recordStuck(item, outcome);
            } else if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
              sent++;
              await clearBaseIfDrained(scope);
            }
            continue;
          }
          /*
           * offline-replay-impl (шаг 7): правка приёма уходит не патчем как есть,
           * а полным `TripMealRequest`, собранным из серверных полей и патча
           * (сервер ждёт тип и блюдо обязательными). Приём удалён на сервере —
           * элемент снимается с журналом, а не застревает в 404.
           */
          if (item.entityType === 'meal' && item.action === 'update') {
            const outcome = await replayMealUpdate(item);
            if (outcome.status === 'dropped') {
              if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
                dropped++;
                notifySyncDropped(outcome.message);
              }
            } else if (outcome.status === 'stuck') {
              await this.recordStuck(item, outcome);
            } else if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) {
              sent++;
            }
            continue;
          }
          const route = resolveSyncRoute(item);
          if (route == null) {
            // Тип/действие, для которого серверного ресурса нет: не гоняем 404
            // по кругу, а фиксируем причину и оставляем элемент для разбора.
            await syncQueue.incrementRetry(
              item.id,
              `sync: unsupported ${item.entityType}/${item.action} (no server resource)`,
            );
            continue;
          }
          if (route.method === 'post') {
            const response = await this.withRetry(() => api.post(route.path, item.payload, { headers: { 'Idempotency-Key': item.idempotencyKey ?? item.id } }));
            // k684: временный id продукта → настоящий во всех локальных ссылках.
            if ((item.entityType === 'meal' || item.entityType === 'manual') && item.action === 'create') {
              const realId = (response as { id?: string | number } | null)?.id;
              if (realId != null) {
                const { remapTripLocalId } = await import('../offline/tripLocalActions');
                const tripId = item.entityId.split('/')[0] ?? item.entityId;
                await remapTripLocalId(tripId, String(item.payload?.mealId ?? item.payload?.itemId ?? ''), String(realId));
              }
            }
            if (item.entityType === 'product' && item.action === 'create') {
              const realId = (response as { id?: string | number } | null)?.id;
              if (realId != null) {
                const { remapProductId } = await import('./productDrafts');
                await remapProductId(item.entityId, String(realId));
              }
            }
          } else if (route.method === 'put') {
            await this.withRetry(() => api.put(route.path, item.payload, { headers: { 'Idempotency-Key': item.idempotencyKey ?? item.id } }));
          } else {
            await this.withRetry(() => api.del(route.path, { headers: { 'Idempotency-Key': item.idempotencyKey ?? item.id } }));
          }
          // Успех — ТОЛЬКО когда запрос разрешился: api-клиент (readEnvelope)
          // бросает на не-2xx, значит сюда попадаем лишь после 2xx.
          // Снимаем, только если элемент не поправили, пока шёл запрос: иначе
          // удалили бы более свежую правку (дедуп держит один id на ключ).
          if (await syncQueue.removeIfUnchanged(item.id, item.updatedAt)) sent++;
          await appendJournal('sent', {
            entityType: item.entityType,
            entityId: item.entityId,
            detail: 'отправлено на сервер',
          });
        } catch (err) {
          const status = errorStatus(err);
          if (item.entityType === 'composition') {
            const tripId = item.entityId.split('/')[0] ?? '';
            failedComposition.set(tripId, (failedComposition.get(tripId) ?? 0) + 1);
          }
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
            continue;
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
            continue;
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
            continue;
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
        }
      }
      // Пометки похода снимаются последними — когда известно, что у похода не
      // осталось недосланных правок состава.
      this.patch({ currentItemId: null, runDone: total });
      if (pendingMarks.size > 0) {
        const left = await syncQueue.getAll();
        for (const [tripId, markId] of pendingMarks) {
          const waiting = left.some((it) => it.entityType === 'composition'
            && !isCompositionTripMark(it) && (it.entityId.split('/')[0] ?? '') === tripId);
          if (!waiting) {
            const mark = left.find((it) => it.id === markId);
            await syncQueue.removeIfUnchanged(markId, mark?.updatedAt ?? 0);
          }
        }
      }
      const failed = await this.refreshPending();
      const reason: SyncOutcome = failed > 0 ? 'remaining' : total === 0 ? 'empty' : 'succeeded';
      this.patch({
        lastRunAt: Date.now(),
        lastSent: sent,
        lastFailed: failed,
        lastDropped: dropped,
        lastOutcome: reason,
      });
      return { sent, failed, total, skipped: false, dropped, reason };
    } finally {
      this.isSyncing = false;
      this.patch({ syncing: false });
    }
  }

  /**
   * Повтор запроса при ВРЕМЕННОЙ ошибке (сеть/5xx) с паузой из `replayBackoff`.
   * Постоянные ошибки (4xx) не повторяются: их судьбу решает вызывающий.
   * Ключ идемпотентности у элемента стабилен, поэтому повтор POST безопасен.
   */
  private async withRetry<T>(call: () => Promise<T>): Promise<T> {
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

  /**
   * Записать неудачу элемента: карантин (повтор только по кнопке) или
   * обычный повтор с пометкой входа. Журнал ведут реплей/общий путь сами.
   */
  private async recordStuck(item: SyncQueueItem, failure: StuckFailure): Promise<void> {
    if (failure.quarantine) {
      await syncQueue.quarantine(item.id, failure.message, failure.httpStatus);
      return;
    }
    await syncQueue.incrementRetry(item.id, failure.message, {
      needsAuth: failure.needsAuth,
      status: failure.httpStatus,
    });
  }

  /**
   * Запуск автосинка. Идемпотентно: повторный вызов только пересобирает таймер
   * (например, после смены интервала в настройках).
   */
  startAutoSync(): void {
    if (!this.started) {
      this.started = true;
      // Сеть вернулась - сразу досылаем очередь
      this.unsubscribers.push(networkMonitor.subscribe((online) => {
        if (online) void this.syncAll();
      }));
      // Смена интервала/выключение в настройках - пересобираем таймер
      this.unsubscribers.push(subscribeSyncSettings(() => this.rearm()));
      void this.refreshPending();
    }
    this.rearm();
  }

  /** Пересобрать таймер по текущим настройкам. */
  private rearm(): void {
    if (this.timer != null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const { enabled, intervalMin } = getSyncSettings();
    if (!enabled || intervalMin <= 0) {
      this.patch({ nextRunAt: null });
      return;
    }
    this.timer = setInterval(() => { void this.syncAll(); }, intervalMin * 60 * 1000);
    this.patch({ nextRunAt: Date.now() + intervalMin * 60 * 1000 });
  }

  /** Остановить автосинк (logout/тесты). */
  stopAutoSync(): void {
    if (this.timer != null) clearInterval(this.timer);
    this.timer = null;
    this.unsubscribers.forEach((u) => u());
    this.unsubscribers = [];
    this.started = false;
    this.patch({ nextRunAt: null });
  }
}

export const syncManager = new SyncManager();

/**
 * k1055: детерминированный флаш очереди извне (живой e2e-смок, консоль разработчика).
 *
 * Зачем: возврат сети через CDP/WebView не всегда доходит до подписчика
 * networkMonitor, и проверке приходилось ждать автосинк (до 5 минут), хотя очередь
 * уже числилась пустой. Явный вызов forceSync() делает поведение предсказуемым и
 * не меняет штатный путь (кнопка «Синхронизировать» и таймер работают как раньше).
 */
declare global {
  interface Window { __provisionForceSync?: () => Promise<unknown> }
}
if (typeof window !== 'undefined') {
  window.__provisionForceSync = () => syncManager.forceSync();
  // Дублируем online-флаш на уровне модуля: если startAutoSync ещё не вызван
  // (например, экран без меню), сеть всё равно должна разбудить очередь.
  window.addEventListener('online', () => { void syncManager.forceSync(); });
}
