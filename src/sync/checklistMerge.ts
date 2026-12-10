/**
 * Слияние «взято» и фактического количества при досылке
 * (`offline-replay-impl`, шаг 4б; канон — `offline-sync-autosolve.md`).
 *
 * Зачем отдельный модуль. `mergePolicy` умеет решать по ключам, но не знает,
 * как локальный кэш чеклиста соотносится с серверным набором:
 *  - ключ «взято» — `<ingredientId>@<neededStamp>`, его нельзя нормализовать
 *    до ingredientId, иначе две отметки одного продукта склеятся;
 *  - ключ факта может быть trip-scoped (`ing5::ttrip1`) или прийти из строки
 *    чеклиста (`ing5@2000`) — сервер же адресует факт голым `ingredientId`;
 *  - единицы факта человек вводит свободно («300 г» и «0,3 кг»), и это одно
 *    значение, а не конфликт (`checkUnits` — единственный владелец пересчёта).
 *
 * Здесь только чистые преобразования и вызовы ядра: без Dexie, HTTP и времени.
 */
import type { ServerActualQtyItem } from '../api/checklistActual';
import { baseIngredientKey } from '../api/checklistActual';
import { convertToBase } from '../utils/checkUnits';
import { ingredientKeyOf } from '../utils/checklist';

import {
  decide,
  mergeActual,
  mergeBought,
  sameActual,
  sameBought,
  type ActualValue,
} from './mergePolicy';
import { mergeDetail } from './syncJournal';

/** Значение факта в формате локального кэша (совпадает с ChecklistActual). */
export interface ActualQtyValue {
  amount: number;
  unit: string;
  neededAt?: number | null;
}

/** Карта факта: ключ локального кэша → количество и единица. */
export type ActualQtyMap = Record<string, ActualQtyValue>;

/** Итог слияния: что отправлять, что об этом сказать человеку. */
export interface MergeOutcome<V> {
  value: V;
  /** Готовая фраза для журнала («слито: моё — 2, с сервера — 3»). */
  detail: string;
  /** Были ли реально взяты локальные ключи (правка человека победила). */
  merged: boolean;
}

interface MergeCounts {
  keptServer: number;
  tookLocal: number;
  removedLocal: number;
}

/**
 * Ключ факта для слияния: срезаем печать чеклиста (`ing5@2000`) и trip-scope
 * (`ing5::ttrip1`) — сервер знает продукт как `ing5`. Владелец разбора
 * составного ключа остаётся один — `ingredientKeyOf` (`utils/checklist`),
 * trip-суффикс снимает `baseIngredientKey` (`api/checklistActual`).
 */
export function actualKeyOf(rawKey: string): string {
  return baseIngredientKey(ingredientKeyOf(String(rawKey)));
}

/** Серверный набор фактов → карта по нормализованным ключам. */
export function serverActualMap(items: ServerActualQtyItem[]): Map<string, ActualQtyValue> {
  const out = new Map<string, ActualQtyValue>();
  for (const item of items) {
    if (item == null || item.ingredientId == null) continue;
    out.set(actualKeyOf(String(item.ingredientId)), {
      amount: Number(item.amount),
      unit: String(item.unit),
    });
  }
  return out;
}

/** Локальная карта факта → карта по нормализованным ключам. */
export function localActualMap(local: Record<string, ActualQtyValue>): Map<string, ActualQtyValue> {
  const out = new Map<string, ActualQtyValue>();
  for (const [key, value] of Object.entries(local ?? {})) {
    if (value == null) continue;
    const normalized: ActualQtyValue = { amount: Number(value.amount), unit: String(value.unit) };
    // neededAt не выдумываем: у факта его может не быть, а null менял бы форму значения.
    if (value.neededAt !== undefined) normalized.neededAt = value.neededAt;
    out.set(actualKeyOf(key), normalized);
  }
  return out;
}

/** Карта слияния → обычный объект (формат локального кэша и тела PUT). */
export function mapToRecord(map: ReadonlyMap<string, ActualQtyValue>): ActualQtyMap {
  const out: ActualQtyMap = {};
  for (const [key, value] of map) out[key] = value;
  return out;
}

/** Штамп потребности с точностью до граммов (ключ отметки `<id>@<stamp>`). */
export function neededStamp(needed: number | null | undefined): number {
  return Math.round((Number(needed) || 0) * 1000);
}

/** Относится ли факт к этой потребности (без штампа — считается свежим). */
export function factIsFresh(fact: unknown, needed: number | null | undefined): boolean {
  if (fact == null || typeof fact !== 'object') return false;
  const stamp = (fact as { neededAt?: number | null }).neededAt;
  if (stamp == null) return true;
  return stamp === neededStamp(needed);
}

/**
 * Серверный набор фактов → карта, сохраняющая АДРЕС локальной строки:
 * серверный `ing5` ложится на существующий `ing5::ttrip1`, а не создаёт дубль.
 */
export function applyServerActual(
  server: ServerActualQtyItem[],
  local: Record<string, ActualQtyValue>,
): ActualQtyMap {
  const out: ActualQtyMap = {};
  const localKeys = Object.keys(local ?? {});
  for (const item of server) {
    const serverKey = String(item.ingredientId);
    const base = baseIngredientKey(serverKey);
    const existing = localKeys.find((k) => k === serverKey || baseIngredientKey(k) === base);
    out[existing ?? serverKey] = { amount: item.amount, unit: item.unit };
  }
  return out;
}

/**
 * Без базы слияния: лучшая доступная замена — серверный набор плюс мои
 * отметки минус мои снятия (старые tombstone'ы `trip-bought-removed-*`).
 * Честно помечается в журнале как `baseMissing`, а не выдаётся за слияние.
 */
export function unionBought(server: string[], local: string[], removed: Set<string>): string[] {
  const out = new Set<string>(server);
  for (const key of removed) out.delete(key);
  for (const key of local) out.add(key);
  return [...out];
}

/**
 * Записать слитую карту в локальный кэш, сохранив ПРЕЖНИЕ ключи строк
 * (`ing5::ttrip1` не должен превратиться в `ing5`): адрес строки чеклиста
 * принадлежит экрану, а не синку.
 */
export function withDisplayKeys(current: Record<string, ActualQtyValue>, merged: ActualQtyMap): ActualQtyMap {
  const display = new Map<string, string>();
  for (const key of Object.keys(current ?? {})) {
    const canonical = actualKeyOf(key);
    if (!display.has(canonical)) display.set(canonical, key);
  }
  const out: ActualQtyMap = {};
  for (const [key, value] of Object.entries(merged)) out[display.get(key) ?? key] = value;
  return out;
}

function asBoughtMap(keys: string[]): Map<string, true> {
  return new Map(keys.map((key) => [key, true]));
}

function countBought(
  base: string[], local: string[], server: string[],
): MergeCounts {
  const decisions = decide(asBoughtMap(base), asBoughtMap(local), asBoughtMap(server), sameBought);
  const localSet = new Set(local);
  const serverSet = new Set(server);
  const counts: MergeCounts = { keptServer: 0, tookLocal: 0, removedLocal: 0 };
  for (const [key, side] of decisions) {
    if (side === 'server') {
      if (serverSet.has(key)) counts.keptServer++;
    } else if (localSet.has(key)) {
      counts.tookLocal++;
    } else {
      counts.removedLocal++;
    }
  }
  return counts;
}

/**
 * «Взято»: локальная галочка/снятие побеждают, серверные отметки в чужих
 * ключах сохраняются. Возвращает и решение словами для журнала.
 */
export function mergeBoughtWithDetail(
  base: string[],
  local: string[],
  server: string[],
): MergeOutcome<string[]> {
  const counts = countBought(base, local, server);
  return {
    value: mergeBought(base, local, server),
    detail: mergeDetail(counts),
    merged: counts.tookLocal > 0 || counts.removedLocal > 0,
  };
}

/** Значение факта, приведённое к общей базе: «300 г» = «0,3 кг», «1 л» = «1 кг». */
function normalized(value: ActualQtyValue): ActualValue {
  const base = convertToBase({ amount: value.amount, unit: value.unit }, 'KG');
  return base == null ? { amount: value.amount, unit: value.unit } : { amount: base, unit: 'KG' };
}

/** Значение для сравнения: сравнение идёт по общей базе, отдаём исходное. */
interface ComparableActual extends ActualValue {
  display: ActualQtyValue;
}

function comparable(value: ActualQtyValue): ComparableActual {
  return { ...normalized(value), display: value };
}

function comparableMap(map: ReadonlyMap<string, ActualQtyValue>): Map<string, ComparableActual> {
  return new Map([...map].map(([key, value]) => [key, comparable(value)]));
}

/**
 * Факт количества: локальная правка побеждает, чужой серверный ключ без
 * локальной правки сохраняется, локальное удаление не воскресает.
 *
 * Сравнение «менял ли я» идёт по приведённым значениям (`checkUnits`), чтобы
 * «300 г» и «0,3 кг» были одним фактом, а не конфликтом; в результат
 * попадает исходное значение победившей стороны (как ввёл человек).
 */
export function mergeActualWithDetail(
  base: Map<string, ActualQtyValue>,
  local: Map<string, ActualQtyValue>,
  server: Map<string, ActualQtyValue>,
): MergeOutcome<ActualQtyMap> {
  const baseC = comparableMap(base);
  const localC = comparableMap(local);
  const serverC = comparableMap(server);
  const decisions = decide(baseC, localC, serverC, sameActual);
  const counts: MergeCounts = { keptServer: 0, tookLocal: 0, removedLocal: 0 };
  for (const [key, side] of decisions) {
    if (side === 'server') {
      if (serverC.has(key)) counts.keptServer++;
    } else if (localC.has(key)) {
      counts.tookLocal++;
    } else {
      counts.removedLocal++;
    }
  }
  const merged = mergeActual<ComparableActual>(baseC, localC, serverC);
  const value: ActualQtyMap = {};
  for (const [key, item] of merged) value[key] = item.display;
  return {
    value,
    detail: mergeDetail(counts),
    merged: counts.tookLocal > 0 || counts.removedLocal > 0,
  };
}
