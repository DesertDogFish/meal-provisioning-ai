import { readBoughtWal } from '../offline/boughtWal';
import type { ChecklistActual } from '../utils/tripStaging';

import { ChecklistRepository } from './ChecklistRepository';

/**
 * Задача offline-storage-unify (tasks/offline-storage-unify.md), подзадача 7.
 *
 * Переходный слой «взято»/факт: **Dexie — владелец, память — кэш чтения**.
 *
 * <b>Почему не просто перевести всё на async.</b> `loadBought` вызывается
 * СИНХРОННО в 9 файлах (60 вызовов) прямо в рендере и в расчётах, а Dexie
 * асинхронна. Переписать их все на `await` — это «big bang», который задача
 * прямо запрещает, и который задел бы работающий сценарий магазина.
 *
 * <b>Решение:</b> чтение идёт из памяти (синхронно, как раньше), а запись
 * уходит в Dexie и параллельно обновляет кэш. При старте экрана вызывается
 * {@link hydrateChecklist} — она один раз грузит данные похода из Dexie в
 * память. Это тот же приём, что уже применён в приложении для гидратации
 * чеклиста с сервера (`refreshBoughtFromServer`).
 *
 * <b>Владелец один:</b> localStorage больше не участвует — ни чтения, ни
 * записи. Старые ключи игнорируются (решение владельца: данные можно потерять).
 */

const boughtCache = new Map<string, Set<string>>();
const actualQtyCache = new Map<string, Record<string, ChecklistActual>>();
/**
 * Флаги «не дослано» — синхронное зеркало Dexie `dirtyFlags`.
 *
 * Читаются синхронно из tripStaging (в том числе в расчётах), поэтому держим
 * их в памяти; Dexie — источник истины после перезагрузки (см. hydrateChecklist).
 */
const dirtyCache = {
  bought: new Set<string>(),
  actualQty: new Set<string>(),
};
const hydrated = new Set<string>();
const hydrating = new Map<string, Promise<void>>();

const HYDRAFED_KEY = (tripId: string) => `${tripId}`;

function notify(tripId: string, kind: 'bought' | 'qty') {
  // тот же DOM-контракт, что был у tripStaging: подписчики не должны заметить переезд
  try {
    window.dispatchEvent(new CustomEvent('provision-trip-stage-changed', {
      detail: { tripId, kind },
    }));
  } catch {
    /* не в браузере — молча */
  }
}

/**
 * Загрузить состояние похода из Dexie в кэш чтения. Идемпотентна:
 * повторный вызов по тому же походу не перечитывает базу.
 */
export function hydrateChecklist(tripId: string): Promise<void> {
  if (hydrated.has(tripId)) return Promise.resolve();
  const inFlight = hydrating.get(tripId);
  if (inFlight) return inFlight;

  const p = (async () => {
    // k1648: WAL последнего клика читается СИНХРОННО до await Dexie. Если процесс
    // убили до коммита, в базе отметки нет, а в WAL есть — он и побеждает.
    const wal = readBoughtWal(tripId);
    try {
      const [bought, actual, boughtDirty, actualDirty] = await Promise.all([
        ChecklistRepository.loadBought(tripId),
        ChecklistRepository.loadActualQty(tripId),
        ChecklistRepository.isDirty(tripId, 'bought'),
        ChecklistRepository.isDirty(tripId, 'actualQty'),
      ]);
      if (wal) {
        // WAL новее и Dexie, и памяти: он пишется синхронно на каждый клик.
        // dirty в памяти заставляет refresh слить набор, а не затереть серверным.
        boughtCache.set(tripId, new Set(wal.keys));
        dirtyCache.bought.add(tripId);
      } else {
        // B1 k1007: если пользователь успел переключить «взято» до гидратации,
        // не затираем свежий кэш пустой/старой базой — объединяем (снятие
        // галочки до гидратации тоже сохраняется: кэш уже отражает выбор).
        const cached = boughtCache.get(tripId);
        if (cached) {
          const merged = new Set(bought);
          for (const key of cached) merged.add(key);
          boughtCache.set(tripId, merged);
        } else {
          boughtCache.set(tripId, bought);
        }
      }
      actualQtyCache.set(tripId, actual);
      // Флаги «не дослано» тоже переезжают: без них после перезагрузки сервер
      // затёр бы несинхронизированную правку (это уже чинили, см. BL-27).
      if (!wal) {
        if (boughtDirty) dirtyCache.bought.add(tripId); else dirtyCache.bought.delete(tripId);
      }
      if (actualDirty) dirtyCache.actualQty.add(tripId); else dirtyCache.actualQty.delete(tripId);
    } catch {
      // База недоступна (приватный режим/квота): работаем с пустым кэшем,
      // а не роняем экран. Данные всё равно уйдут на сервер через SyncQueue.
      if (!boughtCache.has(tripId)) boughtCache.set(tripId, new Set());
      if (!actualQtyCache.has(tripId)) actualQtyCache.set(tripId, {});
    } finally {
      hydrated.add(HYDRAFED_KEY(tripId));
      hydrating.delete(tripId);
    }
  })();
  hydrating.set(tripId, p);
  return p;
}

/** true, если поход уже поднят из Dexie (для тестов и диагностики). */
export function isChecklistHydrated(tripId: string): boolean {
  return hydrated.has(tripId);
}

// ---------- флаги «не дослано» ----------

/** k1718: одна не досланная область чеклиста (для счётчика «ждёт»). */
export interface DirtyChecklistScope {
  tripId: string;
  scope: 'bought' | 'actualQty';
}

/** Синхронно: есть ли не досланная правка по походу. */
export function isDirtyCached(tripId: string, scope: 'bought' | 'actualQty'): boolean {
  return dirtyCache[scope].has(tripId);
}

/**
 * k1718: не досланные области из памяти. Dexie отвечает медленнее, а событие
 * правки приходит сразу — счётчик объединяет оба источника (см. pendingCount).
 */
export function loadDirtyScopesCached(): DirtyChecklistScope[] {
  const out: DirtyChecklistScope[] = [];
  for (const scope of ['bought', 'actualQty'] as const) {
    for (const tripId of dirtyCache[scope]) out.push({ tripId, scope });
  }
  return out;
}

/** Выставить флаг: память сразу, Dexie — асинхронно. Промис — исход записи в Dexie (k1648). */
export function setDirtyCached(tripId: string, scope: 'bought' | 'actualQty', dirty: boolean): Promise<boolean> {
  const changed = dirtyCache[scope].has(tripId) !== dirty;
  if (dirty) dirtyCache[scope].add(tripId);
  else dirtyCache[scope].delete(tripId);
  // k1718: смена флага = смена состояния этапа. Событие нужно и на СНЯТИЕ
  // (успешная отправка), иначе счётчик баннера остался бы висеть на старом числе.
  if (changed) notify(tripId, scope === 'bought' ? 'bought' : 'qty');
  return ChecklistRepository.markDirty(tripId, scope, dirty).then(() => true, () => false);
}

// ---------- «взято» ----------

/** Синхронное чтение из кэша — совместимо с прежним loadBought. */
export function loadBoughtCached(tripId: string): Set<string> {
  return boughtCache.get(tripId) ?? new Set();
}

/**
 * Запись: обновляет кэш сразу и сохраняет в Dexie.
 * Возвращает исход записи в Dexie (k1648: WAL удаляется только после коммита).
 */
export function setBoughtCached(tripId: string, next: Set<string>): Promise<boolean> {
  boughtCache.set(tripId, new Set(next));
  notify(tripId, 'bought');
  // Dexie недоступна — кэш всё равно содержит верное состояние для UI
  return ChecklistRepository.setBought(tripId, next).then(() => true, () => false);
}

// ---------- факт. количество ----------

export function loadActualQtyCached(tripId: string): Record<string, ChecklistActual> {
  return actualQtyCache.get(tripId) ?? {};
}

export function setActualQtyCached(
  tripId: string,
  ingredientId: string,
  value: ChecklistActual | null,
): void {
  const cur = { ...(actualQtyCache.get(tripId) ?? {}) };
  // Паритет с прежней семантикой: amount <= 0 или пустая единица = удаление.
  if (value == null || !(value.amount > 0) || !value.unit) delete cur[ingredientId];
  else cur[ingredientId] = value;
  actualQtyCache.set(tripId, cur);
  notify(tripId, 'qty');
  void ChecklistRepository.setActualQty(tripId, ingredientId, value).catch(() => {
    /* см. выше */
  });
}

/** Полная замена факта по походу (гидратация с сервера). */
export function replaceActualQtyCached(tripId: string, value: Record<string, ChecklistActual>): void {
  actualQtyCache.set(tripId, { ...value });
  notify(tripId, 'qty');
  void (async () => {
    try {
      const existing = await ChecklistRepository.loadActualQty(tripId);
      await Promise.all(Object.keys(existing).map((k) => ChecklistRepository.setActualQty(tripId, k, null)));
      await Promise.all(Object.entries(value).map(([k, v]) => ChecklistRepository.setActualQty(tripId, k, v)));
    } catch {
      /* Dexie недоступна */
    }
  })();
}

/** Полная замена «взято» (гидратация с сервера). */
export function replaceBoughtCached(tripId: string, value: Set<string>): void {
  boughtCache.set(tripId, new Set(value));
  notify(tripId, 'bought');
  void ChecklistRepository.setBought(tripId, value).catch(() => { /* см. выше */ });
}

/** Сбросить состояние похода из памяти (выход/удаление). */
export function forgetChecklistCache(tripId: string): void {
  boughtCache.delete(tripId);
  actualQtyCache.delete(tripId);
  hydrated.delete(tripId);
  hydrating.delete(tripId);
  void ChecklistRepository.forgetTrip(tripId).catch(() => {});
}

/**
 * Перечитать ТОЛЬКО флаги «не дослано» из Dexie, не трогая данные в памяти.
 *
 * Смысл: после перезагрузки страницы флаги должны пережить её (как раньше —
 * ключ в localStorage), иначе серверное «пусто» затрёт несинхронизированную
 * правку. Это ровно тот сценарий, который уже чинили (BL-27).
 */
export async function hydrateDirtyFlags(tripId: string): Promise<void> {
  // k1648: WAL означает не досланный клик — его dirty нельзя потерять даже
  // если в Dexie флаг не успел записаться.
  const wal = readBoughtWal(tripId);
  try {
    const [bought, actual] = await Promise.all([
      ChecklistRepository.isDirty(tripId, 'bought'),
      ChecklistRepository.isDirty(tripId, 'actualQty'),
    ]);
    if (bought || wal) dirtyCache.bought.add(tripId); else dirtyCache.bought.delete(tripId);
    if (actual) dirtyCache.actualQty.add(tripId); else dirtyCache.actualQty.delete(tripId);
  } catch {
    /* база недоступна — оставляем как есть */
  }
}

/** Значение факта по продукту из кэша (для тестов и диагностики). */
export function getCachedActualQty(tripId: string, ingredientId: string): ChecklistActual | undefined {
  return actualQtyCache.get(tripId)?.[ingredientId];
}

/**
 * Сбросить только отметку «поднято из базы», сохранив данные в памяти.
 * Нужно, чтобы перечитать флаги dirty после изменения в другой сессии —
 * без потери засеянного кэша.
 */
export function invalidateHydration(tripId: string): void {
  hydrated.delete(tripId);
  hydrating.delete(tripId);
}

/**
 * Залить состояние в кэш НАПРЯМУЮ, без Dexie.
 *
 * Нужно тестам и сценарию «данные уже на устройстве». В приложении
 * использовать {@link hydrateChecklist}, а не это.
 */
export function seedChecklistCache(
  tripId: string,
  bought: Set<string>,
  actualQty?: Record<string, ChecklistActual>,
): void {
  boughtCache.set(tripId, new Set(bought));
  if (actualQty) actualQtyCache.set(tripId, { ...actualQty });
  hydrated.add(tripId);
}
