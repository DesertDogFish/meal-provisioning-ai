// Схема локальной БД (IndexedDB через Dexie)
import type { ResolutionDecisionKind } from '../types/resolution';
export interface LocalProduct {
  id: string;
  name: string;
  unit: string;
  category: string;
  categoryId?: string;
  packSize?: number;
  roundToPacks?: boolean;
  kcalPer100g?: number;
  pieceWeightG?: number;
  enabled?: boolean;
  emisCode?: string | null;
  createdAt: string;
  updatedAt: string;
  syncStatus: 'synced' | 'pending' | 'conflict';
}

export interface LocalRecipe {
  id: string;
  name: string;
  mealType: string;
  category?: string;
  baseServings: number;
  caloriesPerServing?: number;
  /**
   * V41 (recipe-instructions-ui): текст рецепта, короткое описание и время
   * готовки. Сервер отдаёт их в /catalog/changes — без них офлайн-карточка
   * блюда показывала «рецепт не заполнен» при непустом поле на сервере.
   * Необязательные: записи из старого кэша их не содержат (undefined = не
   * заполнено), null — сервер явно прислал пустое.
   */
  instructions?: string | null;
  description?: string | null;
  cookMinutes?: number | null;
  source: string;
  ingredients: { ingredientId: string; amount: number }[];
  tripId?: string | null;
  createdAt: string;
  updatedAt: string;
  syncStatus: 'synced' | 'pending' | 'conflict';
}

export interface LocalTrip {
  id: string;
  userId: string;
  name: string;
  startDate: string;
  endDate: string;
  defaultPeople: number;
  notes?: string;
  /**
   * trip-workflow-redesign п.2 / B1 (#5): утверждение меню этапа ①.
   * Контракт TripResponse.menuApproved обязан доживать до локального слоя:
   * без этого поля в офлайне «не утверждено» читалось как утверждённое.
   * undefined трактуется как false (новый поход — меню не утверждено).
   */
  menuApproved?: boolean;
  createdAt: string;
  updatedAt: string;
  syncStatus: 'synced' | 'pending' | 'conflict';
}

export interface SyncQueueItem {
  id: string;
  /**
   * Тип сущности. `shopping` и `meal` живут внутри похода — их адреса
   * строит SyncManager (trip-scoped), а не «/shoppings/{id}».
   *
   * `composition` (k388): правка состава приёма офлайн. entityId — «{tripId}/{mealId}»,
   * payload — тело PUT composition (то же, что уходит на сервер в онлайне).
   * Этим же типом помечено состояние модуля (запомненный снимок состава),
   * action при этом — `update`: перед этим бэкенд применяет ещё не досланные
   * правки других приёмов того же похода.
   */
  entityType: 'product' | 'recipe' | 'trip' | 'meal' | 'shopping' | 'checklist' | 'composition' | 'manual'
    // offline-trip-edits (k1681/k1679/k1644): правки экранов похода идут той же
    // очередью — количества, чеки по позициям, общая сумма чека.
    | 'amountOverride' | 'priceOverride' | 'checksGrand';
  entityId: string;
  /**
   * k2926: favorite/unfavorite — личная отметка блюда. Две операции, а не одна
   * «toggle», потому что серверный метод разный (PUT/DELETE); быстрый двойной
   * клик схлопывает противоположную операцию в очереди в одну.
   * k3059: 'move' - перенос/перестановка строки меню (PATCH dayId+position).
   * Отдельно от 'update': у переноса своё тело и свой адрес, а полный PUT
   * приёма (update) не должен его перетирать.
   */
  action: 'create' | 'update' | 'delete' | 'favorite' | 'unfavorite' | 'move';
  payload: Record<string, unknown>;
  timestamp: number;
  retries: number;
  lastError?: string;
  /**
   * offline-replay-impl (шаг 9): HTTP-статус последней неудачи. У сетевой
   * ошибки статуса нет — поле остаётся пустым, и экран честно пишет «сеть».
   */
  lastHttpStatus?: number;
  /** Когда была последняя попытка (мс) — «Попыток: N · последняя 12:40». */
  lastAttemptAt?: number;
  /**
   * Карантин: когда элемент перестали отправлять автоматически. Причина —
   * постоянная ошибка (400/403/422 или исчерпанные попытки слияния на 409).
   * Снимается ТОЛЬКО кнопкой «Повторить» (`SyncQueue.clearQuarantine`).
   */
  stuckAt?: number;
  /** k704: ключ идемпотентности mutation (стабилен при повторах). */
  idempotencyKey?: string;
  /**
   * k1717: кто и когда правил элемент. `deviceId` — стабильный id устройства
   * (`sync/deviceId.ts`), не привязанный к пользователю; `updatedAt` — время
   * последней правки (мс), обновляется при каждом enqueue/updatePayload.
   * Нужны, чтобы при конфликте двух устройств журнал мог сказать, чья правка
   * победила, а повторная постановка в очередь не плодила дубль.
   */
  deviceId: string;
  updatedAt: number;
  /**
   * Задача offline-write-durability (подзадача 2): сервер ответил 401/403.
   * Элемент не теряется — он ждёт повторного входа, а UI показывает причину
   * («требуется вход») вместо «вечной загрузки». Снимается clearAuthWait().
   */
  needsAuth?: boolean;
}

/**
 * k388 (Dexie v4): запомненный снимок состава приёмов похода.
 *
 * Нужен офлайн-режиму модули состава (`useMealCompositionModal`): сама правка
 * уезжает на сервер через `syncQueue`, а здесь лежит последний известный
 * ПОЛНЫЙ ответ composition — иначе офлайн-ввод было бы нечем отрисовать.
 * Ключ `{tripId}/{mealId}`; `{tripId}/*` — походный ответ «после правок»,
 * к которому применяется ответ сервера, пока правки не досланы.
 */
export interface CompositionCacheRow {
  tripId: string;
  snapshot: Record<string, unknown>;
}

/**
 * Задача offline-storage-unify (подзадача 2, Dexie v2): новый владелец данных
 * «взято». Адрес строки — `[tripId+key]`, ровно как в localStorage-ключе
 * `trip-checklist-bought-<tripId>`: поход + продукт.
 */
export interface ChecklistBoughtRow {
  tripId: string;
  /** ingredientId (ключ строки чеклиста) */
  key: string;
  taken: boolean;
  /** когда поставлена отметка — нужно для разрешения конфликтов при синке */
  updatedAt: number;
}

/** Факт. количество по строке чеклиста (что реально купили). */
export interface ChecklistActualRow {
  tripId: string;
  key: string;
  qty: number;
  updatedAt: number;
}

/** Какие области похода не досланы на сервер. */
export interface DirtyFlagRow {
  tripId: string;
  /** bought | actualQty — тот же смысл, что у флагов в tripStaging */
  scope: string;
  dirty: boolean;
  updatedAt: number;
}
/**
 * Задача offline-first-mobile, подзадача 1.
 *
 * Служебная запись в таблице `meta` (Dexie v3). Хранит состояние контракта
 * дельта-синхронизации каталога: с какой версии сервера мы синхронизированы и
 * когда это было.
 *
 * Почему не localStorage: `logout` чистит localStorage целиком, а локальный
 * каталог при этом остаётся валидным кэшем. Если версия лежит рядом с данными
 * (в той же IndexedDB), её нельзя «потерять» отдельно от них — иначе после
 * выхода/входа приложение скачает каталог заново без нужды.
 */
export interface MetaRow {
  /** Ключ настройки. Сейчас используются: catalogVersion, catalogSyncedAt. */
  key: string;
  value: string;
  updatedAt: string;
}

/** Известные ключи meta — чтобы не разводить строковые литералы по коду. */
export const META_KEYS = {
  /** Версия каталога, полученная от сервера (GET /catalog/version). */
  catalogVersion: 'catalogVersion',
  /** ISO-время последней успешной синхронизации каталога. */
  catalogSyncedAt: 'catalogSyncedAt',
} as const;

/**
 * Задача offline-replay-impl, шаг 2 (Dexie v5): база слияния.
 *
 * Снимок состояния сервера ДО ПЕРВОЙ недосланной правки объекта — по нему
 * автосолв отличает «я этот ключ трогал» от «менял кто-то другой»
 * (`tasks/offline-sync-autosolve.md`, «Правило»). Ключ — scope:
 * `composition:<tripId>/<mealId>`, `checklist:<tripId>`, `checklistActual:<tripId>`.
 */
export interface SyncBaseRow {
  /** Адрес объекта, к которому относится база (см. комментарий выше). */
  scope: string;
  entityType: 'composition' | 'checklist' | 'checklistActual';
  /** Данные сервера в формате ответа GET (состав / набор «взято» / карта факта). */
  data: unknown;
  capturedAt: number;
}

/**
 * k1697 (Dexie v7): решение админа по названию разбора.
 *
 * Зачем в локальной БД, а не в localStorage: владелец решил хранить данные
 * разбора локально и синкать на сервер. IndexedDB переживает очистку
 * localStorage при logout, поддерживает адрес [nameNorm+decision] и томбстоуны
 * (syncStatus 'deleted'): удаление офлайн не теряется до отправки.
 */
export interface ResolutionDecisionRow {
  nameNorm: string;
  decision: ResolutionDecisionKind;
  externalName: string;
  updatedAt: number;
  /** synced — на сервере; pending — ждёт PUT; deleted — ждёт DELETE (томбстоун). */
  syncStatus: 'synced' | 'pending' | 'deleted';
}

/**
 * Задача offline-replay-impl, шаг 3 (Dexie v5): журнал решений автопересылки.
 *
 * Пишется на каждый автоматический вердикт (слито/отправлено/снято/застряло),
 * чтобы конфликт не превращался в диалог: решение видно в журнале. Хранятся
 * последние 50 записей (лимит — `syncJournal.ts`).
 */
/**
 * k2926 (Dexie v8): любимые блюда пользователя.
 *
 * Зачем отдельная таблица, а не поле в LocalRecipe: каталог общий и
 * перезаписывается дельтой (catalogSync делает bulkPut), а отметка личная
 * и оптимистичная. Отдельная строка переживает перезапись каталога, а
 * [userId+recipeId] не даёт отметкам одного пользователя протечь к другому
 * на общем устройстве.
 */
export interface RecipeFavoriteRow {
  userId: string;
  recipeId: string;
  favorite: boolean;
  updatedAt: number;
}

export interface SyncJournalRow {
  id: string;
  at: number;
  entityType: string;
  entityId: string;
  outcome: 'sent' | 'merged' | 'dropped' | 'stuck';
  /** «слито: 2 ключа», «сервер удалил объект», «нет базы»… */
  detail?: string;
}
