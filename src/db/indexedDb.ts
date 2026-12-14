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
    // offline-replay-impl (шаг 2): база слияния и журнал авто-решений.
    //
    // Щадящая миграция: v5 НЕ трогает таблицы v1–v4 — данные каталога,
    // «взято» и снимков состава не теряются (проверено тестом с базой v4,
    // заполненной данными). У пользователя в WebView может жить старый
    // документ v4, поэтому версия только добавляет таблицы.
    //
    // Зачем отдельная таблица баз, а не поле в payload: база живёт ДОЛЬШЕ
    // одного элемента очереди (несколько правок → один накопленный снимок) и
    // нужна ещё до отправки — при показе состава офлайн.
    this.version(5).stores({
      syncBase: 'scope, entityType, capturedAt',
      syncJournal: 'id, at, entityType, entityId, outcome',
    });
    /*
     * k1717: у элемента очереди появились deviceId/updatedAt.
     *
     * Новая версия, а не правка старых: в WebView у пользователя может жить
     * база v5, и Dexie применяет только версии ВЫШЕ её текущей. Старые
     * описания v1–v5 не переписываются (это сломало бы уже открытые базы).
     *
     * Миграция не удаляет ни одного элемента: она лишь дописывает поля.
     * updatedAt старых записей = их timestamp (время постановки), deviceId =
     * текущее устройство (очередь принадлежит именно ему).
     */
    this.version(6)
      .stores({
        syncQueue: 'id, entityType, entityId, timestamp, deviceId, updatedAt',
      })
      .upgrade(async (tx) => {
        const deviceId = getDeviceId();
        const rows = await tx.table('syncQueue').toArray();
        for (const row of rows) {
          if (row.deviceId && row.updatedAt) continue;
          // timestamp очереди — микросекунды (SyncQueue.stamp: Date.now()*1000),
          // а updatedAt — миллисекунды: без перевода журнал показал бы год +58 млн.
          const timestampMs = typeof row.timestamp === 'number'
            ? Math.round(row.timestamp / 1000)
            : Date.now();
          await tx.table('syncQueue').update(row.id, {
            deviceId: row.deviceId ?? deviceId,
            updatedAt: row.updatedAt ?? timestampMs,
          });
        }
      });
    /*
     * k1697: решения разбора. Щадящая миграция: v7 не трогает таблицы v1–v6.
     * syncStatus в индексе — чтобы выбрать недосланные без полного скана.
     */
    this.version(7).stores({
      resolutionDecisions: '[nameNorm+decision], nameNorm, decision, syncStatus, updatedAt',
    });
    /*
     * k2926: любимые блюда. Щадящая миграция: v8 не трогает таблицы v1–v7.
     * Ключ [userId+recipeId] повторяет адрес отметки на сервере
     * (PK recipe_favorites) и не смешивает пользователей на одном устройстве.
     */
    this.version(8).stores({
      recipeFavorites: '[userId+recipeId], userId, recipeId, favorite, updatedAt',
    });
  }
}

export const db = new ProvisionDB();