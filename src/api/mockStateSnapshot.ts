/**
 * k1645: снимок mock-состояния и его восстановление — БЕЗ IndexedDB.
 *
 * Зачем отдельный модуль: сериализацию состояния мока и миграцию формата нужно
 * проверять unit-тестами в чистом Node (без fake-indexeddb и без браузера), а
 * хранилище (Dexie/IndexedDB) — отдельная ответственность (`mockPersistence.ts`).
 *
 * Главное правило применения: только IN PLACE. Массивы/объекты состояния
 * экспортируются как живые ES-привязки, и все `mock*` модули держат ссылку на них;
 * переприсваивание `products = restored` оставило бы весь остальной мок на старом
 * массиве (иначе пришлось бы переписать половину слоя).
 *
 * Формат документа — с версией:
 *   v1 — только пользовательские правки (каталог/рецепты/походы брались из сида);
 *   v2 — ВСЁ состояние (каталог продуктов и рецептов, походы, цены, справочники) —
 *        решение владельца 10.12.2026 для базы Android-приложения (WebView).
 * Документ v1, найденный в WebView после обновления, применяется поверх сида
 * (`migrateV1ToV2`): пользовательские отметки не теряются, каталог приходит из сида.
 */

import {
  mockIngredients,
  mockPrices,
  mockProductCategories,
  mockRecipes,
  mockTrips,
} from '../data/mockData';

import {
  SEED_USERS,
  categories,
  checklistActualQty,
  checklistBought,
  manualItems,
  priceOverrides,
  prices,
  products,
  recipes,
  removedItems,
  restoreMockSequences,
  shoppingExcluded,
  snapshotMockSequences,
  substitutions,
  trips,
  users,
  type MockSequences,
} from './mockState';
import { restoreMockSyncState, seedMockSyncState, snapshotMockSyncState, type MockSyncState } from './mockSync';
import {
  restoreStagingState,
  seedStagingState,
  snapshotStagingState,
  type MockStagingState,
} from './mockStaging';

/** Текущая версия формата документа. Поднимать при изменении набора/формы полей. */
export const MOCK_STATE_SCHEMA_VERSION = 2;

/** Полное состояние мока в персистентном виде (ключи — по владельцам в `mockState`). */
export interface MockStateData {
  products: unknown[];
  categories: unknown[];
  recipes: unknown[];
  trips: unknown[];
  prices: unknown[];
  users: unknown[];
  priceOverrides: Record<string, unknown>;
  shoppingExcluded: Record<string, unknown>;
  checklistBought: Record<string, unknown>;
  checklistActualQty: Record<string, unknown>;
  substitutions: Record<string, unknown>;
  removedItems: Record<string, unknown>;
  manualItems: Record<string, unknown>;
  sequences: MockSequences;
  staging: MockStagingState | null;
  integrations: MockSyncState | null;
}

export interface MockStateDocument {
  schemaVersion: number;
  savedAt: string;
  data: MockStateData;
}

export type MockApplyReason = 'invalid' | 'future';

export interface MockApplyResult {
  applied: boolean;
  /** Версия сохранённого документа, если она старее текущей (значит была миграция). */
  migratedFrom?: number;
  reason?: MockApplyReason;
  /** Какие секции реально восстановлены — для лога (R10: видно, что применилось). */
  sections: string[];
}

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Массив объектов (строки состояния) — иначе секция считается повреждённой. */
const isRowArray = (v: unknown): v is unknown[] =>
  Array.isArray(v) && v.every(row => isRec(row));

function deepCopy<T>(value: T): T {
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
function replaceArray<T>(target: T[], next: unknown): boolean {
  if (!Array.isArray(next)) return false;
  target.splice(0, target.length, ...(next as T[]));
  return true;
}

/** Замена содержимого живого объекта-словаря. */
function replaceRecord(target: Record<string, unknown>, next: unknown): boolean {
  if (!isRec(next)) return false;
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, next);
  return true;
}

/**
 * Скелет документа из ДЕМО-СИДА (эталон). Отдельная функция, а не capture:
 * миграция и сброс обязаны получить сид независимо от текущего состояния.
 */
function seedStateData(): MockStateData {
  // Глубокая копия: демо-сид — эталон, его нельзя отдавать моку «по ссылке»
  // (иначе пользовательские правки осели бы в самом сиде и reset ничего не сбрасывал).
  return deepCopy<MockStateData>({
    products: [...mockIngredients],
    categories: [...mockProductCategories],
    recipes: [...mockRecipes],
    trips: [...mockTrips],
    prices: [...mockPrices],
    users: SEED_USERS.map(u => ({ ...u })),
    priceOverrides: {},
    shoppingExcluded: {},
    checklistBought: {},
    checklistActualQty: {},
    substitutions: {},
    removedItems: {},
    manualItems: {},
    sequences: { substitution: 1, removed: 1, manual: 1 },
    staging: seedStagingState(),
    integrations: seedMockSyncState(),
  });
}

/** Снимок текущего состояния мока (глубокая копия — документ переживает мутации). */
export function captureMockState(): MockStateDocument {
  return {
    schemaVersion: MOCK_STATE_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    data: deepCopy<MockStateData>({
      products,
      categories,
      recipes,
      trips,
      prices,
      users,
      priceOverrides,
      shoppingExcluded,
      checklistBought,
      checklistActualQty,
      substitutions,
      removedItems,
      manualItems,
      sequences: snapshotMockSequences(),
      staging: snapshotStagingState(),
      integrations: snapshotMockSyncState(),
    }),
  };
}

/** Максимальный числовой суффикс id среди восстановленных строк (`sub-12` → 12). */
function maxIdSuffix(record: Record<string, unknown>, re: RegExp): number {
  let max = 0;
  for (const rows of Object.values(record)) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!isRec(row)) continue;
      const m = re.exec(String(row.id ?? ''));
      if (m) max = Math.max(max, Number(m[1]) || 0);
    }
  }
  return max;
}

const num = (v: unknown, fallback = 1): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
};

/** Форма документа v2: всё, чего нет/что битое, получает безопасный дефолт. */
function normalizeMockStateData(raw: unknown): MockStateData | null {
  if (!isRec(raw)) return null;
  const seed = seedStateData();
  const rows = (value: unknown, fallback: unknown[]) => (isRowArray(value) ? value : fallback);
  const maps = (value: unknown) => (isRec(value) ? value : {});
  const seq = isRec(raw.sequences) ? raw.sequences : {};
  return {
    products: rows(raw.products, seed.products),
    categories: rows(raw.categories, seed.categories),
    recipes: rows(raw.recipes, seed.recipes),
    trips: rows(raw.trips, seed.trips),
    prices: rows(raw.prices, seed.prices),
    users: rows(raw.users, seed.users),
    priceOverrides: maps(raw.priceOverrides),
    shoppingExcluded: maps(raw.shoppingExcluded),
    checklistBought: maps(raw.checklistBought),
    checklistActualQty: maps(raw.checklistActualQty),
    substitutions: maps(raw.substitutions),
    removedItems: maps(raw.removedItems),
    manualItems: maps(raw.manualItems),
    sequences: {
      substitution: num(seq.substitution),
      removed: num(seq.removed),
      manual: num(seq.manual),
    },
    staging: isRec(raw.staging) && Array.isArray((raw.staging as Rec).recipes)
      ? (raw.staging as unknown as MockStagingState)
      : null,
    integrations: isRec(raw.integrations) ? (raw.integrations as unknown as MockSyncState) : null,
  };
}

/**
 * Миграция v1 → v2: в v1 хранились ТОЛЬКО пользовательские правки, остальное
 * достраивается из демо-сида. Отметки/чеки/исключения переживают апдейт.
 */
function migrateV1ToV2(raw: Rec): MockStateData {
  const seed = seedStateData();
  const maps = (value: unknown) => (isRec(value) ? value : {});
  return {
    ...seed,
    priceOverrides: maps(raw.priceOverrides),
    shoppingExcluded: maps(raw.shoppingExcluded),
    checklistBought: maps(raw.checklistBought),
    checklistActualQty: maps(raw.checklistActualQty),
    substitutions: maps(raw.substitutions),
    removedItems: maps(raw.removedItems),
    manualItems: maps(raw.manualItems),
    sequences: isRec(raw.sequences)
      ? {
          substitution: num(raw.sequences.substitution),
          removed: num(raw.sequences.removed),
          manual: num(raw.sequences.manual),
        }
      : seed.sequences,
  };
}

function migrateMockStateData(raw: Rec, fromVersion: number): MockStateData | null {
  if (fromVersion <= 1) return migrateV1ToV2(raw);
  return normalizeMockStateData(raw);
}

/** Применение документа к живому состоянию мока (in place). */
function applyMockStateData(data: MockStateData): string[] {
  const sections: string[] = [];
  if (replaceArray(products, data.products)) sections.push('products');
  if (replaceArray(categories, data.categories)) sections.push('categories');
  if (replaceArray(recipes, data.recipes)) sections.push('recipes');
  if (replaceArray(trips, data.trips)) sections.push('trips');
  if (replaceArray(prices, data.prices)) sections.push('prices');
  if (replaceArray(users, data.users)) sections.push('users');
  if (replaceRecord(priceOverrides, data.priceOverrides)) sections.push('priceOverrides');
  if (replaceRecord(shoppingExcluded, data.shoppingExcluded)) sections.push('shoppingExcluded');
  if (replaceRecord(checklistBought, data.checklistBought)) sections.push('checklistBought');
  if (replaceRecord(checklistActualQty, data.checklistActualQty)) sections.push('checklistActualQty');
  if (replaceRecord(substitutions, data.substitutions)) sections.push('substitutions');
  if (replaceRecord(removedItems, data.removedItems)) sections.push('removedItems');
  if (replaceRecord(manualItems, data.manualItems)) sections.push('manualItems');

  // Счётчики — максимум из сохранённого и реально занятых id (иначе дубль id).
  restoreMockSequences({
    substitution: Math.max(data.sequences.substitution, maxIdSuffix(substitutions, /^sub-(\d+)$/)),
    removed: Math.max(data.sequences.removed, maxIdSuffix(removedItems, /^rmv-(\d+)$/)),
    manual: Math.max(data.sequences.manual, maxIdSuffix(manualItems, /^mi-(\d+)$/)),
  });
  sections.push('sequences');

  if (data.staging) {
    restoreStagingState(data.staging);
    sections.push('staging');
  }
  if (data.integrations) {
    restoreMockSyncState(data.integrations);
    sections.push('integrations');
  }
  return sections;
}

/**
 * Применить сохранённый документ к моку.
 *
 * Терпимость к данным: битый/слишком новый документ НЕ применяется (мок остаётся
 * на сиде) — терять демо-данные из-за одного испорченного документа хуже, чем
 * один раз показать сид.
 */
export function applyMockStateDocument(doc: unknown): MockApplyResult {
  const outer = isRec(doc);
  if (!outer) return { applied: false, reason: 'invalid', sections: [] };
  const from = num(doc && (doc as Rec).schemaVersion, 1);
  if (from > MOCK_STATE_SCHEMA_VERSION) return { applied: false, reason: 'future', sections: [] };

  const rawData = 'data' in doc ? doc.data : doc; // v1 мог быть без обёртки
  if (!isRec(rawData)) return { applied: false, reason: 'invalid', sections: [] };
  const data = migrateMockStateData(rawData as Rec, from);
  if (!data) return { applied: false, reason: 'invalid', sections: [] };
  const sections = applyMockStateData(data);
  return {
    applied: true,
    migratedFrom: from < MOCK_STATE_SCHEMA_VERSION ? from : undefined,
    sections,
  };
}

/** Сброс мока к демо-состоянию (без записи в хранилище — это делает вызывающий). */
export function resetMockStateToSeed(): void {
  applyMockStateData(seedStateData());
}
