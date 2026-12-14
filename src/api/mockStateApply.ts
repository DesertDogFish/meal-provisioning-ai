/**
 * k2847 (R8): примитивы применения снимка mock-состояния IN PLACE.
 *
 * Выделено из `mockStateSnapshot.ts` (файл перерос лимит 400 строк): снимок
 * и миграция документа и запись состояния в живые структуры — разные
 * ответственности. Правило прежнее: массивы и словари состояния заменяются по
 * содержимому (splice / delete + assign), а не переприсваиваются, иначе
 * `mock*`-модули остались бы на старых ссылках (шапка mockStateSnapshot.ts).
 */

export type Rec = Record<string, unknown>;

export const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Массив объектов (строки состояния) — иначе секция считается повреждённой. */
export const isRowArray = (v: unknown): v is unknown[] =>
  Array.isArray(v) && v.every(row => isRec(row));

export function deepCopy<T>(value: T): T {
  const sc = (globalThis as { structuredClone?: <V>(v: V) => V }).structuredClone;
  if (typeof sc === 'function') {
    try {
      return sc(value);
    } catch {
      /* не клонируется (нестандартный объект) — уходим на JSON */
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Замена содержимого живого массива (не переприсваивание). */
export function replaceArray<T>(target: T[], next: unknown): boolean {
  if (!Array.isArray(next)) return false;
  target.splice(0, target.length, ...(next as T[]));
  return true;
}

/** Замена содержимого живого объекта-словаря. */
export function replaceRecord(target: Record<string, unknown>, next: unknown): boolean {
  if (!isRec(next)) return false;
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, next);
  return true;
}
