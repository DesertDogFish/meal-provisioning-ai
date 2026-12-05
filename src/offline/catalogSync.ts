import { api } from '../api/client';
import { db } from '../db/indexedDb';
import { META_KEYS, type LocalProduct, type LocalRecipe, type MetaRow } from '../db/schema';

/**
 * Задача offline-first-mobile, подзадача 3: первичная загрузка и дельта каталога.
 *
 * Зачем: до этой задачи `db.products`/`db.recipes` были вечно пусты — схема
 * есть, записей никто не клал. То есть офлайн показывал пустые списки.
 *
 * Контракт (подзадача 2): `GET /catalog/version` — лёгкий запрос версии,
 * `GET /catalog/changes?since=` — только изменённое. Полную перекачку на каждом
 * старте не делаем: каталог 500+ блюд с текстом рецептов — это мегабайты.
 *
 * Принципы:
 * - **Сервер — правда.** Дельта перезаписывает локальные записи по id;
 *   локальные правки отправляются отдельно (очередь синка), а не сливаются здесь.
 * - **Удаление приходит явно.** Запись с `deletedAt` удаляется из Dexie;
 *   без этого удалённый продукт оставался бы в офлайн-списке вечно.
 * - **Обрыв не портит.** Версия пишется ТОЛЬКО после успешной записи всех
 *   пачек. Если загрузка прервалась, следующая попытка скачает с прежней версии.
 * - **Один путь записи.** Каталог «сервер → Dexie» пишет ТОЛЬКО этот файл.
 *   OfflineRecipeRepository/OfflineProductRepository.save пишут локальные правки
 *   пользователя и ставят их в очередь синка — это другой контракт; их sync()
 *   намеренно пуст, чтобы не появилось второго владельца дельты.
 * - **Без токена — не стучимся (k316).** /catalog/version — защищённый эндпоинт:
 *   запрос без токена получает 401, интерсептор делает бесполезный refresh и
 *   сеет шум. Синк ждёт появления токена и, если его нет, честно возвращает
 *   'idle' с причиной, а не пустой кэш и не «ошибку сети».
 */

/** Состояние загрузки — для UI (подзадача 8) и тестов. */
export interface CatalogSyncState {
  status: 'idle' | 'running' | 'ready' | 'error';
  /** Сколько записей всего в локальном каталоге. */
  recipes: number;
  products: number;
  /** Версия, с которой мы синхронизированы. */
  version: string | null;
  /** ISO-время последней успешной синхронизации. */
  syncedAt: string | null;
  /** Сообщение ошибки, если status === 'error'. */
  error: string | null;
}

interface ChangedRecipeDto {
  id: number | string;
  name: string;
  mealType: string;
  category?: string | null;
  baseServings?: number | null;
  cookMinutes?: number | null;
  instructions?: string | null;
  description?: string | null;
  source?: string | null;
  sourceUrl?: string | null;
  sourceName?: string | null;
  updatedAt: string;
  deletedAt?: string | null;
  ingredients?: Array<{ ingredientId: number | string; amount: number }>;
}

interface ChangedIngredientDto {
  id: number | string;
  name: string;
  nameNorm?: string;
  unit: string;
  category?: string | null;
  kcalPer100g?: number | null;
  pieceWeightG?: number | null;
  packSize?: number | null;
  roundToPacks?: boolean | null;
  updatedAt: string;
  deletedAt?: string | null;
}

interface ChangesDto {
  since: string | null;
  version: string | null;
  full: boolean;
  recipes: ChangedRecipeDto[];
  ingredients: ChangedIngredientDto[];
}

interface VersionDto {
  version: string | null;
  recipesCount?: number;
  ingredientsCount?: number;
}

/** Размер пачки записи в Dexie: одна транзакция на 500 записей тяжёлая. */
const WRITE_CHUNK = 100;

async function getMeta(key: string): Promise<string | null> {
  const row = await db.meta.get(key);
  return row?.value ?? null;
}

async function setMeta(key: string, value: string): Promise<void> {
  const row: MetaRow = { key, value, updatedAt: new Date().toISOString() };
  await db.meta.put(row);
}

/** Локальная версия каталога (null — каталог ещё не скачивался). */
export async function getLocalVersion(): Promise<string | null> {
  return getMeta(META_KEYS.catalogVersion);
}

/** Текущее состояние для UI. */
export async function getSyncState(): Promise<CatalogSyncState> {
  const [version, syncedAt, recipes, products] = await Promise.all([
    getMeta(META_KEYS.catalogVersion),
    getMeta(META_KEYS.catalogSyncedAt),
    db.recipes.count(),
    db.products.count(),
  ]);
  return {
    status: recipes > 0 || products > 0 ? 'ready' : 'idle',
    recipes,
    products,
    version,
    syncedAt,
    error: null,
  };
}

/**
 * Синхронизировать каталог.
 *
 * @param opts.force полная перекачка, даже если версия совпала
 * @param opts.onProgress вызывается после каждой пачки записей
 */
export async function syncCatalog(opts: {
  force?: boolean;
  onProgress?: (state: CatalogSyncState) => void;
} = {}): Promise<CatalogSyncState> {
  // k316: сбой записи (квота IndexedDB, битый DTO) тоже обязан стать состоянием,
  // а не отвергнутым промисом — иначе подписчики не узнают о конце синка.
  let result: CatalogSyncState;
  try {
    result = await syncCatalogInner(opts);
  } catch (err) {
    result = failedState(await getSyncState(), err);
  }
  // Фикс 04.12.2026: баннеру нужно узнать о завершении синка, иначе он держит
  // состояние, прочитанное ДО старта, и висит в «каталог не загружен».
  emitCatalogSyncDone(result);
  return result;
}

/** Слушатели завершения синка каталога (баннер готовности офлайна). */
const syncDoneListeners = new Set<(state: CatalogSyncState) => void>();

/** Подписаться на завершение синка. Возвращает отписку. */
export function onCatalogSyncDone(listener: (state: CatalogSyncState) => void): () => void {
  syncDoneListeners.add(listener);
  return () => { syncDoneListeners.delete(listener); };
}

function emitCatalogSyncDone(state: CatalogSyncState): void {
  syncDoneListeners.forEach((listener) => {
    try { listener(state); } catch { /* подписчик не должен ломать синк */ }
  });
}

/**
 * k316: есть ли сейчас доступ (токен), с которым имеет смысл просить каталог.
 *
 * Токен живёт в localStorage (и дублируется в Dexie на случай очистки первого —
 * см. AuthProvider.load). Один этот признак достаточен: AuthProvider выставляет
 * user ТОЛЬКО после того, как токен лёг в хранилище, а LoginPage пишет
 * localStorage, затем Dexie, затем refresh(). Dexie-ветка здесь была бы вторым
 * источником правды о сессии, поэтому её нет.
 */
export function hasCatalogAccess(): boolean {
  try {
    return Boolean(localStorage.getItem('accessToken'));
  } catch {
    // localStorage недоступен (приватный режим / worker) — пусть решает сеть.
    return true;
  }
}

function isUnauthorized(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { status?: number }).status === 401);
}

/** Состояние «синк запускали без токена» — не сбой сети, ждём входа. */
const NOT_AUTHORIZED = 'Вход не выполнен — каталог будет скачан после входа';

/**
 * k316: сбой не должен ронять синк молчанием.
 *
 * Раньше App.tsx вызывал syncCatalog() в монтировании (до авторизации) и
 * глушил 401 через .catch(() => {}). Теперь вызывающий не обязан ловить
 * исключения: любой сбой становится состоянием 'error' с причиной, а данные
 * в Dexie остаются нетронутыми — баннер готовности покажет «Повторить»
 * (syncCatalog({ force: true })).
 */
function failedState(state: CatalogSyncState, err: unknown): CatalogSyncState {
  return {
    ...state,
    status: 'error',
    error: err instanceof Error ? err.message : String(err ?? 'Не удалось загрузить каталог'),
  };
}

async function syncCatalogInner(opts: {
  force?: boolean;
  onProgress?: (state: CatalogSyncState) => void;
} = {}): Promise<CatalogSyncState> {
  // k316: 0) без токена в сеть не идём — защищённый /catalog/version ответит 401,
  // а интерсептор впустую дёрнет refresh и завершит сессию. Ждём вход: вызов
  // повторит CatalogSync на появлении user (App.tsx) или баннер/повтор по сети.
  if (!hasCatalogAccess()) {
    const state = await getSyncState();
    // Уже скачанный кэш валиден и без сети — это офлайн-режим, а не ошибка.
    return state.recipes > 0 || state.products > 0
      ? { ...state, status: 'ready', error: null }
      : { ...state, status: 'idle', error: NOT_AUTHORIZED };
  }

  // 1) Лёгкий запрос версии. Если совпала — не качаем ничего.
  let server: VersionDto;
  try {
    server = await api.get<VersionDto>('/catalog/version');
  } catch (err) {
    if (isUnauthorized(err)) {
      // Токен протух между проверкой и запросом. Версию НЕ трогаем: кэш остаётся
      // валидным, а после нового входа дельта догонит изменения.
      return { ...(await getSyncState()), status: 'idle', error: NOT_AUTHORIZED };
    }
    // Нет сети: работаем на том, что уже лежит локально.
    const state = await getSyncState();
    return { ...state, status: state.recipes > 0 ? 'ready' : 'error',
      error: err instanceof Error ? err.message : 'Нет сети' };
  }

  const local = await getMeta(META_KEYS.catalogVersion);
  if (!opts.force && local != null && server.version === local) {
    const state = await getSyncState();
    return { ...state, status: state.recipes > 0 ? 'ready' : 'idle' };
  }

  // 2) Дельта (или полная выдача, если локальной версии нет).
  let changes: ChangesDto;
  try {
    changes = await api.get<ChangesDto>('/catalog/changes', {
      params: local ? { since: local } : undefined,
    });
  } catch (err) {
    const state = await getSyncState();
    // k316: 401 на дельте — это «нужен вход», а не «каталог сломан»: метка
    // версии в meta НЕ сдвигается, и после входа докачивается ровно дельта.
    if (isUnauthorized(err)) return { ...state, status: 'idle', error: NOT_AUTHORIZED };
    return { ...state, status: 'error',
      error: err instanceof Error ? err.message : 'Не удалось загрузить каталог' };
  }

  // Полная выдача — значит локальный кэш мог разъехаться: чистим перед записью.
  if (changes.full) {
    await db.transaction('rw', db.recipes, db.products, async () => {
      await db.recipes.clear();
      await db.products.clear();
    });
  }

  // 3) Запись пачками. Версия пишется только после успеха всех пачек.
  await writeRecipes(changes.recipes ?? []);
  await writeProducts(changes.ingredients ?? []);

  if (changes.version) {
    await setMeta(META_KEYS.catalogVersion, changes.version);
    await setMeta(META_KEYS.catalogSyncedAt, new Date().toISOString());
  }

  const state = await getSyncState();
  const ready: CatalogSyncState = { ...state, status: 'ready' };
  opts.onProgress?.(ready);
  return ready;
}

async function writeRecipes(list: ChangedRecipeDto[]): Promise<void> {
  for (const chunk of chunked(list, WRITE_CHUNK)) {
    await db.transaction('rw', db.recipes, async () => {
      const alive: LocalRecipe[] = [];
      const gone: string[] = [];
      for (const r of chunk) {
        const id = String(r.id);
        if (r.deletedAt) {
          gone.push(id);
          continue;
        }
        alive.push(toLocalRecipe(r));
      }
      if (gone.length > 0) await db.recipes.bulkDelete(gone);
      if (alive.length > 0) await db.recipes.bulkPut(alive);
    });
  }
}

async function writeProducts(list: ChangedIngredientDto[]): Promise<void> {
  for (const chunk of chunked(list, WRITE_CHUNK)) {
    await db.transaction('rw', db.products, async () => {
      const alive: LocalProduct[] = [];
      const gone: string[] = [];
      for (const p of chunk) {
        const id = String(p.id);
        if (p.deletedAt) {
          gone.push(id);
          continue;
        }
        alive.push(toLocalProduct(p));
      }
      if (gone.length > 0) await db.products.bulkDelete(gone);
      if (alive.length > 0) await db.products.bulkPut(alive);
    });
  }
}

/** DTO сервера → локальная запись. syncStatus 'synced': данные пришли с сервера. */
function toLocalRecipe(r: ChangedRecipeDto): LocalRecipe {
  return {
    id: String(r.id),
    name: r.name,
    mealType: r.mealType,
    category: r.category ?? undefined,
    baseServings: r.baseServings ?? 2,
    // V41: инструкции/описание/время готовки — часть RecipeResponse; без переноса
    // офлайн-карточка блюда врала бы «рецепт не заполнен». null сохраняем как null.
    instructions: r.instructions ?? null,
    description: r.description ?? null,
    cookMinutes: r.cookMinutes ?? null,
    source: r.source ?? 'MANUAL',
    ingredients: (r.ingredients ?? []).map((i) => ({
      ingredientId: String(i.ingredientId),
      amount: i.amount,
    })),
    createdAt: r.updatedAt,
    updatedAt: r.updatedAt,
    syncStatus: 'synced',
  };
}

function toLocalProduct(p: ChangedIngredientDto): LocalProduct {
  return {
    id: String(p.id),
    name: p.name,
    unit: p.unit,
    category: p.category ?? '',
    packSize: p.packSize ?? undefined,
    roundToPacks: p.roundToPacks ?? undefined,
    kcalPer100g: p.kcalPer100g ?? undefined,
    pieceWeightG: p.pieceWeightG ?? undefined,
    createdAt: p.updatedAt,
    updatedAt: p.updatedAt,
    syncStatus: 'synced',
  };
}

function* chunked<T>(list: T[], size: number): Generator<T[]> {
  for (let i = 0; i < list.length; i += size) {
    yield list.slice(i, i + size);
  }
}

/**
 * Сбросить курс дельты. ТОЛЬКО для явного сброса/тестов — и НЕ для logout:
 * выход не должен приводить к повторной полной перекачке каталога (k316, п.4).
 * Каталог общий для всех пользователей, а версия лежит в той же IndexedDB,
 * рядом с данными (см. MetaRow в db/schema.ts), поэтому переживает выход.
 */
export async function forgetCatalogSync(): Promise<void> {
  await db.meta.bulkDelete([META_KEYS.catalogVersion, META_KEYS.catalogSyncedAt]);
}
