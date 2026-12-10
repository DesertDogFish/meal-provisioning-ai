/**
 * База слияния (offline-replay-impl, шаг 2; канон — `offline-sync-autosolve.md`).
 *
 * Зачем. Автосолв решает по каждому ключу «я это менял или кто-то другой», и
 * для этого нужна третья точка — состояние сервера ДО первой недосланной
 * правки объекта. Без неё merge вырождается в «применить как есть» и откатывает
 * чужие изменения.
 *
 * Единственный владелец таблицы `syncBase`: никто, кроме этого модуля, её не
 * пишет. Правила:
 *  1. `rememberBase` пишет ТОЛЬКО если строки ещё нет — первую правку фиксирует
 *     именно она, последующие базу не сдвигают.
 *  2. `clearBaseIfDrained` удаляет базу, когда очередь по этому scope опустела:
 *     иначе следующее слияние возьмёт устаревшую базу и перепутает направления.
 *  3. `remapScope` переносит базу и связанные элементы очереди на новый адрес
 *     (temp-id приёма → серверный id), ничего не теряя.
 */
import { db } from '../db/indexedDb';
import type { SyncBaseRow } from '../db/schema';

import { syncQueue } from './SyncQueue';

export type SyncBaseEntityType = SyncBaseRow['entityType'];

const COMPOSITION_PREFIX = 'composition:';
const CHECKLIST_PREFIX = 'checklist:';
const CHECKLIST_ACTUAL_PREFIX = 'checklistActual:';

/** Scope состава приёма: `composition:<tripId>/<mealId>`. */
export function compositionScope(tripId: string, mealId: string): string {
  return `${COMPOSITION_PREFIX}${tripId}/${mealId}`;
}

/** Scope «взято» похода: `checklist:<tripId>`. */
export function checklistScope(tripId: string): string {
  return `${CHECKLIST_PREFIX}${tripId}`;
}

/** Scope факта количества: `checklistActual:<tripId>`. */
export function checklistActualScope(tripId: string): string {
  return `${CHECKLIST_ACTUAL_PREFIX}${tripId}`;
}

interface ParsedScope {
  entityType: SyncBaseEntityType;
  /** Адрес в очереди: `tripId/mealId` у состава, `tripId` у чеклиста/факта. */
  key: string;
}

const PREFIXES: Array<{ prefix: string; entityType: SyncBaseEntityType }> = [
  { prefix: CHECKLIST_ACTUAL_PREFIX, entityType: 'checklistActual' },
  { prefix: COMPOSITION_PREFIX, entityType: 'composition' },
  { prefix: CHECKLIST_PREFIX, entityType: 'checklist' },
];

function parseScope(scope: string): ParsedScope | null {
  for (const { prefix, entityType } of PREFIXES) {
    if (scope.startsWith(prefix)) {
      const key = scope.slice(prefix.length);
      return key.length > 0 ? { entityType, key } : null;
    }
  }
  return null;
}

/**
 * Запомнить базу scope. Возвращает `true`, если база записана сейчас, и
 * `false`, если строка уже была (вторая правка базу не сдвигает).
 */
export async function rememberBase(scope: string, data: unknown): Promise<boolean> {
  const parsed = parseScope(scope);
  if (parsed == null) return false;
  const existing = await db.syncBase.get(scope);
  if (existing != null) return false;
  const row: SyncBaseRow = {
    scope,
    entityType: parsed.entityType,
    data,
    capturedAt: Date.now(),
  };
  await db.syncBase.add(row);
  return true;
}

/** База scope (снимок сервера до первой недосланной правки) или null. */
export async function getBase(scope: string): Promise<SyncBaseRow | null> {
  return (await db.syncBase.get(scope)) ?? null;
}

/** Есть ли база — без чтения всего снимка (для быстрых проверок UI/реплея). */
export async function hasBase(scope: string): Promise<boolean> {
  return (await db.syncBase.get(scope)) != null;
}

/** Элементы очереди, относящиеся к этому scope (пометка похода `t/*` — не элемент). */
async function pendingForScope(parsed: ParsedScope): Promise<number> {
  // Адрес элемента очереди = тип базы + ключ: composition → `composition:t/m`,
  // checklist → `checklist:t`. У checklistActual своих элементов пока нет,
  // поэтому для него счётчик честно нулевой (база не держится вечно).
  const items = await syncQueue.getAll();
  return items.filter((it) => it.entityType === parsed.entityType && it.entityId === parsed.key).length;
}

/**
 * Удалить базу, если в очереди не осталось элементов этого scope.
 * Возвращает `true`, если база удалена.
 */
export async function clearBaseIfDrained(scope: string): Promise<boolean> {
  const parsed = parseScope(scope);
  if (parsed == null) return false;
  if ((await pendingForScope(parsed)) > 0) return false;
  const existing = await db.syncBase.get(scope);
  if (existing == null) return false;
  await db.syncBase.delete(scope);
  return true;
}

/**
 * Переезд scope: база и элементы очереди старого адреса переезжают на новый.
 * Если у нового адреса база уже есть, остаётся БОЛЕЕ РАННЯЯ (она и есть «до
 * первой правки»). Возвращает число перенесённых элементов очереди.
 */
export async function remapScope(oldScope: string, newScope: string): Promise<number> {
  const from = parseScope(oldScope);
  const to = parseScope(newScope);
  if (from == null || to == null) return 0;

  const oldBase = await db.syncBase.get(oldScope);
  if (oldBase != null) {
    const existing = await db.syncBase.get(newScope);
    if (existing == null) {
      await db.syncBase.add({ ...oldBase, scope: newScope, entityType: to.entityType });
    } else if (oldBase.capturedAt < existing.capturedAt) {
      // Более ранняя база — более честная: она ближе к «до первой правки».
      await db.syncBase.put({ ...oldBase, scope: newScope, entityType: to.entityType });
    }
    await db.syncBase.delete(oldScope);
  }

  const items = await syncQueue.getAll();
  let moved = 0;
  for (const item of items) {
    if (item.entityType !== from.entityType || item.entityId !== from.key) continue;
    await db.syncQueue.update(item.id, { entityId: to.key });
    moved++;
  }
  return moved;
}
