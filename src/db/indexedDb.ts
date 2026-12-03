import Dexie, { Table } from 'dexie';

import type {
  ChecklistActualRow,
  ChecklistBoughtRow,
  DirtyFlagRow,
  LocalProduct,
  LocalRecipe,
  LocalTrip,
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
  }
}

export const db = new ProvisionDB();