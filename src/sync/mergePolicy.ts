/**
 * Чистое ядро автосолва офлайн→онлайн (`tasks/offline-sync-autosolve.md`).
 *
 * Правило одно, без диалогов «моё/серверное» и без сравнения часов:
 *   local[k] != base[k] → local wins (человек трогал этот ключ);
 *   иначе               → server (я этот ключ не трогал — чужие правки живые).
 * Отсутствие ключа в полном теле = удаление, поэтому «локальное удаление»
 * побеждает, а «серверное удаление» сохраняется.
 *
 * Модуль намеренно без Dexie, HTTP, времени и состояния: только решает, чью
 * сторону брать. База, журнал и повторы — `syncBase.ts` / `SyncManager`.
 */
import type {
  CompositionItem,
  CompositionPutRequest,
  CompositionSubstitution,
} from '../api/client';

/** Допуск сравнения количеств: 0.30000000004 и 0.3 — одно и то же. */
export const AMOUNT_EPSILON = 1e-6;

export type Side = 'local' | 'server';

/** Чья сторона берётся по каждому ключу. */
export type Decisions<K> = Map<K, Side>;

/** Округление до 6 знаков — формат чисел тела PUT. */
export function round6(value: number): number {
  const factor = 1e6;
  return Math.round(Number(value) * factor) / factor;
}

function numbersSame(a: number | null | undefined, b: number | null | undefined): boolean {
  const na = Number(a ?? 0);
  const nb = Number(b ?? 0);
  return Math.abs(na - nb) <= AMOUNT_EPSILON;
}

/**
 * Канон: решает по каждому ключу, чью сторону брать.
 * Ключи, которых нет ни в base, ни в local, но которые есть у сервера, — серверные.
 */
export function decide<K, V>(
  base: ReadonlyMap<K, V>,
  local: ReadonlyMap<K, V>,
  server: ReadonlyMap<K, V>,
  same: (a: V, b: V) => boolean,
): Decisions<K> {
  const keys = new Set<K>([...base.keys(), ...local.keys(), ...server.keys()]);
  const out: Decisions<K> = new Map();
  for (const key of keys) {
    const inBase = base.has(key);
    const inLocal = local.has(key);
    if (inLocal !== inBase) {
      out.set(key, 'local');
      continue;
    }
    const baseValue = base.get(key);
    const localValue = local.get(key);
    if (inBase && inLocal && baseValue != null && localValue != null
      && !same(localValue, baseValue)) {
      out.set(key, 'local');
      continue;
    }
    out.set(key, 'server');
  }
  return out;
}

/** Таблица `same()` для значения с количеством (число с допуском 1e-6). */
export function sameAmount(
  a: { amount?: number | null },
  b: { amount?: number | null },
): boolean {
  return numbersSame(a.amount, b.amount);
}

/** Таблица `same()` для composition item (autosolve, «Сравнение значений»). */
export function sameCompositionItem(a: CompositionItem, b: CompositionItem): boolean {
  if (a.state !== b.state) return false;
  if (a.state === 'EXTRA') return numbersSame(a.effectiveAmount, b.effectiveAmount);
  if (a.state === 'SCALED') {
    if (a.ratio != null && b.ratio != null) return numbersSame(a.ratio, b.ratio);
    return numbersSame(a.effectiveAmount, b.effectiveAmount);
  }
  // RECIPE / EXCLUDED — только state.
  return true;
}

/** Таблица `same()` для замены: to-ключ + ratio. */
export function sameSubstitution(a: CompositionSubstitution, b: CompositionSubstitution): boolean {
  return String(a.toIngredientId) === String(b.toIngredientId) && numbersSame(a.ratio, b.ratio);
}

/** Значение «взято» — членство в наборе: любые два присутствующих ключа равны. */
export function sameBought(): boolean {
  return true;
}

export interface ActualValue {
  amount: number;
  unit: string;
}

/** Таблица `same()` для факта: количество (1e-6) + единица. */
export function sameActual(a: ActualValue, b: ActualValue): boolean {
  return String(a.unit) === String(b.unit) && numbersSame(a.amount, b.amount);
}

/** Сторона слияния: полный набор состава (строки + замены). */
export interface CompositionSide {
  items: CompositionItem[];
  substitutions: CompositionSubstitution[];
}

/**
 * Ключи по сторонам решения (k1717): журнал должен называть, ЧТО именно взято
 * у себя и где обе стороны меняли один ключ, а не только «2 против 1».
 */
export interface MergeKeyDetails {
  /** ключи, по которым взята локальная сторона */
  tookLocalKeys: string[];
  /** ключи, по которым сохранена серверная сторона */
  keptServerKeys: string[];
  /** ключи, удалённые локально */
  removedLocalKeys: string[];
  /**
   * Ключи, которые меняли ОБЕ стороны. Победила локальная (канон: «офлайн
   * побеждает по своим ключам»), но человек должен видеть, что серверную
   * правку этого ключа мы перезаписали.
   */
  conflictKeys: string[];
}

export interface CompositionDecisions extends MergeKeyDetails {
  /** сколько ключей оставлено серверными («я не трогал») */
  keptServer: number;
  /** сколько ключей взято локальными (правка человека победила) */
  tookLocal: number;
  /** сколько ключей удалено локально */
  removedLocal: number;
}

/** Сторона `side` изменила ключ относительно базы. */
function changedFromBase<K, V>(
  base: ReadonlyMap<K, V>,
  side: ReadonlyMap<K, V>,
  key: K,
  same: (a: V, b: V) => boolean,
): boolean {
  const inBase = base.has(key);
  const inSide = side.has(key);
  if (inBase !== inSide) return true;
  if (!inBase) return false;
  const baseValue = base.get(key);
  const sideValue = side.get(key);
  if (baseValue == null || sideValue == null) return baseValue !== sideValue;
  return !same(sideValue, baseValue);
}

/** Значения ключа равны на обеих сторонах (включая «оба удалили»). */
function sameEntry<K, V>(
  a: ReadonlyMap<K, V>,
  b: ReadonlyMap<K, V>,
  key: K,
  same: (a: V, b: V) => boolean,
): boolean {
  if (a.has(key) !== b.has(key)) return false;
  if (!a.has(key)) return true;
  const av = a.get(key);
  const bv = b.get(key);
  if (av == null || bv == null) return av === bv;
  return same(av, bv);
}

export interface CompositionMergeResult {
  body: CompositionPutRequest;
  decisions: CompositionDecisions;
}

function itemsMap(side: CompositionSide): Map<string, CompositionItem> {
  return new Map(side.items.map((it) => [String(it.ingredientId), it]));
}

function subsMap(side: CompositionSide): Map<string, CompositionSubstitution> {
  return new Map(side.substitutions.map((s) => [String(s.fromIngredientId), s]));
}

function toPutItem(item: CompositionItem): CompositionPutRequest['items'][number] {
  const ingredientId = String(item.ingredientId);
  if (item.state === 'RECIPE') return { ingredientId, state: 'RECIPE' };
  if (item.state === 'EXCLUDED') return { ingredientId, state: 'EXCLUDED' };
  if (item.state === 'SCALED') {
    if (item.ratio != null) return { ingredientId, state: 'SCALED', ratio: round6(item.ratio) };
    return {
      ingredientId,
      state: 'SCALED',
      amount: round6(Number(item.effectiveAmount ?? 0)),
    };
  }
  return { ingredientId, state: 'EXTRA', amount: round6(Number(item.effectiveAmount ?? 0)) };
}

function toPutSubstitution(
  sub: CompositionSubstitution,
): CompositionPutRequest['substitutions'][number] {
  return {
    fromIngredientId: String(sub.fromIngredientId),
    toIngredientId: String(sub.toIngredientId),
    ratio: round6(Number(sub.ratio ?? 1)),
  };
}

/**
 * Сливает состав: для каждого ключа берёт строку из local или server по
 * решению, отсутствие = не включать (удаление). Замены — по `fromIngredientId`.
 */
export function mergeComposition(
  base: CompositionSide,
  local: CompositionSide,
  server: CompositionSide,
): CompositionMergeResult {
  const baseItems = itemsMap(base);
  const localItems = itemsMap(local);
  const serverItems = itemsMap(server);
  const decisions = decide(baseItems, localItems, serverItems, sameCompositionItem);

  const items: CompositionPutRequest['items'] = [];
  const counters: CompositionDecisions = {
    keptServer: 0,
    tookLocal: 0,
    removedLocal: 0,
    tookLocalKeys: [],
    keptServerKeys: [],
    removedLocalKeys: [],
    conflictKeys: [],
  };
  // Порядок: сначала серверный порядок (стабильный для идемпотентного тела),
  // затем только локальные ключи — по порядку снимка.
  const ordered = [
    ...serverItems.keys(),
    ...[...localItems.keys()].filter((key) => !serverItems.has(key)),
  ];
  for (const key of ordered) {
    const decision = decisions.get(key);
    if (decision === 'local') {
      // Конфликт = сервер тоже менял этот ключ, а итог отличается от серверного.
      // Тогда локальная сторона перезаписывает чужую правку — это и надо
      // показать в журнале, а не выдавать за «просто слито».
      if (changedFromBase(baseItems, serverItems, key, sameCompositionItem)
        && !sameEntry(localItems, serverItems, key, sameCompositionItem)) {
        counters.conflictKeys.push(key);
      }
      const row = localItems.get(key);
      if (row == null) {
        counters.removedLocal++;
        counters.removedLocalKeys.push(key);
        continue;
      }
      counters.tookLocal++;
      counters.tookLocalKeys.push(key);
      items.push(toPutItem(row));
      continue;
    }
    const row = serverItems.get(key);
    if (row == null) continue; // сервер удалил, я не трогал — остаётся удалённым
    counters.keptServer++;
    counters.keptServerKeys.push(key);
    items.push(toPutItem(row));
  }

  const baseSubs = subsMap(base);
  const localSubs = subsMap(local);
  const serverSubs = subsMap(server);
  const subDecisions = decide(baseSubs, localSubs, serverSubs, sameSubstitution);
  const substitutions: CompositionPutRequest['substitutions'] = [];
  const subOrder = [
    ...serverSubs.keys(),
    ...[...localSubs.keys()].filter((key) => !serverSubs.has(key)),
  ];
  for (const key of subOrder) {
    const decision = subDecisions.get(key);
    const sub = decision === 'local' ? localSubs.get(key) : serverSubs.get(key);
    if (sub != null) substitutions.push(toPutSubstitution(sub));
    if (decision === 'local'
      && changedFromBase(baseSubs, serverSubs, key, sameSubstitution)
      && !sameEntry(localSubs, serverSubs, key, sameSubstitution)) {
      // Замены адресуются from-ключом; префикс отделяет их от строк состава.
      counters.conflictKeys.push(`замена ${key}`);
    }
  }

  return { body: { items, substitutions }, decisions: counters };
}

/**
 * «Взято»: ключи набора. Локальная галочка/снятие побеждают, серверные ключи,
 * которых локально не трогали, сохраняются.
 */
export function mergeBought(base: string[], local: string[], server: string[]): string[] {
  const asMap = (keys: string[]) => new Map(keys.map((key) => [key, true]));
  const decisions = decide(asMap(base), asMap(local), asMap(server), sameBought);
  const out: string[] = [];
  for (const key of [...server, ...local]) {
    if (decisions.get(key) === 'server' && server.includes(key)) {
      if (!out.includes(key)) out.push(key);
      continue;
    }
    if (decisions.get(key) === 'local' && local.includes(key) && !out.includes(key)) {
      out.push(key);
    }
  }
  return out;
}

/**
 * Факт (что реально купили): ключ — ingredientId, значение — количество и
 * единица. Локально не тронутый серверный ключ сохраняется, локальное удаление
 * побеждает.
 */
export function mergeActual<V extends ActualValue>(
  base: ReadonlyMap<string, V>,
  local: ReadonlyMap<string, V>,
  server: ReadonlyMap<string, V>,
): Map<string, V> {
  const decisions = decide(base, local, server, sameActual);
  const out = new Map<string, V>();
  for (const key of [...server.keys(), ...local.keys()]) {
    if (out.has(key)) continue;
    const decision = decisions.get(key);
    const value = decision === 'local' ? local.get(key) : server.get(key);
    if (value != null) out.set(key, value);
  }
  return out;
}

/** Поля приёма, которые правит экран (`meal/update`). */
export interface MealFields {
  mealType?: string;
  recipeId?: string | null;
  sortOrder?: number;
}

function mealFieldSame(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return numbersSame(a, b);
  return a === b;
}

/**
 * Приём: патч — уже дифф, поэтому база нужна только чтобы отличить
 * «поле реально меняли» от «поле пришло в патче тем же значением». Поля, не
 * входящие в патч, берутся с сервера.
 */
export function mergeMealPatch(
  baseMeal: MealFields,
  patch: MealFields,
  serverMeal: MealFields,
): MealFields {
  const out: MealFields = { ...serverMeal };
  const keys = Object.keys(patch) as Array<keyof MealFields>;
  for (const key of keys) {
    const patched = patch[key];
    const based = baseMeal[key];
    if (patched === undefined) continue;
    const touched = !mealFieldSame(patched, based);
    if (touched || serverMeal[key] === undefined) {
      (out as Record<string, unknown>)[key] = patched;
    }
  }
  return out;
}
