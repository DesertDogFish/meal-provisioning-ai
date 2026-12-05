import { notifyConcurrentModification } from '../api/conflictSignal';

import { networkMonitor } from './NetworkMonitor';
import { syncQueue } from './SyncQueue';
import { getSyncSettings, subscribeSyncSettings } from './syncSettings';
import { errorStatus } from '../utils/apiError';

import { compositionSyncRoute } from './compositionOffline';

/**
 * Владелец адресов серверной записи. ОДИН на весь офлайн-путь: и репозитории
 * каталога (OfflineProduct/Recipe/TripRepository), и UI, ставящий задачу в
 * очередь, ходят сюда. Второго канала записи быть не должно — именно двойной
 * владелец порождает «правка уехала дважды / в разном порядке».
 *
 * Карта «тип сущности -> действие -> метод и путь». Сверено с бэкендом
 * (backend/src/main/java/com/provision/controller), префикс /api/v1 добавляет
 * api-клиент (baseUrl), поэтому пути здесь — БЕЗ него:
 *
 *   product   -> IngredientController        /admin/ingredients       POST | PUT /{id} | DELETE /{id}
 *                (раньше было /products/{id} — 404: такого ресурса нет, очередь
 *                навсегда забивалась ретраями; см. k272)
 *   recipe    -> RecipeController            /admin/recipes           POST | PUT /{id} | DELETE /{id}
 *                (на /recipes/{id} объявлен ТОЛЬКО GET; запись туда — 405/404)
 *   trip      -> TripController              /trips                   POST | PUT /{id} | DELETE /{id}
 *   meal      -> TripController              строка меню живёт в походе
 *   shopping  -> ShoppingExclusionController /trips/{id}/shopping-exclusions   PUT | DELETE /{ingredientId}
 *   checklist -> ChecklistBoughtController   /trips/{id}/checklist-bought     только PUT всего набора
 *
 * Почему карта различает действие: create и update у части контроллеров — РАЗНЫЕ
 * URL (POST /admin/recipes vs PUT /admin/recipes/{id}). Одна функция «тип -> путь»
 * дала бы на create адрес элемента с выдуманным id.
 *
 * Неизвестный тип/действие -> null: элемент нельзя отправлять наугад, лучше явно
 * пометить причину, чем гонять 404 по кругу.
 */
type SyncMethod = 'post' | 'put' | 'del';

interface SyncRoute {
  method: SyncMethod;
  path: string;
}

type SyncAction = 'create' | 'update' | 'delete';

type RouteBuilder = (entityId: string) => SyncRoute | null;

const SYNC_ROUTES: Record<string, Partial<Record<SyncAction, RouteBuilder>>> = {
  product: {
    create: () => ({ method: 'post', path: '/admin/ingredients' }),
    update: (id) => ({ method: 'put', path: `/admin/ingredients/${id}` }),
    delete: (id) => ({ method: 'del', path: `/admin/ingredients/${id}` }),
  },
  recipe: {
    create: () => ({ method: 'post', path: '/admin/recipes' }),
    update: (id) => ({ method: 'put', path: `/admin/recipes/${id}` }),
    delete: (id) => ({ method: 'del', path: `/admin/recipes/${id}` }),
  },
  trip: {
    create: () => ({ method: 'post', path: '/trips' }),
    update: (id) => ({ method: 'put', path: `/trips/${id}` }),
    delete: (id) => ({ method: 'del', path: `/trips/${id}` }),
  },
  // Строка меню не имеет собственного ресурса: правка/удаление идут через поход,
  // создание — через trip-scoped копию блюда (TripController POST /{id}/recipes).
  meal: {
    create: (id) => ({ method: 'post', path: `/trips/${id}/recipes` }),
    update: (id) => ({ method: 'put', path: `/trips/${id}` }),
    delete: (id) => ({ method: 'del', path: `/trips/${id}` }),
  },
  // Закупка живёт внутри похода (отдельного /shopping на бэкенде нет).
  shopping: {
    create: (id) => ({ method: 'put', path: `/trips/${id}/shopping-exclusions` }),
    update: (id) => ({ method: 'put', path: `/trips/${id}/shopping-exclusions` }),
    // Удаление адресует КОНКРЕТНЫЙ ингредиент — id берётся из payload (см. ниже).
    delete: () => null,
  },
  checklist: {
    create: (id) => ({ method: 'put', path: `/trips/${id}/checklist-bought` }),
    update: (id) => ({ method: 'put', path: `/trips/${id}/checklist-bought` }),
    // Полная замена набора: «удаление» — тоже PUT (пустой/укороченный набор).
    delete: (id) => ({ method: 'put', path: `/trips/${id}/checklist-bought` }),
  },
  // k388: состав приёма. entityId — «{tripId}/{mealId}» (строка меню + поход),
  // payload — тело PUT composition (§4.2: полный желаемый диф-состав, атомарный).
  // Действие всегда update: PUT идемпотентен, отдельного ресурса «создать» нет.
  composition: {
    // id уже закодирован по сегментам (resolveSyncRoute): «{tripId}/{mealId}».
    update: (id) => ({ method: 'put', path: `/trips/${id}/composition` }),
  },
};

/**
 * k388: у типа composition в очереди два смысла, и оба — «самый свежий снимок».
 *
 *  - элемент с payload.items — правка состава приёма, которую надо дослать;
 *  - элемент с payload.offline — пометка «этот состав держит ещё не досланные
 *    правки других приёмов того же похода». Досылать нечего (тело пустое),
 *    но пока пометка стоит, офлайн-ответ GET composition не больше чем набор
 *    локальных правок: сервер ещё не знает о правке соседнего приёма, и его
 *    снимок тихо откатил бы её в UI.
 */
const COMPOSITION_OFFLINE_MARK = '__compositionOffline';

/** Индекс, под которым пометка похода лежит в запомненном снимке состава. */
export const COMPOSITION_OFFLINE_MEAL = '*';

export function compositionOfflineEntityId(tripId: string): string {
  return `${tripId}/${COMPOSITION_OFFLINE_MEAL}`;
}

/** Типы, которые сервер умеет принимать через очередь синка. */
export function isSyncableEntityType(entityType: string): boolean {
  return Object.prototype.hasOwnProperty.call(SYNC_ROUTES, entityType);
}

/** Сегмент пути: id иногда приходит свободным текстом, поэтому кодируем. */
const enc = (segment: string): string => encodeURIComponent(segment);

/**
 * Маршрут для элемента очереди — единственная точка, где из типа сущности
 * рождается URL записи.
 *
 * shopping/delete требует ingredientId в payload: без него непонятно, какую
 * позицию снимать, и действие не отправляется (null).
 */
export function resolveSyncRoute(item: {
  entityType: string;
  entityId: string;
  action: string;
  payload?: Record<string, unknown>;
}): SyncRoute | null {
  const byAction = SYNC_ROUTES[item.entityType];
  if (!byAction) return null;
  const build = byAction[item.action as SyncAction];
  if (typeof build !== 'function') return null;

  if (item.entityType === 'shopping' && item.action === 'delete') {
    const raw = item.payload?.ingredientId;
    const ingredientId = typeof raw === 'number' || typeof raw === 'string' ? String(raw).trim() : '';
    if (ingredientId === '') return null;
    return { method: 'del', path: `/trips/${enc(item.entityId)}/shopping-exclusions/${enc(ingredientId)}` };
  }

  // k388: у состава приёма entityId — СОСТАВНОЙ адрес «{tripId}/{mealId}»,
  // и слэш в нём — разделитель адреса, а не данные. Кодируем сегменты (иначе
  // «t1/m1» → «t1%2Fm1» и путь неверен). Остальные типы адресуются одним
  // сегментом — для них прежнее правило «весь id — один сегмент» не меняется.
  //
  // Составу приёма нужен вложенный адрес (/trips/{t}/meals/{m}/composition)
  // с разделителем-слэшем: собираем его здесь, а ветка composition ниже
  // принимает уже готовую пару «tripId/mealId».
  if (item.entityType === 'composition') {
    const [tripId = '', ...rest] = item.entityId.split('/');
    const route = build(`${enc(tripId)}/${enc(rest.join('/'))}`);
    return route == null ? null : { ...route, path: `/trips/${enc(tripId)}/meals/${enc(rest.join('/'))}/composition` };
  }
  return build(enc(item.entityId));
}

/**
 * Путь записи для типа сущности (для диагностики и кода вне очереди).
 * Оставлен ради прежнего экспортируемого контракта: это канонический адрес
 * ОБЪЕКТА (update). null = такого ресурса на сервере нет.
 */
export function syncPathFor(entityType: string, entityId: string): string | null {
  if (!isSyncableEntityType(entityType)) return null;
  return resolveSyncRoute({ entityType, entityId, action: 'update' })?.path ?? null;
}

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
/** k388: элемент очереди — не правка состава, а пометка «состав этого похода офлайн». */
function isCompositionTripMark(item: { entityType: string; entityId: string }): boolean {
  return item.entityType === 'composition' && item.entityId.endsWith(`/${COMPOSITION_OFFLINE_MEAL}`);
}

function isGoneError(status: number | null, action: string): boolean {
  if (status !== 404) return false;
  return action !== 'create';
}

/** Нужен вход/права: элемент ждёт, но не теряется. */
function isAuthError(status: number | null): boolean {
  return status === 401 || status === 403;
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
      this.patch({ pending: items.length });
      return items.length;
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
      for (const item of items) {
        try {
          // Пометка похода распознаётся по entityId (`{tripId}/*`): payload у
          // неё служебный, и опираться на него в коде, который его же и пишет,
          // — лишняя точка отказа.
          if (isCompositionTripMark(item)) {
            pendingMarks.set(item.entityId.split('/')[0] ?? '', item.id);
            continue;
          }
          if (item.entityType === 'composition') {
            // PUT composition — полный ЖЕЛАЕМЫЙ состав, а не инкремент: если в
            // очереди есть БОЛЕЕ ПОЗДНЯЯ правка того же приёма, этот снимок
            // только откатил бы её — выкидываем.
            const index = items.indexOf(item);
            const newer = index >= 0 && items.some((o, idx) => idx > index
              && o.entityType === 'composition' && o.entityId === item.entityId);
            if (newer) {
              await syncQueue.remove(item.id);
              continue;
            }
          }
          // Состав приёма: адрес — составной (`tripId/mealId`), владелец
          // адреса один — compositionOffline.compositionRoutePath.
          const { api } = await import('../api/client');
          const route = item.entityType === 'composition'
            ? compositionSyncRoute(item.entityId)
            : resolveSyncRoute(item);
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
            await api.post(route.path, item.payload);
          } else if (route.method === 'put') {
            await api.put(route.path, item.payload);
          } else {
            await api.del(route.path);
          }
          // Успех — ТОЛЬКО когда запрос разрешился: api-клиент (readEnvelope)
          // бросает на не-2xx, значит сюда попадаем лишь после 2xx.
          await syncQueue.remove(item.id);
          sent++;
          if (item.entityType === 'composition') {
            const tripId = item.entityId.split('/')[0] ?? '';
          }
        } catch (err) {
          const status = errorStatus(err);
          if (item.entityType === 'composition') {
            const tripId = item.entityId.split('/')[0] ?? '';
            failedComposition.set(tripId, (failedComposition.get(tripId) ?? 0) + 1);
          }
          if (status === 409) notifyConcurrentModification();
          if (isGoneError(status, item.action)) {
            // 404 на delete — объект уже удалён, цель достигнута: задача уходит,
            // но это не «снято с учёта» (снимать нечего) и не успешная отправка.
            // 404 на update — объекта нет, повтор ничего не исправит: задача
            // снимается с учёта (dropped). Раньше ровно это застревало навсегда.
            // Локальные данные похода при этом НЕ стираются — снимаем только задачу.
            await syncQueue.remove(item.id);
            if (item.action !== 'delete') dropped++;
            continue;
          }
          // 401/403 и всё прочее: элемент НЕ теряется, причина — в lastError.
          // needsAuth помечает те, что ждут повторного входа/прав.
          await syncQueue.incrementRetry(item.id, describeFailure(status, err), isAuthError(status));
        }
      }
      // Пометки похода снимаются последними — когда известно, что у похода не
      // осталось недосланных правок состава.
      if (pendingMarks.size > 0) {
        const left = await syncQueue.getAll();
        for (const [tripId, markId] of pendingMarks) {
          const waiting = left.some((it) => it.entityType === 'composition'
            && !isCompositionTripMark(it) && (it.entityId.split('/')[0] ?? '') === tripId);
          if (!waiting) await syncQueue.remove(markId);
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
    if (!enabled || intervalMin <= 0) return;
    this.timer = setInterval(() => { void this.syncAll(); }, intervalMin * 60 * 1000);
  }

  /** Остановить автосинк (logout/тесты). */
  stopAutoSync(): void {
    if (this.timer != null) clearInterval(this.timer);
    this.timer = null;
    this.unsubscribers.forEach((u) => u());
    this.unsubscribers = [];
    this.started = false;
  }
}

export const syncManager = new SyncManager();
