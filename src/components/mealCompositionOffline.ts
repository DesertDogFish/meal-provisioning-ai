import { db } from '../db/indexedDb';
import { syncQueue } from '../sync/SyncQueue';
import {
  COMPOSITION_OFFLINE_MEAL,
  compositionOfflineEntityId,
} from '../sync/SyncManager';
import { mergeComposition } from '../sync/mergePolicy';
import { compositionScope, getBase, rememberBase } from '../sync/syncBase';
import type {
  CompositionItem,
  CompositionPutRequest,
  CompositionResponse,
} from '../api/client';
import { toApiError } from '../utils/apiError';
import { findPriceForDate } from '../utils/calculations';
import type { Price } from '../types/tripDetail';
import {
  desiredRows,
  desiredSubstitutions,
  scaleKcal,
  scaleWeight,
} from '../sync/compositionDesired';

/**
 * k388 (05.12.2026): состав приёма без сети — не терять ввод, писать в ту же очередь.
 *
 * <b>Что было.</b> `useMealCompositionModal` на неотвечающем сервере висел в
 * «Загрузка…» (у fetch нет своего лимита), а `putMealComposition` офлайн просто
 * бросал: правка жила только в стейте модули и умирала при закрытии — ни в
 * очередь, ни на сервер.
 *
 * <b>Канал записи — прежний.</b> Тот же `PUT /trips/{t}/meals/{m}/composition` с
 * тем же телом (`CompositionPutRequest`), но через `syncQueue` — единственный
 * канал офлайн-записи (см. SyncQueue.ts). Элемент очереди: entityType
 * `composition`, entityId `{tripId}/{mealId}`, payload — тело PUT. Досылает
 * существующий `SyncManager` (адрес — в его `SYNC_ROUTES`).
 *
 * <b>Склейка правок приёма.</b> PUT composition — полный ЖЕЛАЕМЫЙ состав
 * (атомарный диф-коммит), а не инкремент. Пять правок подряд без сети — пять
 * снимков одного и того же; дослать нужно только последний, иначе старый
 * снимок откатил бы новый. Повторная правка того же приёма заменяет элемент.
 *
 * <b>Пометка на ПОХОД, а не на приём.</b> Ответ composition считает ВСЕ правки
 * похода: правка соседнего приёма офлайн меняет цифры и здесь. Если сервер жив,
 * он вернёт снимок БЕЗ этой правки — и она тихо откатилась бы в UI, хотя
 * досылка в очереди. Поэтому, пока у похода есть недосланные правки состава,
 * ответ сервера сливается с локальными правками по ключам (`mergeComposition`,
 * то же ядро, что у реплея): мои ключи побеждают, чужие правки и серверные
 * удаления сохраняются.
 *
 * Снимок живёт в Dexie: переживает перезагрузку страницы и закрытие модули.
 */

/** Снимок состава похода; индекс `{tripId}/*` — ответ похода «после правок». */
type CompositionSnapshot = Record<string, CompositionResponse>;

const snapKey = (tripId: string, mealId: string) => `${tripId}/${mealId}`;

/**
 * Сколько ждать сервер в офлайн-ветке записи. Экспортирована: тест ставит её
 * меньше без таймаутов реального времени.
 */
export const COMPOSITION_WRITE_TIMEOUT_MS = 8000;

async function readCache(tripId: string): Promise<CompositionSnapshot> {
  try {
    const row = await db.compositionCache.get(tripId);
    return (row?.snapshot as CompositionSnapshot | undefined) ?? {};
  } catch {
    return {}; // IndexedDB недоступна (приватный режим) — работаем без снимка
  }
}

async function writeCache(tripId: string, snapshot: CompositionSnapshot): Promise<void> {
  try {
    await db.compositionCache.put({ tripId, snapshot: { ...snapshot } });
  } catch {
    /* Dexie недоступна: правка уже в очереди, UI живёт в памяти */
  }
}

function touch(tripId: string) {
  try {
    window.dispatchEvent(new CustomEvent('provision-composition-changed', { detail: { tripId } }));
  } catch {
    /* не в браузере — молча */
  }
}

/** Запомнить снимок приёма (серверный ответ или локальная правка). */
export async function rememberComposition(
  tripId: string,
  mealId: string,
  response: CompositionResponse,
): Promise<void> {
  const snapshot = await readCache(tripId);
  await writeCache(tripId, {
    ...snapshot,
    [snapKey(tripId, mealId)]: response,
    [COMPOSITION_OFFLINE_MEAL]: snapshot[COMPOSITION_OFFLINE_MEAL] ?? response,
  });
}

/** Запомненный снимок похода. */
export async function loadCompositionSnapshotMap(tripId: string): Promise<CompositionSnapshot> {
  return readCache(tripId);
}

/** Снимок одного приёма, если он был запомнен. */
export async function loadCompositionSnapshot(
  tripId: string,
  mealId: string,
): Promise<CompositionResponse | null> {
  return (await readCache(tripId))[snapKey(tripId, mealId)] ?? null;
}

/**
 * Есть ли у похода недосланные правки состава.
 *
 * Источник истины — очередь, а не снимок: правка попадает в очередь ИМЕННО
 * как офлайн-запись, и только она решает, дослан ли состав.
 */
export async function hasPendingComposition(tripId: string): Promise<boolean> {
  try {
    const all = await syncQueue.getAll();
    return all.some((it) => it.entityType === 'composition' && it.entityId.split('/')[0] === tripId);
  } catch {
    return false;
  }
}

/**
 * k581: план-стоимость строк по прайсам похода — формула сервера
 * (MealCompositionService: qty × цена на дату дня приёма, CompositionCalculator.costOf).
 * Цена — на дату приёма (не на конец похода, как в закупке), берётся последняя
 * с effectiveFrom ≤ даты; qty ≤ 0 или строки без цены в сумму не входят.
 * `covered` = все строки с ненулевым количеством имеют цену: только тогда сумма
 * равна серверной, иначе часть состава считается без цены.
 */
export function planCostOf(
  rows: CompositionItem[],
  prices: Price[],
  dayDate: string,
): { plannedCost: number; covered: boolean } {
  if (!prices.length) return { plannedCost: 0, covered: false };
  let plannedCost = 0;
  let covered = true;
  for (const r of rows) {
    const qty = Number(r.effectiveAmount ?? 0);
    if (!(qty > 0)) continue;
    const own = prices.filter((p) => String(p.ingredientId) === String(r.ingredientId));
    const price = findPriceForDate(own as never, dayDate)?.pricePerUnit;
    if (price == null) { covered = false; continue; }
    plannedCost += qty * Number(price);
  }
  return { plannedCost: Math.round(plannedCost * 100) / 100, covered };
}

function totalsOf(rows: CompositionItem[]): CompositionResponse['totals'] {
  let kcal = 0;
  let weightGrams = 0;
  for (const r of rows) {
    kcal += Number(r.kcalTotal ?? 0);
    weightGrams += scaleWeight(r, Number(r.effectiveAmount ?? 0));
  }
  return { kcal: Math.round(kcal), weightGrams, plannedCost: 0 };
}

/**
 * Последнее недосланное тело PUT этого приёма. Очередь хранит полный желаемый
 * набор, и именно из него реплей строит `local` при слиянии — UI обязан считать
 * так же, иначе покажет не то, что уедет.
 */
async function pendingCompositionBody(
  tripId: string,
  mealId: string,
): Promise<CompositionPutRequest | null> {
  try {
    const all = await syncQueue.getAll();
    const mine = all.filter((it) => it.entityType === 'composition' && it.entityId === `${tripId}/${mealId}`);
    const last = mine[mine.length - 1];
    if (!last) return null;
    const raw = last.payload as unknown as Partial<CompositionPutRequest>;
    if (!Array.isArray(raw.items)) return null;
    return {
      items: raw.items,
      substitutions: Array.isArray(raw.substitutions) ? raw.substitutions : [],
    };
  } catch {
    return null;
  }
}

/**
 * Ответ в том виде, в каком его увидят после слияния: строки/замены строятся из
 * слитого тела поверх серверного снимка. Так «что вижу» = «что уедет», включая
 * локально добавленные строки, которых на сервере ещё нет.
 */
function withMergedBody(
  server: CompositionResponse,
  body: CompositionPutRequest,
  local: CompositionResponse,
  prices?: Price[],
): CompositionResponse {
  const serverIds = new Set((server.items ?? []).map((it) => String(it.ingredientId)));
  const localOnly = (local.items ?? []).filter((it) => !serverIds.has(String(it.ingredientId)));
  const items = desiredRows([...(server.items ?? []), ...localOnly], body);
  const serverSubIds = new Set((server.substitutions ?? []).map((s) => String(s.fromIngredientId)));
  const localSubs = (local.substitutions ?? []).filter((s) => !serverSubIds.has(String(s.fromIngredientId)));
  const substitutions = desiredSubstitutions([...(server.substitutions ?? []), ...localSubs], body);
  const plan = prices?.length ? planCostOf(items, prices, server.dayDate) : null;
  return {
    ...server,
    items,
    substitutions,
    planUnknown: plan ? !plan.covered : server.planUnknown,
    totals: {
      ...server.totals,
      ...totalsOf(items),
      plannedCost: plan && plan.covered ? plan.plannedCost : server.totals.plannedCost,
    },
  };
}

/**
 * Ответ сервера с учётом запомненного снимка похода.
 *
 * `merged` = есть недосланные правки похода и локальный снимок приёма: тогда
 * показывается результат того же слияния по ключам (`mergeComposition`), что
 * выполнит реплей, а не наложение всего локального снимка на сервер. Разница
 * видна на удалении: сервер удалил позицию, локально её не трогали — она больше
 * не «воскресает» в UI (наложение возвращало её, потому что брало локальное
 * значение для каждого серверного ключа).
 *
 * На чистом объекте (правок нет) серверный ответ фиксируется как база слияния:
 * первая будущая правка не сдвинет её, и реплей будет знать, что именно он менял.
 */
export async function composeCompositionResponse(
  tripId: string,
  mealId: string,
  server: CompositionResponse,
  /** k581: прайсы похода — для локального пересчёта плана поверх ответа сервера. */
  prices?: Price[],
): Promise<{ response: CompositionResponse; merged: boolean }> {
  const snapshot = await readCache(tripId);
  const local = snapshot[snapKey(tripId, mealId)];
  const merged = Boolean(local) && (await hasPendingComposition(tripId));
  const scope = compositionScope(tripId, mealId);

  let response = server;
  if (!merged) {
    // Чистый объект: серверный ответ и есть база «до первой правки».
    await rememberBase(scope, server).catch(() => false);
  } else if (local) {
    const baseRow = await getBase(scope);
    // Базы нет (кэш чистили) — берём текущий сервер и фиксируем его (как в
    // replayChecklist): чужие удаления не воскреснут, а следующая попытка не
    // останется совсем без базы.
    if (baseRow == null) await rememberBase(scope, server).catch(() => false);
    const base = (baseRow?.data as CompositionResponse | undefined) ?? server;
    const pendingBody = await pendingCompositionBody(tripId, mealId);
    const localSide = pendingBody
      ? {
        items: desiredRows(base.items ?? [], pendingBody),
        substitutions: desiredSubstitutions(base.substitutions ?? [], pendingBody),
      }
      : { items: local.items ?? [], substitutions: local.substitutions ?? [] };
    const merge = mergeComposition(
      { items: base.items ?? [], substitutions: base.substitutions ?? [] },
      localSide,
      { items: server.items ?? [], substitutions: server.substitutions ?? [] },
    );
    response = withMergedBody(server, merge.body, local, prices);
  }

  await writeCache(tripId, {
    ...snapshot,
    [COMPOSITION_OFFLINE_MEAL]: merged ? (snapshot[COMPOSITION_OFFLINE_MEAL] ?? response) : response,
    [snapKey(tripId, mealId)]: response,
  });
  return { response, merged };
}

/**
 * Снимок похода «после правок» — то, что модуль покажет беспамятным и что
 * досылка вернёт с сервера. `before` — снимок приёма ДО правки.
 */
export async function applyLocalComposition(args: {
  tripId: string;
  mealId: string;
  body: CompositionPutRequest;
  before: CompositionResponse;
  /** k581: прайсы похода — по ним план пересчитывается; нет — план «с сервера». */
  prices?: Price[];
}): Promise<CompositionResponse> {
  const { tripId, mealId, body, before, prices } = args;
  const snapshot = await readCache(tripId);
  const base = snapshot[COMPOSITION_OFFLINE_MEAL] ?? before;
  // Строки, «удалённые» из состава (их нет в PUT), уходят: сервер трактует
  // отсутствие как удаление (keepExtra-семантика §4.2).
  const wanted = new Set(body.items.map((it) => String(it.ingredientId)));
  const rows = desiredRows(base.items.filter((it) => wanted.has(String(it.ingredientId))), body);
  const nextRows = applySubstitutes(rows, body, before);
  // k581: у офлайн-снимка нет прайсов по определению — план остаётся последним
  // серверным (стоимость строк считает сервер по цене дня приёма).
  const plan = prices?.length ? planCostOf(nextRows, prices, base.dayDate) : null;
  const next: CompositionResponse = {
    ...base,
    mealId,
    items: nextRows,
    substitutions: desiredSubstitutions(base.substitutions ?? [], body),
    planUnknown: plan ? !plan.covered : true,
    totals: {
      ...totalsOf(nextRows),
      plannedCost: plan && plan.covered ? plan.plannedCost : before.totals.plannedCost,
    },
  };
  await writeCache(tripId, {
    ...snapshot,
    [COMPOSITION_OFFLINE_MEAL]: next,
    [snapKey(tripId, mealId)]: next,
  });
  return next;
}

/** Строки-получатели замен: `substitutedFrom` и кол-во from × ratio. */
function applySubstitutes(
  rows: CompositionItem[],
  body: CompositionPutRequest,
  before: CompositionResponse,
): CompositionItem[] {
  if (!body.substitutions.length) return rows;
  const byId = new Map(rows.map((r) => [String(r.ingredientId), r]));
  const out = rows.map((r) => ({ ...r }));
  for (const s of body.substitutions) {
    const from = byId.get(String(s.fromIngredientId));
    const to = byId.get(String(s.toIngredientId));
    if (!from || !to) continue;
    const idx = out.findIndex((r) => String(r.ingredientId) === String(s.toIngredientId));
    const amount = Number(from.effectiveAmount ?? 0) * Number(s.ratio ?? 1);
    if (idx >= 0) {
      out[idx] = {
        ...out[idx],
        state: 'EXTRA',
        effectiveAmount: amount,
        ratio: null,
        substitutedFrom: from.name,
        kcalTotal: scaleKcal(out[idx], amount),
      };
    }
    void before;
  }
  return out;
}

/**
 * Поставить правку состава в очередь (единственный канал офлайн-записи).
 *
 * Снимок `local` записывается сюда же: он станет ответом UI, и он же —
 * «что должно быть на сервере» для этого приёма.
 */
export async function enqueueCompositionWrite(args: {
  tripId: string;
  mealId: string;
  body: CompositionPutRequest;
  local: CompositionResponse;
  /** Снимок ДО правки: он станет базой слияния, если базы ещё нет. */
  before?: CompositionResponse;
}): Promise<void> {
  const { tripId, mealId, body, local, before } = args;
  const entityId = `${tripId}/${mealId}`;
  const markId = compositionOfflineEntityId(tripId);

  // База фиксируется первой правкой (вторая её уже не сдвинет): реплею нужно
  // знать, как сервер выглядел ДО неё, иначе он откатит чужие изменения.
  if (before) {
    await rememberBase(compositionScope(tripId, mealId), before).catch(() => false);
  }

  const existing = await syncQueue.getAll();
  // Склейка правок НЕ удаляет старые элементы: у новых записей метка времени
  // больше, и SyncManager, дойдя до более нового снимка того же приёма, сам
  // выкидывает устаревший (это здесь не удалось бы: после clear() новая
  // запись встала бы на место удалённой, перед пометкой похода).
  if (!existing.some((it) => it.entityType === 'composition' && it.entityId === markId)) {
    // Пометка ставится ПЕРВОЙ: SyncManager проходит очередь по порядку и решает
    // «остались ли ещё правки похода», когда ДО неё дошёл. Первой она видит
    // все недосланные правки (отправленные в этом же прогоне уже вычтены) и
    // снимается только если их нет; последней она видела бы хвост очереди и
    // снялась бы сразу, даже если правка соседнего приёма сорвалась.
    await syncQueue.enqueue({
      entityType: 'composition',
      entityId: markId,
      action: 'update',
      payload: { offline: true, tripId },
    });
  }
  await syncQueue.enqueue({
    entityType: 'composition',
    entityId,
    action: 'update',
    payload: body as unknown as Record<string, unknown>,
  });

  const snapshot = await readCache(tripId);
  await writeCache(tripId, {
    ...snapshot,
    [COMPOSITION_OFFLINE_MEAL]: snapshot[COMPOSITION_OFFLINE_MEAL] ?? local,
    [snapKey(tripId, mealId)]: local,
  });
  touch(tripId);
}

/** Забыть снимок похода (выход/удаление похода). */
export async function forgetComposition(tripId: string): Promise<void> {
  try { await db.compositionCache.delete(tripId); } catch { /* см. выше */ }
}

/**
 * Ошибка — «сети нет», а не «сервер ответил ошибкой».
 *
 * У `fetch` это `TypeError` без статуса (`Failed to fetch`, `NetworkError`,
 * `Load failed`). Сужаем до этих трёх текстов: иначе любая TypeError в разборе
 * ответа отправила бы в очередь правку, которую сервер отверг бы снова.
 */
const NETWORK_HINTS = /failed to fetch|networkerror|network error|load failed|err_internet|net::/i;

/** Сервер не успел ответить в отведённое время — для вызывающего это «нет связи». */
export class CompositionTimeoutError extends Error {
  constructor(message = 'Сервер не ответил вовремя') {
    super(message);
    this.name = 'CompositionTimeoutError';
  }
}

/**
 * Куда писать правку состава: напрямую на сервер или в очередь синка (k1651).
 *
 * Прямой PUT безопасен ТОЛЬКО на свежем онлайн-снимке без недосланных правок.
 * Если модуль открылся офлайн (`offline`) или у похода уже есть недосланные правки
 * (`pending`), тело построено от устаревшей базы — прямой PUT затрёт чужие
 * онлайн-правки. Тогда тем же телом пишем в очередь, а реплей при досылке сольёт
 * по ключам.
 *
 * Вынесено из `useMealCompositionModal` (k1687): это правило без состояния —
 * проверяется тестом без рендера хука. Оркестрация (сеттеры React) осталась в хуке.
 */
export type SaveRoute = 'direct' | 'offline' | 'pending';

export function decideSaveRoute(args: {
  /** Модуль открыт на офлайн-снимке: серверное состояние неизвестно. */
  offline: boolean;
  /** У похода есть недосланные правки состава. */
  pending: boolean;
}): SaveRoute {
  // Офлайн важнее: если снимок офлайновый, неважно, есть ли очередь — база устарела.
  if (args.offline) return 'offline';
  if (args.pending) return 'pending';
  return 'direct';
}

export function isOfflineLikeError(err: unknown): boolean {
  if (err instanceof CompositionTimeoutError) return true;
  if (toApiError(err).status != null) return false;
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  return NETWORK_HINTS.test(text);
}

/**
 * Ожидание не дольше `timeoutMs`; по таймауту и по сетевой ошибке — `null` (не
 * бросает). Ошибка сервера (со статусом) пробрасывается: её надо показать.
 */
export function withCompositionTimeout<T>(p: Promise<T>, timeoutMs: number): Promise<T | null> {
  if (typeof setTimeout !== 'function' || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return p;
  return new Promise<T | null>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, timeoutMs);
    p.then(
      (v) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (isOfflineLikeError(err)) resolve(null);
        else reject(err);
      },
    );
  });
}
