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

/**
 * k1646: версия ДЕМО-СИДА (каталог: продукты, категории, рецепты, цены).
 *
 * Зачем отдельно от схемы: сохранённый документ несёт каталог целиком, поэтому
 * установка с документом не увидела бы новый демо-каталог (появился в k1688) до
 * `__pvMockReset()`, то есть до потери правок. `seedVersion` в документе решает это
 * односторонне: старее текущей → каталог пересобирается из сида, а пользовательские
 * данные (походы, отметки, чеки, правки, созданные вручную позиции) остаются.
 *
 * **Поднимать при любом изменении демо-каталога** (`src/data/mockIngredients.ts`,
 * `mockRecipes*.ts`, `mockProductCategories.ts`, `mockPrices.ts`).
 */
export const MOCK_SEED_VERSION = 1;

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
  /** k1646: версия демо-сида, из которого собран каталог в этом документе (0 — до k1646). */
  seedVersion: number;
  savedAt: string;
  data: MockStateData;
}

export type MockApplyReason = 'invalid' | 'future';

export interface MockApplyResult {
  applied: boolean;
  /** Версия сохранённого документа, если она старее текущей (значит была миграция). */
  migratedFrom?: number;
  /** k1646: каталог пересобран из сида (документ был из более старого демо-сида). */
  refreshedFromSeed?: boolean;
  /** Версия демо-сида сохранённого документа (0 — поля не было). */
  savedSeedVersion?: number;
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
    seedVersion: MOCK_SEED_VERSION,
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

/** id строки состояния как строка (`ing1`, `rec1::ttrip1`); null — не строка. */
function rowId(row: unknown): string | null {
  if (!isRec(row) || row.id == null) return null;
  return String(row.id);
}

/**
 * k1646: каталог из НОВОГО демо-сида + сохранённые строки, которых в сиде нет.
 *
 * Сид выигрывает по своим id (обновление демо-каталога), но созданные пользователем
 * продукты/рецепты и trip-scoped снепшоты (`<id>::t<trip>`) в сиде отсутствуют —
 * их нельзя терять: походы ссылаются на снепшоты, а ручные позиции — на свои продукты.
 * Экспортируется для теста «каталог обновился, правки целы».
 */
export function mergeCatalogWithSeed(saved: unknown[], seed: unknown[]): unknown[] {
  const seedIds = new Set<string>();
  for (const row of seed) {
    const id = rowId(row);
    if (id !== null) seedIds.add(id);
  }
  const extraIds = new Set<string>();
  const extra: unknown[] = [];
  for (const row of saved) {
    const id = rowId(row);
    if (id !== null && seedIds.has(id)) continue; // обновляем из сида
    if (id !== null) {
      if (extraIds.has(id)) continue; // дубль в сохранённом — второй раз не нужен
      extraIds.add(id);
    }
    extra.push(row);
  }
  return [...deepCopy(seed), ...deepCopy(extra)];
}

/**
 * Применение документа к живому состоянию мока (in place).
 *
 * `refreshCatalogFromSeed` (k1646): каталог берётся из ТЕКУЩЕГО демо-сида, к нему
 * добавляются сохранённые строки, которых в сиде нет. Походы, пользователи и все
 * пользовательские правки при этом приходят из документа — сид их не трогает.
 */
function applyMockStateData(data: MockStateData, refreshCatalogFromSeed = false): string[] {
  const sections: string[] = [];
  const seed = refreshCatalogFromSeed ? seedStateData() : null;
  const catalog = (saved: unknown[], seedRows: unknown[]): unknown[] =>
    seed ? mergeCatalogWithSeed(saved, seedRows) : saved;

  if (replaceArray(products, catalog(data.products, seed?.products ?? []))) sections.push('products');
  if (replaceArray(categories, catalog(data.categories, seed?.categories ?? []))) sections.push('categories');
  if (replaceArray(recipes, catalog(data.recipes, seed?.recipes ?? []))) sections.push('recipes');
  if (replaceArray(trips, data.trips)) sections.push('trips');
  if (replaceArray(prices, catalog(data.prices, seed?.prices ?? []))) sections.push('prices');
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
 *
 * k1646: если документ собран из более старого демо-сида (`seedVersion`), каталог
 * пересобирается из текущего сида; пользовательские данные остаются из документа.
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

  // Документы до k1646 поля не имели → 0 → один обновляющий проход каталога.
  const savedSeedVersion = num((doc as Rec).seedVersion, 0);
  const refreshedFromSeed = savedSeedVersion < MOCK_SEED_VERSION;
  const sections = applyMockStateData(data, refreshedFromSeed);
  return {
    applied: true,
    migratedFrom: from < MOCK_STATE_SCHEMA_VERSION ? from : undefined,
    refreshedFromSeed,
    savedSeedVersion,
    sections,
  };
}

/** Сброс мока к демо-состоянию (без записи в хранилище — это делает вызывающий). */
export function resetMockStateToSeed(): void {
  applyMockStateData(seedStateData());
}
