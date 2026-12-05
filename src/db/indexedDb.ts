import Dexie, { Table } from 'dexie';

import type {
  ChecklistActualRow,
  CompositionCacheRow,
  ChecklistBoughtRow,
  DirtyFlagRow,
  LocalProduct,
  LocalRecipe,
  LocalTrip,
  MetaRow,
  SyncQueueItem,
} from './schema';

export class ProvisionDB extends Dexie {
  products!: Table<LocalProduct, string>;
  recipes!: Table<LocalRecipe, string>;
  trips!: Table<LocalTrip, string>;
  syncQueue!: Table<SyncQueueItem, string>;

  auth!: Table<{ key: string; accessToken: string; refreshToken: string; savedAt: number }, string>;

  // Задача offline-storage-unify (v2): новый владелец «взято»/факта.
  checklistBought!: Table<ChecklistBoughtRow, [string, string]>;
  checklistActual!: Table<ChecklistActualRow, [string, string]>;
  dirtyFlags!: Table<DirtyFlagRow, [string, string]>;

  // Задача offline-first-mobile (v3): состояние синхронизации каталога.
  meta!: Table<MetaRow, string>;

  /** k388 (v4): запомненный снимок состава приёма — чтобы правка офлайн не пропала. */
  compositionCache!: Table<CompositionCacheRow, string>;

  constructor() {
    super('ProvisionDB');
    this.version(1).stores({
      products: 'id, name, category, syncStatus',
      recipes: 'id, name, mealType, tripId, syncStatus',
      trips: 'id, userId, name, syncStatus',
      syncQueue: 'id, entityType, entityId, timestamp',
      auth: 'key',
    });
    // Задача offline-storage-unify (подзадача 2): новый владелец данных «взято»
    // и факт. количества. Щадящая миграция: Dexie не трогает старые таблицы,
    // поэтому открытие v1 → v2 не теряет данные (проверено тестом).
    //
    // Составной ключ [tripId+key] — это РОВНО тот же адрес строки, что и в
    // localStorage-ключах trip-checklist-bought-<tripId>: поход + продукт.
    // Отдельные таблицы (а не одна) потому что это разные типы данных с
    // разным жизненным циклом и разной синхронизацией на бэкенде.
    this.version(2).stores({
      checklistBought: '[tripId+key], tripId, key, taken',
      checklistActual: '[tripId+key], tripId, key, qty',
      dirtyFlags: '[tripId+scope], tripId, scope, dirty',
    });
    // Задача offline-first-mobile (подзадача 1): служебная таблица для контракта
    // дельта-синхронизации и состояния первичной загрузки.
    //
    // Зачем отдельная таблица, а не localStorage: версия каталога и признак
    // «загрузка начата» должны переживать очистку localStorage (приложение
    // сбрасывает её при logout, а каталог при этом остаётся валидным кэшем).
    //
    // Щадящая миграция: v3 не трогает таблицы v1/v2 — данные не теряются.
    this.version(3).stores({
      meta: 'key',
    });
    // k388: снимок состава приёма (офлайн-правки). Щадящая миграция: v4 не
    // трогает таблицы v1–v3 — данные каталога и «взято» не теряются.
    //
    // Зачем хранить снимок, если правка и так в syncQueue: очередь хранит ТЕЛО
    // PUT (id и состав), а модалке нужен ответ целиком — имена, единицы,
    // ккал. Без снимка офлайн-ввод было бы нечем показать.
    this.version(4).stores({
      compositionCache: 'tripId',
    });
  }
}

export const db = new ProvisionDB();