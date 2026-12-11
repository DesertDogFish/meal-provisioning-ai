import { buildBoughtItems, getServerBought, syncServerBought } from '../api/checklist';
import { syncQueue } from '../sync/SyncQueue';
import {
  getServerActualQty,
  syncServerActualQty,
} from '../api/checklistActual';
import {
  applyServerActual,
  localActualMap,
  mapToRecord,
  mergeActualWithDetail,
  mergeBoughtWithDetail,
  serverActualMap,
  unionBought,
  withDisplayKeys,
} from '../sync/checklistMerge';
import { isVersionConflict } from '../sync/replay';
import { replayActualQty } from '../sync/replayChecklist';
import {
  checklistActualScope,
  checklistScope,
  clearBaseIfDrained,
  getBase,
  rememberBase,
} from '../sync/syncBase';
import { appendJournal, dropDetail, stuckDetail } from '../sync/syncJournal';
// k1648: WAL последнего клика «куплено» в localStorage (синхронная durable-запись).
// Dexie остаётся источником правды; WAL живёт до первого успешного реплея.
import { clearBoughtWal, clearBoughtWalAfterReplay, forgetBoughtPersist, trackBoughtPersist, writeBoughtWal } from '../offline/boughtWal';
// Задача offline-storage-unify (подзадача 7): владелец «взято»/факта — Dexie.
// Чтение идёт из синхронного кэша (чтобы не переписывать 60 вызовов на async),
// запись — в базу. localStorage в этом пути больше не участвует.
import {
  loadActualQtyCached,
  loadBoughtCached,
  replaceActualQtyCached,
  setBoughtCached,
  isDirtyCached,
  setDirtyCached,
} from '../repositories/ChecklistStore';
export interface ActualPriceDraft {
  price: number;
  total: number;
  qty?: number | null;
  neededAt?: number | null;
}
export interface TripSubstitution {
  recipeId: string;
  fromIngredientId: string;
  toIngredientId: string;
  amountPerServing: number; // количество замещаемого ингредиента на порцию
  ratio: number;            // коэффициент пересчёта количества (кол-во to = from * ratio)
  comment?: string;
}
const PRICES_KEY = (tripId: string) => `trip-actual-prices-${tripId}`;
const EXCLUDED_KEY = (tripId: string) => `trip-shopping-excluded-${tripId}`;
const SUBST_KEY = (tripId: string) => `trip-substitutions-${tripId}`;
export const BOUGHT_SYNC_SOFT_TIMEOUT_MS = 1500;
export interface ChecklistActual {
  amount: number;
  unit: string;
  neededAt?: number | null;
}
export { factIsFresh, neededStamp } from '../sync/checklistMerge';
/**
 * k1718: событие смены этапа похода. Экспортируется, чтобы счётчик «ждёт» и
 * экран синхронизации могли подписаться без нового кода в этом файле (R8:
 * tripStaging на пределе 500 строк).
 */
export const STAGE_EVENT = 'provision-trip-stage-changed';
type StageKind = 'prices' | 'excluded' | 'subs' | 'bought' | 'qty';
function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}
function notify(tripId: string, kind: StageKind) {
  window.dispatchEvent(new CustomEvent(STAGE_EVENT, { detail: { tripId, kind } }));
}
export function loadActualPrices(tripId: string): Record<string, ActualPriceDraft> {
  const raw = readJson<Record<string, ActualPriceDraft>>(PRICES_KEY(tripId), {});
  return typeof raw === 'object' && raw !== null ? raw : {};
}
export function saveActualPrice(tripId: string, ingredientId: string, draft: ActualPriceDraft | null) {
  const cur = loadActualPrices(tripId);
  if (draft == null) delete cur[ingredientId];
  else cur[ingredientId] = draft;
  writeJson(PRICES_KEY(tripId), cur);
  notify(tripId, 'prices');
}
export function loadExcluded(tripId: string): Set<string> {
  const raw = readJson<unknown>(EXCLUDED_KEY(tripId), []);
  return Array.isArray(raw)
    ? new Set(raw.filter((x): x is string => typeof x === 'string'))
    : new Set();
}
export function setExcluded(tripId: string, next: Set<string>) {
  writeJson(EXCLUDED_KEY(tripId), [...next]);
  notify(tripId, 'excluded');
}
export function loadSubstitutions(tripId: string): TripSubstitution[] {
  const raw = readJson<unknown>(SUBST_KEY(tripId), []);
  return Array.isArray(raw) ? (raw as TripSubstitution[]) : [];
}
export function saveRecipeSubstitutions(tripId: string, recipeId: string, subs: TripSubstitution[]) {
  const cur = loadSubstitutions(tripId).filter(s => s.recipeId !== recipeId);
  writeJson(SUBST_KEY(tripId), [...cur, ...subs]);
  notify(tripId, 'subs');
}
// Задача offline-storage-unify (подзадача 7): флаг «не дослано» больше не живёт
// в localStorage — единственный владелец Dexie (через ChecklistStore/DirtyFlags).
// В памяти он остаётся, потому что читается синхронно из UI.
function isBoughtDirty(tripId: string): boolean {
  // память — быстрый путь; Dexie-зеркало поднято гидратацией после перезагрузки
  return isDirtyCached(tripId, 'bought');
}
function markBoughtDirty(tripId: string) {
  return setDirtyCached(tripId, 'bought', true);
}
function clearBoughtDirty(tripId: string) {
  setDirtyCached(tripId, 'bought', false);
}
const boughtMutationSeq = new Map<string, number>();
const boughtSeq = (tripId: string) => boughtMutationSeq.get(tripId) ?? 0;
const boughtPutQueue = new Map<string, Promise<boolean>>();
const boughtPutLatestSeq = new Map<string, number>();
let boughtPutSeqCounter = 0;
async function queueBoughtFallback(tripId: string, keys: string[]): Promise<void> {
  const { items } = buildBoughtItems(keys);
  // Пустой набор — тоже значимая замена (сняли последнюю галочку): очередь
  // должна дослать PUT с items: [], иначе после сети сервер останется с отметкой.
  const pending = await syncQueue.pendingFor('checklist', tripId);
  for (const item of pending) await syncQueue.remove(item.id);
  await syncQueue.enqueue({
    entityType: 'checklist', entityId: tripId, action: 'update', payload: { items },
  });
}
async function clearBoughtFallback(tripId: string): Promise<void> {
  const pending = await syncQueue.pendingFor('checklist', tripId);
  for (const item of pending) await syncQueue.remove(item.id);
}

const REMOVED_KEY = (tripId: string) => `trip-bought-removed-${tripId}`;
function loadRemoved(tripId: string): Set<string> {
  try { const raw = localStorage.getItem(REMOVED_KEY(tripId)); return new Set(raw ? JSON.parse(raw) as string[] : []); } catch { return new Set(); }
}
function saveRemoved(tripId: string, keys: Set<string>): void {
  try {
    if (keys.size === 0) localStorage.removeItem(REMOVED_KEY(tripId));
    else localStorage.setItem(REMOVED_KEY(tripId), JSON.stringify([...keys]));
  } catch { /* приватный режим — tombstone потеряется, но очередь останется */ }
}
function clearRemoved(tripId: string): void {
  try { localStorage.removeItem(REMOVED_KEY(tripId)); } catch { /* no-op */ }
}
function enqueueBoughtPut(tripId: string, keys: string[], detail?: string): Promise<boolean> {
  const seq = ++boughtPutSeqCounter;
  boughtPutLatestSeq.set(tripId, seq);
  stageSyncTrips.add(tripId);
  bindStageLifecycleFlush();
  const scope = checklistScope(tripId);
  const prev = boughtPutQueue.get(tripId);
  // offline-replay-impl (4б): новый Idempotency-Key на КАЖДУЮ попытку —
  // тело зависит от текущего сервера, кэш ответа по старому ключу нельзя
  // переиспользовать.
  const attempt = () => syncServerBought(tripId, keys, { idempotencyKey: crypto.randomUUID() })
    .catch(() => null)
    .then(async res => {
      if (!res) return false;
      if (res.rejected.length > 0) dropUnsendableBoughtKeys(tripId, res.rejected);
      if (!res.ok) {
        const conflict = isVersionConflict({ status: res.status, detail: res.detail });
        // 404 «поход удалён» и 409 «правка не применима» (EXCLUDED_FROM_SHOPPING)
        // повторять бессмысленно: снимаем с учёта и чистим базу.
        if (res.status === 404 || (res.status === 409 && !conflict)) {
          if (boughtPutLatestSeq.get(tripId) === seq) { clearBoughtDirty(tripId); clearBoughtWal(tripId); }
          await clearBoughtFallback(tripId).catch(() => {});
          await appendJournal('dropped', {
            entityType: 'checklist', entityId: tripId,
            detail: dropDetail({ status: res.status, detail: res.detail }),
          }).catch(() => {});
          await clearBaseIfDrained(scope).catch(() => false);
          return true;
        }
        // Сеть/5xx/401/403/конфликт версии: набор уходит в persistent-очередь,
        // где реплей повторит его со слиянием (до 3 попыток при конфликте).
        await queueBoughtFallback(tripId, keys).catch(() => {});
        await appendJournal('stuck', {
          entityType: 'checklist', entityId: tripId,
          detail: stuckDetail({ status: res.status, needsAuth: res.status === 401 || res.status === 403 }),
        }).catch(() => {});
        // dirty снимаем только если ВСЕ ключи неотправляемы (битые): иначе
        // пустой набор после снятия последней галочки считался бы доставленным
        // (B1) и повтор не произошёл бы.
        if (res.sent === 0 && res.rejected.length > 0 && loadBought(tripId).size === 0
            && boughtPutLatestSeq.get(tripId) === seq) {
          clearBoughtDirty(tripId);
        }
        return false;
      }
      await clearBoughtFallback(tripId).catch(() => {});
      clearRemoved(tripId);
      if (boughtPutLatestSeq.get(tripId) === seq) { clearBoughtDirty(tripId); void clearBoughtWalAfterReplay(tripId); }
      await appendJournal(detail ? 'merged' : 'sent', {
        entityType: 'checklist', entityId: tripId,
        detail: detail ?? 'отправлено на сервер',
      }).catch(() => {});
      // База «до первой правки» больше не нужна: иначе следующее слияние
      // примет старое серверное за «серверное сейчас».
      await clearBaseIfDrained(scope).catch(() => false);
      return true;
    });
  // k1648: первая попытка стартует СИНХРОННО в том же тике, что и клик:
  // убийство WebView в окне 0–10 мс оставляло отметку только в DOM. Порядок
  // правок по походу сохранён — при непустой очереди ждём предыдущую.
  const task = prev ? prev.catch(() => null).then(attempt) : attempt();
  boughtPutQueue.set(tripId, task);
  void task.then(() => {
    if (boughtPutQueue.get(tripId) === task) boughtPutQueue.delete(tripId);
  });
  return task;
}
function dropUnsendableBoughtKeys(tripId: string, rejected: string[]) {
  const cur = loadBought(tripId);
  const dropped: string[] = [];
  for (const key of rejected) if (cur.delete(key)) dropped.push(key);
  if (dropped.length === 0) return;
  console.warn(
    `[checklist-bought] dropped ${dropped.length} unsendable key(s) from local cache of trip ${tripId}:`,
    dropped.slice(0, 10),
  );
  setBoughtCached(tripId, cur);
  notify(tripId, 'bought');
}
export function forgetTripBoughtSyncState(tripId: string) {
  if (!boughtPutQueue.has(tripId)) {
    boughtMutationSeq.delete(tripId);
    boughtPutLatestSeq.delete(tripId);
    forgetBoughtPersist(tripId);
  }
}
export async function flushBoughtPuts(tripId: string): Promise<void> {
  for (let guard = 0; guard < 100; guard++) {
    const pending = boughtPutQueue.get(tripId);
    if (!pending) return;
    await pending.catch(() => false);
  }
}
/**
 * Ожидание не дольше timeoutMs: по таймауту И по ошибке — null (не бросает).
 * Экспортирована для единого загрузчика данных похода (utils/tripLoader, k332):
 * второй модуль таймаутов не заводим. Таймер не оставляет висящих таймаутов —
 * очищается в обоих исходах.
 */
export function withSoftTimeout<T>(p: Promise<T>, timeoutMs?: number): Promise<T | null> {
  if (!timeoutMs || timeoutMs <= 0) return p;
  return new Promise<T | null>(resolve => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    p.then(
      v => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(null); },
    );
  });
}
function writeBoughtIfChanged(tripId: string, next: Set<string>) {
  const cur = loadBought(tripId);
  if (cur.size === next.size && [...next].every(k => cur.has(k))) return;
  setBoughtCached(tripId, next);
  notify(tripId, 'bought');
}
export function loadBought(tripId: string): Set<string> {
  // Чтение из синхронного кэша: владелец — Dexie, но сигнатура прежняя (60 вызовов).
  return new Set(loadBoughtCached(tripId));
}
export function setBought(tripId: string, next: Set<string>) {
  const prev = loadBought(tripId);
  // offline-replay-impl (4б): первая офлайн-правка фиксирует базу слияния —
  // «как сервер выглядел до неё». Пока правка не дослана, база не сдвигается.
  if (!isBoughtDirty(tripId)) {
    void rememberBase(checklistScope(tripId), [...prev]).catch(() => false);
  }
  const removed = loadRemoved(tripId);
  for (const key of prev) if (!next.has(key)) removed.add(key);
  for (const key of next) removed.delete(key);
  saveRemoved(tripId, removed);
  // k1648: WAL пишется СИНХРОННО до обновления UI и до любых await. Если процесс
  // убьют в этом тике, при следующем старте hydrateChecklist поднимет набор из WAL.
  writeBoughtWal(tripId, next);
  const boughtPersisted = setBoughtCached(tripId, next);
  boughtMutationSeq.set(tripId, boughtSeq(tripId) + 1);
  trackBoughtPersist(tripId, Promise.all([boughtPersisted, markBoughtDirty(tripId)]).then(([a, b]) => a && b));
  bindStageLifecycleFlush();
  notify(tripId, 'bought');
  void enqueueBoughtPut(tripId, [...next]);
}
export interface RefreshBoughtOptions {
  timeoutMs?: number;
}
const boughtRefreshInFlight = new Map<string, Promise<Set<string>>>();
export function refreshBoughtFromServer(
  tripId: string,
  opts: RefreshBoughtOptions = {},
): Promise<Set<string>> {
  const timeoutMs = opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : BOUGHT_SYNC_SOFT_TIMEOUT_MS;
  const soft = (p: Promise<Set<string>>) =>
    withSoftTimeout(p, timeoutMs).then(v => (v ?? loadBought(tripId)));
  const running = boughtRefreshInFlight.get(tripId);
  if (running) return soft(running);
  const task = runBoughtRefresh(tripId, { ...opts, timeoutMs }).finally(() => {
    if (boughtRefreshInFlight.get(tripId) === task) boughtRefreshInFlight.delete(tripId);
  });
  boughtRefreshInFlight.set(tripId, task);
  return soft(task);
}
async function runBoughtRefresh(
  tripId: string,
  opts: RefreshBoughtOptions,
): Promise<Set<string>> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const seqAtStart = boughtSeq(tripId);
    const serverKeys = await withSoftTimeout(getServerBought(tripId), opts.timeoutMs);
    if (serverKeys === null) return loadBought(tripId); // недоступен — кэш не трогаем
    if (boughtSeq(tripId) !== seqAtStart) continue;     // клик во время GET — снимок устарел
    if (!isBoughtDirty(tripId)) {
      // Чистое состояние: серверный набор и есть будущая база слияния
      // («до первой правки»). Старую базу сбрасываем — она от прошлого цикла.
      const scope = checklistScope(tripId);
      await clearBaseIfDrained(scope).catch(() => false);
      await rememberBase(scope, serverKeys).catch(() => false);
      const server = new Set(serverKeys);
      writeBoughtIfChanged(tripId, server);
      return server;
    }
    // Dirty: 3-way вместо «наложить весь локальный набор». Иначе серверное
    // удаление воскресало, а чужая отметка затиралась локальным снимком.
    const local = [...loadBought(tripId)];
    const scope = checklistScope(tripId);
    const base = await getBase(scope).catch(() => null);
    let merged: string[];
    let detail: string | undefined;
    if (base != null) {
      const outcome = mergeBoughtWithDetail(base.data as string[], local, serverKeys);
      merged = outcome.value;
      detail = outcome.merged ? outcome.detail : undefined;
    } else {
      // Базы нет (кэш чистили): фиксируем сервер как базу и честно пишем это
      // в журнал; старый tombstone-набор остаётся последней защитой от воскрешения.
      await rememberBase(scope, serverKeys).catch(() => false);
      merged = unionBought(serverKeys, local, loadRemoved(tripId));
      await appendJournal('stuck', {
        entityType: 'checklist', entityId: tripId,
        detail: 'базы слияния нет — отметки отправлены как есть, чужие правки могли быть перезаписаны',
      }).catch(() => {});
    }
    writeBoughtIfChanged(tripId, new Set(merged));
    await enqueueBoughtPut(tripId, merged, detail);
    return loadBought(tripId);
  }
  return loadBought(tripId);
}
const actualQtyPutQueue = new Map<string, Promise<boolean>>();
const actualQtyLatestSeq = new Map<string, number>();
let actualQtySeqCounter = 0;
function isActualQtyDirty(tripId: string): boolean {
  return isDirtyCached(tripId, 'actualQty');
}
function markActualQtyDirty(tripId: string) {
  setDirtyCached(tripId, 'actualQty', true);
}
function clearActualQtyDirty(tripId: string) {
  setDirtyCached(tripId, 'actualQty', false);
}
const stageSyncTrips = new Set<string>();
function enqueueActualQtyPut(tripId: string, map: Record<string, ChecklistActual>): Promise<boolean> {
  const seq = ++actualQtySeqCounter;
  actualQtyLatestSeq.set(tripId, seq);
  stageSyncTrips.add(tripId);
  bindStageLifecycleFlush();
  const scope = checklistActualScope(tripId);
  const prev = actualQtyPutQueue.get(tripId) ?? Promise.resolve(true);
  const task = prev
    .catch(() => null)
    // новый Idempotency-Key на каждую попытку (см. «взято»)
    .then(() => syncServerActualQty(tripId, map, { idempotencyKey: crypto.randomUUID() }))
    .catch(() => null)
    .then(async res => {
      if (!res) return false;
      if (res.rejected.length > 0) dropUnsendableActualKeys(tripId, res.rejected);
      if (!res.ok) {
        const conflict = isVersionConflict({ status: res.status, detail: res.detail });
        if (conflict) {
          // Конфликт версии: перечитываем, сливаем и повторяем до 3 раз.
          const outcome = await replayActualQty(tripId);
          return outcome.status !== 'stuck';
        }
        if (res.status === 404 || res.status === 409) {
          if (actualQtyLatestSeq.get(tripId) === seq) clearActualQtyDirty(tripId);
          await appendJournal('dropped', {
            entityType: 'checklistActual', entityId: tripId,
            detail: dropDetail({ status: res.status, detail: res.detail }),
          }).catch(() => {});
          await clearBaseIfDrained(scope).catch(() => false);
          return true;
        }
        await appendJournal('stuck', {
          entityType: 'checklistActual', entityId: tripId,
          detail: stuckDetail({ status: res.status, needsAuth: res.status === 401 || res.status === 403 }),
        }).catch(() => {});
        return false;
      }
      if (actualQtyLatestSeq.get(tripId) === seq) clearActualQtyDirty(tripId);
      await appendJournal('sent', {
        entityType: 'checklistActual', entityId: tripId, detail: 'отправлено на сервер',
      }).catch(() => {});
      await clearBaseIfDrained(scope).catch(() => false);
      return true;
    });
  actualQtyPutQueue.set(tripId, task);
  void task.then(() => {
    if (actualQtyPutQueue.get(tripId) === task) actualQtyPutQueue.delete(tripId);
  });
  return task;
}
function dropUnsendableActualKeys(tripId: string, rejected: string[]) {
  const cur = loadActualQty(tripId);
  const dropped: string[] = [];
  for (const key of rejected) if (cur[key]) { delete cur[key]; dropped.push(key); }
  if (dropped.length === 0) return;
  console.warn(
    `[checklist-actual-qty] dropped ${dropped.length} unsendable key(s) from local cache of trip ${tripId}:`,
    dropped.slice(0, 10),
  );
  replaceActualQtyCached(tripId, cur);
  notify(tripId, 'qty');
}
function writeActualQtyIfChanged(tripId: string, next: Record<string, ChecklistActual>) {
  const cur = loadActualQty(tripId);
  const same = Object.keys(cur).length === Object.keys(next).length
    && Object.entries(next).every(([k, v]) => cur[k] && cur[k].amount === v.amount && cur[k].unit === v.unit);
  if (same) return;
  replaceActualQtyCached(tripId, next);
  notify(tripId, 'qty');
}
export async function refreshActualQtyFromServer(
  tripId: string,
  opts: { timeoutMs?: number } = {},
): Promise<Record<string, ChecklistActual>> {
  const timeoutMs = opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : BOUGHT_SYNC_SOFT_TIMEOUT_MS;
  stageSyncTrips.add(tripId);
  bindStageLifecycleFlush();
  const server = await withSoftTimeout(getServerActualQty(tripId), timeoutMs);
  if (server === null) return loadActualQty(tripId); // недоступен — кэш не трогаем
  const scope = checklistActualScope(tripId);
  if (isActualQtyDirty(tripId)) {
    // 3-way: моя правка побеждает, чужой серверный ключ без моей правки живёт,
    // моё удаление не воскресает. Сравнение количеств/единиц — checklistMerge.
    const local = loadActualQty(tripId);
    const base = await getBase(scope).catch(() => null);
    let merged = local;
    if (base != null) {
      const outcome = mergeActualWithDetail(
        localActualMap(base.data as Record<string, ChecklistActual>),
        localActualMap(local),
        serverActualMap(server),
      );
      merged = withDisplayKeys(local, outcome.value);
      writeActualQtyIfChanged(tripId, merged);
    } else {
      await rememberBase(scope, mapToRecord(serverActualMap(server))).catch(() => false);
      await appendJournal('stuck', {
        entityType: 'checklistActual', entityId: tripId,
        detail: 'базы слияния нет — факт отправлен как есть, чужие правки могли быть перезаписаны',
      }).catch(() => {});
    }
    await enqueueActualQtyPut(tripId, merged);
    return loadActualQty(tripId);
  }
  // Чисто: серверный набор = база следующего слияния, затем он же в кэш.
  await clearBaseIfDrained(scope).catch(() => false);
  await rememberBase(scope, mapToRecord(serverActualMap(server))).catch(() => false);
  const next = applyServerActual(server, loadActualQty(tripId));
  writeActualQtyIfChanged(tripId, next);
  return loadActualQty(tripId);
}
export function forgetTripActualQtySyncState(tripId: string) {
  if (!actualQtyPutQueue.has(tripId)) {
    actualQtyLatestSeq.delete(tripId);
  }
}
export async function flushActualQtyPuts(tripId: string): Promise<void> {
  for (let guard = 0; guard < 100; guard++) {
    const pending = actualQtyPutQueue.get(tripId);
    if (!pending) return;
    await pending.catch(() => false);
  }
}
let stageLifecycleFlushBound = false;
/**
 * k1648: досылка на online/pagehide/hidden. Флаш стартует в том же тике, что и
 * событие, но асинхронен (IndexedDB/PUT) — это последний шанс, а не гарантия.
 */
function bindStageLifecycleFlush() {
  if (stageLifecycleFlushBound || typeof window === 'undefined') return;
  stageLifecycleFlushBound = true;
  const flush = () => { void flushPendingStageWrites(); };
  for (const event of ['online', 'pagehide']) window.addEventListener(event, flush);
  const onHidden = () => { if (document.visibilityState === 'hidden') flush(); };
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onHidden);
}
export async function flushPendingStageWrites(): Promise<void> {
  for (const tripId of [...stageSyncTrips]) {
    // Если набор уже стоит в очереди синка, досылает ОНА (со слиянием и
    // повторами). Прямой PUT рядом дал бы второй запрос и конфликт версии.
    const queued = await syncQueue.pendingFor('checklist', tripId).catch(() => []);
    if (isBoughtDirty(tripId) && queued.length === 0) await enqueueBoughtPut(tripId, [...loadBought(tripId)]);
    if (isActualQtyDirty(tripId)) await enqueueActualQtyPut(tripId, loadActualQty(tripId));
  }
}
export function loadActualQty(tripId: string): Record<string, ChecklistActual> {
  // Задача offline-storage-unify (подзадача 7): владелец — Dexie, чтение из
  // синхронного кэша (см. ChecklistStore), чтобы не переписывать 60 вызовов.
  return loadActualQtyCached(tripId);
}
export function setActualQty(tripId: string, ingredientId: string, value: ChecklistActual | null) {
  const cur = loadActualQty(tripId);
  // offline-replay-impl (4б): база факта фиксируется до первой офлайн-правки.
  if (!isActualQtyDirty(tripId)) {
    void rememberBase(checklistActualScope(tripId), mapToRecord(localActualMap(cur))).catch(() => false);
  }
  if (value == null || !(value.amount > 0) || !value.unit) delete cur[ingredientId];
  else cur[ingredientId] = value;
  replaceActualQtyCached(tripId, cur);
  notify(tripId, 'qty');
  markActualQtyDirty(tripId);
  bindStageLifecycleFlush();
  void enqueueActualQtyPut(tripId, cur);
}
export function onTripStageChange(tripId: string, handler: () => void): () => void {
  const local = (e: Event) => {
    const detail = (e as CustomEvent<{ tripId: string }>).detail;
    if (detail?.tripId === tripId) handler();
  };
  const storage = (e: StorageEvent) => {
    // Задача offline-storage-unify: «взято» и факт больше не в localStorage,
    // поэтому их ключей здесь нет — остались цены/исключения/замены.
    const keys = [PRICES_KEY(tripId), EXCLUDED_KEY(tripId), SUBST_KEY(tripId)];
    if (e.key && keys.includes(e.key)) handler();
  };
  window.addEventListener(STAGE_EVENT, local);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(STAGE_EVENT, local);
    window.removeEventListener('storage', storage);
  };
}
