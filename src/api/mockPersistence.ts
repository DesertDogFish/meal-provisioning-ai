/**
 * k1645: персистентный слой mock-состояния (IndexedDB через Dexie).
 *
 * Задача: мок — БАЗА Android-приложения (WebView), а не тестовый стенд. После
 * перезапуска приложения отметки «куплено», чеки, исключения, утверждения и
 * созданные вручную продукты/рецепты обязаны быть на месте. Хранится всё состояние
 * целиком (каталог 452 продукта / 328 рецептов + правки), см. `mockStateSnapshot.ts`.
 *
 * Две версии, которые не надо путать:
 *   1. СХЕМА IndexedDB (Dexie `.version(N)`): таблицы/индексы. Сейчас v1 — одна
 *      таблица `state` с одной строкой-документом. Смена схемы = новая `.version()`
 *      с `.upgrade()`; старые данные Dexie сохраняет.
 *   2. ФОРМАТ документа (`MOCK_STATE_SCHEMA_VERSION`): состав/форма полей состояния.
 *      Миграция v1 → v2 живёт в `mockStateSnapshot.ts` и применяется при гидратации.
 *
 * Изоляция: `mockServer.ts` импортирует модуль СТАТИЧЕСКИ (как и остальные `mock*`),
 * но живёт он в mock-чанке: прод-сборка без `VITE_ENABLE_MOCK=true` не тянет ни
 * `mockServer`, ни этот модуль. `client.ts`/`main.tsx` дополнительно импортируют его
 * динамически (гидратация до первого запроса/рендера).
 *
 * Запись: без debounce — «отметил куплено → сразу reload» не должен терять клик.
 * Коалесцирование: одновременно идёт не больше одной записи, «грязный» флаг
 * досохраняется следующей итерацией.
 * k1646: мутирующий mock-запрос ЖДЁТ записи (`handleRequestAsync` → `flushMockPersist`),
 * а не только флаш на `pagehide`: при убийстве WebView-процесса (свайп из списка
 * задач Android) последние клики терялись. Цена — одна запись в IndexedDB на мутацию.
 */

import Dexie, { type Table } from 'dexie';

import {
  MOCK_SEED_VERSION,
  MOCK_STATE_SCHEMA_VERSION,
  applyMockStateDocument,
  captureMockState,
  resetMockStateToSeed,
  type MockStateData,
} from './mockStateSnapshot';

export const MOCK_DB_NAME = 'ProvisionMockDB';
/** Ключ единственной строки-документа (схема v1: таблица `state`). */
export const MOCK_STATE_ROW_KEY = 'main';

export interface MockStateRow {
  key: string;
  /** Версия ФОРМАТА документа (не версия схемы IndexedDB). */
  schemaVersion: number;
  /** k1646: версия ДЕМО-СИДА, из которого в документе собран каталог (0/нет — до k1646). */
  seedVersion: number;
  savedAt: string;
  data: MockStateData;
}

class MockStateDb extends Dexie {
  state!: Table<MockStateRow, string>;

  constructor() {
    super(MOCK_DB_NAME);
    // Схема v1. Одна строка `main` — так документ обновляется атомарно: не бывает
    // состояния «каталог записан, правки ещё нет».
    this.version(1).stores({ state: 'key' });
  }
}

export type MockHydrationStatus = 'restored' | 'seed' | 'unavailable' | 'error';

let db: MockStateDb | null = null;
let dbBroken = false;
let hydration: Promise<MockHydrationStatus> | null = null;
let hooksInstalled = false;
let pendingWrite = false;
let writing: Promise<void> | null = null;
/** Последний статус гидратации — читается логами/тестами без повторного await. */
let lastStatus: MockHydrationStatus | null = null;

const log = (message: string, ...rest: unknown[]): void => {
  // R10: видно, кто/что/с каким результатом (префикс + факт, без шума в прод).
  // no-console: успешная гидратация — информационный лог, а не предупреждение.
  // eslint-disable-next-line no-console
  console.info('[mock-persist] %s', message, ...rest);
};
const warn = (message: string, ...rest: unknown[]): void => {
  console.warn('[mock-persist] %s', message, ...rest);
};

/** IndexedDB есть? В jsdom без `fake-indexeddb` его нет — персист просто выключен. */
function indexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function getDb(): MockStateDb | null {
  if (dbBroken || !indexedDbAvailable()) return null;
  if (!db) {
    try {
      db = new MockStateDb();
    } catch (error) {
      dbBroken = true;
      warn('IndexedDB недоступна — mock работает без персиста', error);
      return null;
    }
  }
  return db;
}

/** Доступ к БД мока (диагностика/тесты). `null` — IndexedDB недоступна. */
export function mockStateDb(): MockStateDb | null {
  return getDb();
}

export function lastHydrationStatus(): MockHydrationStatus | null {
  return lastStatus;
}

/**
 * Гидратация мока из IndexedDB. Идемпотентна (single-flight): сколько бы веток
 * ни дёрнули, чтение будет одно — иначе два параллельных восстановления перетёрли
 * бы друг друга.
 */
export function hydrateMockState(): Promise<MockHydrationStatus> {
  if (!hydration) {
    hydration = runHydration();
  }
  return hydration;
}

/** Синоним для вызывающих, которым важен не статус, а факт «состояние готово». */
export const ensureMockHydrated = hydrateMockState;

async function runHydration(): Promise<MockHydrationStatus> {
  installMockPersistenceHooks();
  const database = getDb();
  if (!database) {
    lastStatus = 'unavailable';
    return 'unavailable';
  }
  try {
    const row = await database.state.get(MOCK_STATE_ROW_KEY);
    if (!row) {
      // Нормальный первый запуск (и любой тест без сохранённого документа):
      // писать в лог нечего.
      lastStatus = 'seed';
      return 'seed';
    }
    const result = applyMockStateDocument({
      schemaVersion: row.schemaVersion,
      seedVersion: row.seedVersion ?? 0,
      data: row.data,
    });
    if (!result.applied) {
      lastStatus = 'error';
      warn(`документ состояния не применён (${result.reason}), остаюсь на демо-сиде`);
      return 'error';
    }
    lastStatus = 'restored';
    log(
      `состояние восстановлено: секции ${result.sections.length}` +
        (result.migratedFrom != null ? `, миграция формата v${result.migratedFrom} → v${MOCK_STATE_SCHEMA_VERSION}` : '') +
        (result.refreshedFromSeed ? `, каталог обновлён из сида v${result.savedSeedVersion} → v${MOCK_SEED_VERSION}` : ''),
      { savedAt: row.savedAt, products: row.data?.products?.length, trips: row.data?.trips?.length },
    );
    // Переписать в новом формате/с новым seedVersion — следующий reload уже без работы.
    if (result.migratedFrom != null || result.refreshedFromSeed) scheduleMockPersist();
    return 'restored';
  } catch (error) {
    // Битый/слишком новый документ не должен ломать приложение: демо-сид + лог.
    lastStatus = 'error';
    warn('не удалось прочитать состояние из IndexedDB — остаюсь на демо-сиде', error);
    return 'error';
  }
}

/** Запланировать сохранение. Вызывается после каждой мутации мока. */
export function scheduleMockPersist(): void {
  if (!indexedDbAvailable()) return;
  pendingWrite = true;
  if (writing) return;
  writing = drainWrites();
}

/** Дождаться, пока всё «грязное» состояние окажется в IndexedDB (тесты/сброс). */
export async function flushMockPersist(): Promise<void> {
  if (!indexedDbAvailable()) return;
  pendingWrite = true;
  if (!writing) writing = drainWrites();
  await writing;
}

async function drainWrites(): Promise<void> {
  try {
    // Нельзя писать до гидратации: иначе сид из памяти перетрёт сохранённое.
    await hydrateMockState();
  } catch {
    /* гидратация сама пишет лог */
  }
  try {
    const database = getDb();
    if (!database) {
      pendingWrite = false;
      return;
    }
    while (pendingWrite) {
      pendingWrite = false;
      const doc = captureMockState();
      await database.state.put({
        key: MOCK_STATE_ROW_KEY,
        schemaVersion: doc.schemaVersion,
        seedVersion: doc.seedVersion,
        savedAt: doc.savedAt,
        data: doc.data,
      });
    }
  } catch (error) {
    dbBroken = true;
    pendingWrite = false;
    warn('не удалось сохранить состояние mock в IndexedDB', error);
  } finally {
    writing = null;
  }
}

/** Ключи localStorage, которые живут «вокруг» мока (клиентский кэш/буферы). */
const MOCK_LOCAL_STORAGE_PREFIXES = [
  'trip-checklist-', // отметки «взято» и буфер офлайн-записи
  'trip-shopping-', // стадии/исключения закупки
  'trip-detail-cache-',
  'trips-cache-',
  'mockData',
];

function clearMockClientCache(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && MOCK_LOCAL_STORAGE_PREFIXES.some(prefix => key.startsWith(prefix))) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* приватный режим/нет storage — чистить нечего */
  }
}

/**
 * Клиентские кэши пользовательских данных приложения.
 *
 * Сбросить только мок нельзя: приложение держит свою копию отметок/буфера
 * офлайн-записи (Dexie `ProvisionDB` + localStorage), и после reload оно
 * отправило бы её обратно — «сброшенный» демо-поход снова оказался бы с чеками.
 * Каталог (`products`/`recipes`/`trips` в Dexie) НЕ чистим: это кэш серверных
 * справочников, к демо-состоянию он отношения не имеет.
 */
async function clearClientUserData(): Promise<void> {
  try {
    const { db } = await import('../db/indexedDb');
    await Promise.all([
      db.checklistBought.clear(),
      db.checklistActual.clear(),
      db.dirtyFlags.clear(),
      db.compositionCache.clear(),
      db.syncQueue.clear(),
    ]);
  } catch {
    /* IndexedDB приложения недоступна — чистим хотя бы localStorage */
  }
}

/**
 * Сброс мока к демо-состоянию: IndexedDB-документ удаляется, живое состояние
 * возвращается к сиду, клиентский кэш походов/чеклиста чистится.
 *
 * `window.__pvMockReset()` дополнительно перезагружает страницу: экраны уже
 * нарисованы по старым данным, иначе пришлось бы объяснять «почему числа прежние».
 */
export async function resetMockState(): Promise<void> {
  const previous = hydration;
  if (previous) {
    try {
      await previous;
    } catch {
      /* гидратация сама пишет лог */
    }
  }
  if (writing) {
    try {
      await writing;
    } catch {
      /* запись уже сама залогировала ошибку */
    }
  }
  pendingWrite = false;
  resetMockStateToSeed();
  clearMockClientCache();
  await clearClientUserData();
  const database = getDb();
  if (database) {
    try {
      await database.state.delete(MOCK_STATE_ROW_KEY);
    } catch (error) {
      warn('не удалось удалить сохранённое состояние mock', error);
    }
  }
  lastStatus = 'seed';
  hydration = Promise.resolve('seed');
  log('состояние mock сброшено к демо-сиду');
}

declare global {
  interface Window {
    /** k1645: сброс демо-данных мока из консоли/настроек: `await window.__pvMockReset()`. */
    __pvMockReset?: () => Promise<boolean>;
  }
}

/** Мост в консоль браузера/WebView: `window.__pvMockReset()`. */
export function installMockResetBridge(target: Window | undefined = typeof window === 'undefined' ? undefined : window): void {
  if (!target) return;
  target.__pvMockReset = async (): Promise<boolean> => {
    await resetMockState();
    warn('демо-данные мока сброшены, перезагружаю страницу');
    target.location.reload();
    return true;
  };
}

/**
 * Хуки жизненного цикла: сброс-команда и досохранение на уход со страницы
 * (pagehide/visibilitychange — последний шанс записать состояние в WebView).
 */
export function installMockPersistenceHooks(): void {
  if (hooksInstalled || typeof window === 'undefined') return;
  hooksInstalled = true;
  installMockResetBridge(window);
  const flush = (): void => {
    void flushMockPersist();
  };
  window.addEventListener('pagehide', flush);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }
}

/** Тестовая изоляция модульного состояния (hydration/writing/DB-хэндл). */
export function __resetMockPersistenceForTests(): void {
  hydration = null;
  hooksInstalled = false;
  pendingWrite = false;
  writing = null;
  lastStatus = null;
  dbBroken = false;
  try {
    db?.close();
  } catch {
    /* уже закрыта */
  }
  db = null;
}
