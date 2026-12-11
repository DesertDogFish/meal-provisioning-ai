/**
 * Журнал авто-решений синка (offline-replay-impl, шаг 3; канон —
 * `tasks/offline-sync-autosolve.md`, раздел «syncJournal»).
 *
 * Зачем. Конфликт при досылке офлайн-правки НЕ становится диалогом «моё или
 * серверное»: решение принимает `mergePolicy`, а здесь остаётся его след для
 * человека — что именно слито, что снято и почему, что ждёт повторной попытки.
 * Экран (`/sync`) читает эти записи и реагирует на событие изменения.
 *
 * Правила:
 *  - хранятся 50 последних, лишние удаляются при записи (не при чтении);
 *  - после записи — событие `provision-sync-journal-changed` (без polling);
 *  - журнал никогда не ломает синк: ошибки IndexedDB глотаются, запись
 *    необязательна.
 */
import { db } from '../db/indexedDb';
import type { SyncJournalRow } from '../db/schema';
import { pluralize } from '../utils/pluralize';

import type { MergeKeyDetails } from './mergePolicy';

export type JournalOutcome = SyncJournalRow['outcome'];

/** Сколько записей журнала хранится (последние). */
export const JOURNAL_LIMIT = 50;

/** Событие «журнал изменился» — подписчики экрана обновляются без polling. */
export const JOURNAL_CHANGED_EVENT = 'provision-sync-journal-changed';

export interface JournalEntryInput {
  entityType: string;
  entityId: string;
  /** Человеческое объяснение решения (не код ошибки). */
  detail?: string;
}

/**
 * Монотонная метка времени: две записи в одну миллисекунду не склеиваются и
 * порядок журнала детерминирован (тот же приём, что `SyncQueue.stamp`).
 */
let lastAt = 0;
function nextAt(): number {
  const now = Date.now();
  lastAt = Math.max(now, lastAt + 1);
  return lastAt;
}

function dispatchChanged(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(JOURNAL_CHANGED_EVENT));
    }
  } catch {
    /* не в браузере — нечего оповещать */
  }
}

/**
 * Есть ли IndexedDB. Без неё Dexie не падает сразу, а висит в открытии —
 * журнал обязан быть необязательным и не блокировать синк/тесты без БД.
 */
function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

/**
 * Записать решение в журнал. Возвращает запись (или null, если IndexedDB
 * недоступна: журнал не должен ронять синк).
 */
export async function appendJournal(
  outcome: JournalOutcome,
  entry: JournalEntryInput,
): Promise<SyncJournalRow | null> {
  if (!hasIndexedDb()) return null;
  const row: SyncJournalRow = {
    id: crypto.randomUUID(),
    at: nextAt(),
    entityType: entry.entityType,
    entityId: entry.entityId,
    outcome,
    ...(entry.detail ? { detail: entry.detail } : {}),
  };
  try {
    await db.transaction('rw', db.syncJournal, async () => {
      await db.syncJournal.add(row);
      const total = await db.syncJournal.count();
      if (total > JOURNAL_LIMIT) {
        const oldest = await db.syncJournal
          .orderBy('at')
          .limit(total - JOURNAL_LIMIT)
          .primaryKeys();
        await db.syncJournal.bulkDelete(oldest);
      }
    });
  } catch {
    return null;
  }
  dispatchChanged();
  return row;
}

/** Журнал от новых к старым (по умолчанию — весь, максимум `JOURNAL_LIMIT`). */
export async function listJournal(limit = JOURNAL_LIMIT): Promise<SyncJournalRow[]> {
  if (!hasIndexedDb()) return [];
  try {
    return await db.syncJournal.orderBy('at').reverse().limit(limit).toArray();
  } catch {
    return [];
  }
}

/** Последняя запись журнала (для «что произошло» в статусе). */
export async function lastJournalEntry(): Promise<SyncJournalRow | null> {
  const [entry] = await listJournal(1);
  return entry ?? null;
}

/**
 * Сколько объектов сейчас «застряли»: берём последнее решение по каждому
 * entity и считаем те, где оно `stuck`. Так повторная успешная отправка
 * снимает «застряло» со счётчика.
 */
export async function countStuckJournal(): Promise<number> {
  const entries = await listJournal();
  const seen = new Set<string>();
  let stuck = 0;
  // Список уже от новых к старым: первое встреченное решение по объекту — последнее.
  for (const entry of entries) {
    const key = `${entry.entityType}\u0000${entry.entityId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (entry.outcome === 'stuck') stuck++;
  }
  return stuck;
}

/** Удалить всю историю (logout/тесты). */
export async function clearJournal(): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    await db.syncJournal.clear();
  } finally {
    dispatchChanged();
  }
}

/**
 * Кто правил элемент: устройство и время правки (k1717). Оба поля
 * необязательны: элементы старой базы после миграции их имеют, а тестовые
 * данные без очереди могут не иметь.
 */
export interface MergeAttribution {
  deviceId?: string;
  updatedAt?: number;
}

/** Сводка решения для журнала: счётчики + (если есть) ключи по сторонам. */
export interface MergeSummary extends Partial<MergeKeyDetails> {
  keptServer: number;
  tookLocal: number;
  removedLocal: number;
}

function clock(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Подпись автора правки: «устройство abcd1234…, правка 12:40». Короткий id —
 * чтобы не раздувать журнал; полный остаётся в элементе очереди.
 */
export function deviceLabel(attribution?: MergeAttribution): string {
  if (attribution?.deviceId == null || attribution.deviceId === '') return '';
  const id = attribution.deviceId.length > 8
    ? `${attribution.deviceId.slice(0, 8)}…`
    : attribution.deviceId;
  const when = attribution.updatedAt != null ? `, правка ${clock(attribution.updatedAt)}` : '';
  return `устройство ${id}${when}`;
}

/** Подпись автора из элемента очереди (для реплеев). */
export function attributionOf(item: { deviceId?: string; updatedAt?: number }): MergeAttribution | undefined {
  if (item.deviceId == null && item.updatedAt == null) return undefined;
  return { deviceId: item.deviceId, updatedAt: item.updatedAt };
}

/** Дописать к готовому объяснению автора правки (если его там ещё нет). */
export function withAttribution(detail: string, attribution?: MergeAttribution): string {
  const label = deviceLabel(attribution);
  return label ? `${detail}; ${label}` : detail;
}

function keysText(keys: readonly string[]): string {
  const shown = keys.slice(0, 5).join(', ');
  return keys.length > 5 ? `${shown}…` : shown;
}

/**
 * Объяснение слияния словами: что взяли у себя, что оставили серверу, какими
 * ключами и кто правил. При конфликте прямо говорим, что чужая правка этого
 * ключа перезаписана моей, а не «слито» без подробностей.
 */
export function mergeDetail(decisions: MergeSummary, attribution?: MergeAttribution): string {
  const parts = [`слито: моё — ${decisions.tookLocal}`, `с сервера — ${decisions.keptServer}`];
  if (decisions.removedLocal > 0) parts.push(`удалено мной — ${decisions.removedLocal}`);
  const who = deviceLabel(attribution);
  if (who) parts.push(who);
  const tookKeys = decisions.tookLocalKeys ?? [];
  if (tookKeys.length > 0) parts.push(`ключи: ${keysText(tookKeys)}`);
  const conflicts = decisions.conflictKeys ?? [];
  if (conflicts.length > 0) {
    const noun = pluralize(conflicts.length, ['ключу', 'ключам', 'ключам']);
    parts.push(`конфликт по ${conflicts.length} ${noun} (${keysText(conflicts)}) — оставлена моя правка`);
  }
  return parts.join('; ');
}

/**
 * Объяснение снятия с очереди словами. Код статуса оставляем в скобках — для
 * поддержки, но первым идёт смысл.
 */
export function dropDetail(reason: { status?: number | null; detail?: string }): string {
  const raw = reason.detail ?? '';
  if (reason.status === 404) return 'объект уже удалён на сервере (404) — правка снята';
  if (reason.status === 409 && /EXCLUDED_FROM_SHOPPING/i.test(raw)) {
    return 'позиция исключена из закупки — сервер отклонил правку (409), она снята';
  }
  if (reason.status === 409) return 'сервер отклонил правку (409) — она снята, данные не потеряны';
  if (reason.status != null) return `сервер отклонил правку (HTTP ${reason.status}) — она снята`;
  return 'правка снята с очереди';
}

/**
 * Объяснение «застряло»: чего именно ждём — входа, сети или сервера.
 *
 * offline-replay-impl (шаг 9): после классификации ошибок у «застряло» два
 * разных смысла, и текст обязан их различать: обычный повтор (сеть/5xx) или
 * карантин, из которого выводит только кнопка «Повторить» (400/403/422,
 * исчерпанный конфликт версии). Отдельного набора текстов нет — всё здесь.
 */
export function stuckDetail(reason: {
  status?: number | null;
  needsAuth?: boolean;
  /** 409 после исчерпанных попыток слияния: повтор только по кнопке. */
  exhausted?: boolean;
}): string {
  if (reason.needsAuth || reason.status === 401) {
    return 'ждёт входа: сервер ответил, что нужны права (401/403) — отправим после входа';
  }
  if (reason.status == null) {
    return 'ждёт сеть: запрос не дошёл до сервера — отправим, когда связь появится';
  }
  if (reason.status === 409) {
    return reason.exhausted
      ? 'конфликт версии (409): попытки исчерпаны — правка ждёт кнопки «Повторить»'
      : 'конфликт версии (409): перечитаем данные и повторим правку';
  }
  if (reason.status >= 500) {
    return `ждёт повтора: сервер временно недоступен (HTTP ${reason.status})`;
  }
  if (reason.status === 403) {
    return 'нет прав на это действие (403) — повтор не поможет, пока не изменится роль; можно снять правку';
  }
  if (reason.status === 422) {
    return 'сервер не принял данные (422) — правку нужно поправить; повтор только по кнопке «Повторить»';
  }
  if (reason.status === 400) {
    return 'сервер отклонил запрос (400) — данные не подходят; повтор только по кнопке «Повторить»';
  }
  return `ждёт повтора: сервер ответил HTTP ${reason.status}`;
}
