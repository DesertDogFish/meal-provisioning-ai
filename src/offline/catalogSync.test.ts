import 'fake-indexeddb/auto';

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { api } from '../api/client';
import { db } from '../db/indexedDb';
import { META_KEYS } from '../db/schema';

import { forgetCatalogSync, getLocalVersion, getSyncState, syncCatalog } from './catalogSync';

/**
 * Задача offline-first-mobile, подзадача 3.
 *
 * Ключевые свойства, которые проверяются:
 * - первая загрузка наполняет Dexie (до задачи таблицы были вечно пусты);
 * - повторный вызов с той же версией НЕ качает каталог заново;
 * - дельта добавляет только изменённое;
 * - удалённое на сервере исчезает локально (иначе «призраки» в офлайне);
 * - обрыв не сдвигает версию — следующий запуск докачает.
 */

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

const V1 = '2026-12-04T01:00:00.000000';
const V2 = '2026-12-04T02:00:00.000000';

const recipe = (id: number, name = `Блюдо ${id}`, deletedAt: string | null = null) => ({
  id,
  name,
  mealType: 'DINNER',
  category: 'Гарниры',
  baseServings: 2,
  cookMinutes: 20,
  instructions: '1. Готовить.',
  source: 'MANUAL',
  updatedAt: V1,
  deletedAt,
  ingredients: [{ ingredientId: 1, amount: 0.2 }],
});

const product = (id: number, name = `Продукт ${id}`, deletedAt: string | null = null) => ({
  id,
  name,
  unit: 'KG',
  category: 'Крупы',
  kcalPer100g: 300,
  updatedAt: V1,
  deletedAt,
});

/** Настроить ответы api.get по пути. */
function mockApi(handlers: Record<string, unknown>) {
  (api.get as unknown as ReturnType<typeof vi.fn>).mockImplementation((path: string) => {
    if (path in handlers) return Promise.resolve(handlers[path]);
    return Promise.reject(new Error('unexpected path ' + path));
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  await db.recipes.clear();
  await db.products.clear();
  await db.meta.clear();
});

describe('syncCatalog — первичная загрузка', () => {
  it('наполняет Dexie и запоминает версию', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': {
        since: null, version: V1, full: true,
        recipes: [recipe(1), recipe(2)],
        ingredients: [product(10), product(11)],
      },
    });

    const state = await syncCatalog();

    expect(state.status).toBe('ready');
    expect(state.recipes).toBe(2);
    expect(state.products).toBe(2);
    expect(await getLocalVersion()).toBe(V1);
    // данные реально в Dexie, а не только в состоянии
    expect(await db.recipes.get('1')).toBeDefined();
    expect((await db.products.get('10'))?.name).toBe('Продукт 10');
  });

  it('состав рецепта переносится в локальную запись', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': {
        since: null, version: V1, full: true,
        recipes: [recipe(1)], ingredients: [],
      },
    });
    await syncCatalog();

    const local = await db.recipes.get('1');
    expect(local?.ingredients).toEqual([{ ingredientId: '1', amount: 0.2 }]);
    expect(local?.syncStatus).toBe('synced');
  });
});

describe('syncCatalog — дельта', () => {
  it('та же версия → каталог заново не качается', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': {
        since: null, version: V1, full: true,
        recipes: [recipe(1)], ingredients: [product(10)],
      },
    });
    await syncCatalog();
    vi.clearAllMocks();

    const get = api.get as unknown as ReturnType<typeof vi.fn>;
    get.mockResolvedValue({ version: V1 }); // только version, changes не нужен

    const state = await syncCatalog();

    expect(state.recipes).toBe(1);
    // Второго вызова к /catalog/changes не было — это и есть экономия трафика.
    const paths = get.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(['/catalog/version']);
  });

  it('дельта применяет только изменённое', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': {
        since: null, version: V1, full: true,
        recipes: [recipe(1, 'Старое')], ingredients: [],
      },
    });
    await syncCatalog();

    mockApi({
      '/catalog/version': { version: V2 },
      '/catalog/changes': {
        since: V1, version: V2, full: false,
        recipes: [{ ...recipe(1, 'Новое'), updatedAt: V2 }],
        ingredients: [],
      },
    });
    await syncCatalog();

    expect((await db.recipes.get('1'))?.name).toBe('Новое');
    expect(await getLocalVersion()).toBe(V2);
  });

  it('дельта запрашивается с параметром since', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [] },
    });
    await syncCatalog();
    vi.clearAllMocks();

    mockApi({
      '/catalog/version': { version: V2 },
      '/catalog/changes': { since: V1, version: V2, full: false, recipes: [], ingredients: [] },
    });
    await syncCatalog();

    const get = api.get as unknown as ReturnType<typeof vi.fn>;
    const changesCall = get.mock.calls.find((c) => c[0] === '/catalog/changes');
    expect(changesCall?.[1]).toEqual({ params: { since: V1 } });
  });
});

describe('syncCatalog — удаления', () => {
  it('удалённая на сервере запись исчезает локально', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': {
        since: null, version: V1, full: true,
        recipes: [recipe(1)], ingredients: [product(10)],
      },
    });
    await syncCatalog();
    expect(await db.recipes.get('1')).toBeDefined();

    mockApi({
      '/catalog/version': { version: V2 },
      '/catalog/changes': {
        since: V1, version: V2, full: false,
        recipes: [recipe(1, 'Блюдо 1', V2)],
        ingredients: [product(10, 'Продукт 10', V2)],
      },
    });
    await syncCatalog();

    // Без этого «призрак» удалённого продукта жил бы в офлайне вечно.
    expect(await db.recipes.get('1')).toBeUndefined();
    expect(await db.products.get('10')).toBeUndefined();
  });
});

describe('syncCatalog — обрыв связи', () => {
  it('нет сети → статус error, локальные данные сохранены', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [] },
    });
    await syncCatalog();

    (api.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('offline'));
    const state = await syncCatalog();

    // Каталог уже был — работаем на нём, а не показываем пустоту.
    expect(state.status).toBe('ready');
    expect(state.recipes).toBe(1);
  });

  it('ошибка на первой загрузке → error и пустой каталог', async () => {
    (api.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('offline'));
    const state = await syncCatalog();

    expect(state.status).toBe('error');
    expect(state.error).toContain('offline');
    expect(await getLocalVersion()).toBeNull();
  });

  it('обрыв посреди загрузки не сдвигает версию', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': Promise.reject(new Error('connection reset')),
    });
    const state = await syncCatalog();

    expect(state.status).toBe('error');
    // Версия не записана — следующая попытка скачает с нуля, а не с дыркой.
    expect(await getLocalVersion()).toBeNull();
  });
});

describe('syncCatalog — полная перекачка', () => {
  it('force=true качает заново даже при совпавшей версии', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [] },
    });
    await syncCatalog();
    vi.clearAllMocks();

    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1), recipe(2)], ingredients: [] },
    });
    const state = await syncCatalog({ force: true });

    expect(state.recipes).toBe(2);
  });

  it('полная выдача очищает старый кэш (иначе останутся призраки)', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1), recipe(2)], ingredients: [] },
    });
    await syncCatalog();

    mockApi({
      '/catalog/version': { version: V2 },
      '/catalog/changes': { since: null, version: V2, full: true, recipes: [recipe(3)], ingredients: [] },
    });
    await syncCatalog();

    expect(await db.recipes.get('1')).toBeUndefined();
    expect(await db.recipes.get('3')).toBeDefined();
  });
});

describe('getSyncState / forgetCatalogSync', () => {
  it('пустая БД → idle', async () => {
    const state = await getSyncState();
    expect(state.status).toBe('idle');
    expect(state.recipes).toBe(0);
  });

  it('forgetCatalogSync сбрасывает версию, но не данные', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [] },
    });
    await syncCatalog();

    await forgetCatalogSync();

    expect(await getLocalVersion()).toBeNull();
    expect(await db.recipes.get('1')).toBeDefined();
  });

  it('meta пишется в Dexie, а не в localStorage', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [], ingredients: [] },
    });
    await syncCatalog();

    const row = await db.meta.get(META_KEYS.catalogVersion);
    expect(row?.value).toBe(V1);
  });
});
