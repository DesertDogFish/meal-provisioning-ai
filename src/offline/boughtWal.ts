/**
 * WAL отметок «куплено» (k1648): короткоживущий журнал последнего клика.
 *
 * Зачем. Чекбокс переключается оптимистично, а запись в Dexie и PUT на сервер
 * асинхронны. Если WebView-процесс убили в том же тике, ни транзакция Dexie, ни
 * сетевой запрос не успевают завершиться — после reload отметка исчезает.
 * localStorage пишется СИНХРОННО и переживает убийство процесса, поэтому здесь
 * лежит только последняя операция по походу: её применяет `hydrateChecklist`,
 * а удаляется она после успешной записи в Dexie и успешного реплея.
 *
 * Это не второй владелец правды: Dexie остаётся источником истины, WAL живёт
 * до первого успешного реплея и хранит одну операцию, не историю.
 */

/** Ключ WAL похода. Экспортирован для тестов и диагностики. */
export const boughtWalKey = (tripId: string): string => `trip-bought-wal-${tripId}`;

/** Операция над набором: полная замена (как PUT /checklist-bought). */
export type BoughtWalAction = 'set';

export interface BoughtWalEntry {
  tripId: string;
  /** Полный набор отметок после клика (а не дельта). */
  keys: string[];
  action: BoughtWalAction;
  /** Время записи, мс: защищает более новый WAL от удаления старой отправкой. */
  ts: number;
}

function isEntry(value: unknown, tripId: string): value is BoughtWalEntry {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return v.tripId === tripId
    && v.action === 'set'
    && typeof v.ts === 'number'
    && Array.isArray(v.keys)
    && v.keys.every((k) => typeof k === 'string');
}

/**
 * Синхронно записать последнюю операцию. Возвращает запись или null, если
 * localStorage недоступен (приватный режим, квота) — вызывающий продолжает
 * работать как раньше, без WAL.
 */
export function writeBoughtWal(
  tripId: string,
  keys: Iterable<string>,
  ts = Date.now(),
): BoughtWalEntry | null {
  const entry: BoughtWalEntry = { tripId, keys: [...new Set(keys)], action: 'set', ts };
  try {
    localStorage.setItem(boughtWalKey(tripId), JSON.stringify(entry));
    return entry;
  } catch {
    return null;
  }
}

/** Прочитать WAL; битые данные и чужая запись считаются отсутствием WAL. */
export function readBoughtWal(tripId: string): BoughtWalEntry | null {
  try {
    const raw = localStorage.getItem(boughtWalKey(tripId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isEntry(parsed, tripId) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Удалить WAL. `upToTs` не даёт старой отправке стереть более новый клик:
 * запись с большим ts остаётся.
 */
export function clearBoughtWal(tripId: string, upToTs?: number): void {
  try {
    if (upToTs != null) {
      const current = readBoughtWal(tripId);
      if (current && current.ts > upToTs) return;
    }
    localStorage.removeItem(boughtWalKey(tripId));
  } catch {
    /* приватный режим: WAL и так не писался */
  }
}

/**
 * Исход записи набора в Dexie. WAL нельзя удалять раньше коммита: иначе при
 * обрыве между синхронной записью и транзакцией отметка исчезла бы навсегда.
 */
const persistByTrip = new Map<string, { ts: number; persisted: Promise<boolean> }>();

/** Запомнить ts WAL и промис записи в Dexie для последующей очистки. */
export function trackBoughtPersist(tripId: string, persisted: Promise<boolean>): void {
  persistByTrip.set(tripId, { ts: readBoughtWal(tripId)?.ts ?? 0, persisted });
}

/** Удалить WAL после успешного реплея, только если Dexie закоммитил запись. */
export async function clearBoughtWalAfterReplay(tripId: string): Promise<void> {
  const pending = persistByTrip.get(tripId);
  if (!pending) {
    clearBoughtWal(tripId);
    return;
  }
  if (await pending.persisted) clearBoughtWal(tripId, pending.ts);
}

/** Поход забыт: не держим его промис в памяти. */
export function forgetBoughtPersist(tripId: string): void {
  persistByTrip.delete(tripId);
}
