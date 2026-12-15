import Dexie, { Table } from 'dexie';

import { getDeviceId } from '../sync/deviceId';

import type {
  ChecklistActualRow,
  CompositionCacheRow,
  ChecklistBoughtRow,
  DirtyFlagRow,
  LocalProduct,
  LocalRecipe,
  LocalTrip,
  MetaRow,
  RecipeFavoriteRow,
  ResolutionDecisionRow,
  SyncBaseRow,
  SyncJournalRow,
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

  /**
   * offline-replay-impl (v5): база слияния и журнал авто-решений.
   * База — снимок сервера «до первой недосланной правки» этого scope.
   */
  syncBase!: Table<SyncBaseRow, string>;
  syncJournal!: Table<SyncJournalRow, string>;

  /**
   * k1697 (v7): решения по разбору названий. Ключ [nameNorm+decision], а не
   * nameNorm: одно название может быть и отложено, и помечено «по вкусу».
   */
  resolutionDecisions!: Table<ResolutionDecisionRow, [string, string]>;

  /** k2926 (v8): личные отметки «блюдо в любимых» — отдельно от общего каталога. */
  recipeFavorites!: Table<RecipeFavoriteRow, [string, string]>;

  /**
   * @param name имя базы. Параметр нужен только тестам миграций: они открывают
   * старую базу v5 под отдельным именем и проверяют, что открытие v6 не теряет
   * очередь. В приложении имя всегда одно — `ProvisionDB`.
   */
  constructor(name = 'ProvisionDB') {
    super(name);
    this.version(1).stores({
      products: 'id, name, category, syncStatus',
      recipes: 'id, name, mealType, tripId, syncStatus',
      trips: 'id, userId, name, syncStatus',
      syncQueue: 'id, entityType, entityId, timestamp',
      auth: 'key',
    });
    this.version(2).stores({
      checklistBought: '[tripId+key], tripId, key, taken',
      checklistActual: '[tripId+key], tripId, key, qty',
      dirtyFlags: '[tripId+scope], tripId, scope, dirty',
    });
    this.version(3).stores({
      meta: 'key',
    });
    this.version(4).stores({
      compositionCache: 'tripId',
    });
    this.version(5).stores({
      syncBase: 'scope, entityType, capturedAt',
      syncJournal: 'id, at, entityType, entityId, outcome',
    });
    this.version(6)
      .stores({
        syncQueue: 'id, entityType, entityId, timestamp, deviceId, updatedAt',
      })
      .upgrade(async (tx) => {
        const deviceId = getDeviceId();
        const rows = await tx.table('syncQueue').toArray();
        for (const row of rows) {
          if (row.deviceId && row.updatedAt) continue;
          const timestampMs = typeof row.timestamp === 'number'
            ? Math.round(row.timestamp / 1000)
            : Date.now();
          await tx.table('syncQueue').update(row.id, {
            deviceId: row.deviceId ?? deviceId,
            updatedAt: row.updatedAt ?? timestampMs,
          });
        }
      });
    this.version(7).stores({
      resolutionDecisions: '[nameNorm+decision], nameNorm, decision, syncStatus, updatedAt',
    });
    this.version(8).stores({
      recipeFavorites: '[userId+recipeId], userId, recipeId, favorite, updatedAt',
    });
  }
}

export const db = new ProvisionDB();