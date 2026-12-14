import 'fake-indexeddb/auto';

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { api } from '../api/client';
import { db } from '../db/indexedDb';
import { getLocalVersion, hasCatalogAccess, syncCatalog } from './catalogSync';

/**
 * k316 (вынесено из catalogSync.test.ts, k2847 R8: файл перерос 400 строк):
 * синк каталога стартует ПОСЛЕ появления токена, а сбой входа не должен
 * терять скачанный кэш или версию каталога.
 */

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

import { V1, V2, mockApi, product, recipe, resetCatalogSyncEnv, unauthorized } from './catalogSyncFixtures';

beforeEach(resetCatalogSyncEnv);

/**
 * k316: синк каталога обязан стартовать ПОСЛЕ появления токена, а его сбой —
 * превращаться в состояние 'error' с нетронутым кэшем и нетронутой версией.
 *
 * История k250: syncCatalog() звали в монтировании App, до авторизации, и
 * глушили .catch(() => {}). Каталог оставался пустым, а причины никто не видел.
 */
describe('k316 — синк ждёт входа', () => {
  it('без токена в сеть не ходит и не притворяется «ошибкой»', async () => {
    localStorage.removeItem('accessToken');
    const get = api.get as unknown as ReturnType<typeof vi.fn>;
    mockApi({});

    const state = await syncCatalog();

    expect(get).not.toHaveBeenCalled();
    expect(state.status).toBe('idle');
    expect(state.error).toContain('Вход не выполнен');
    expect(state.recipes).toBe(0);
    expect(await getLocalVersion()).toBeNull();
  });

  it('скачанный кэш без входа остаётся рабочим (офлайн), а не ошибкой', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [product(10)] },
    });
    await syncCatalog();
    vi.clearAllMocks();
    localStorage.removeItem('accessToken');

    const state = await syncCatalog();

    expect(api.get).not.toHaveBeenCalled();
    expect(state.status).toBe('ready');
    expect(state.recipes).toBe(1);
    expect(state.products).toBe(1);
  });

  it('токен появился → следующий вызов наполняет Dexie (рецепты и продукты)', async () => {
    localStorage.removeItem('accessToken');
    mockApi({});
    expect((await syncCatalog()).status).toBe('idle');
    expect(await db.recipes.count()).toBe(0);

    // «Вход состоялся»: LoginPage кладёт accessToken в localStorage, затем refresh().
    localStorage.setItem('accessToken', 'fresh');
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1), recipe(2)], ingredients: [product(10)] },
    });

    const state = await syncCatalog();

    expect(state.status).toBe('ready');
    expect(await db.recipes.count()).toBe(2);
    expect(await db.products.count()).toBe(1);
    expect(await getLocalVersion()).toBe(V1);
  });

  it('401 на версии: кэш и версия целы, статус — idle «нужен вход»', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [] },
    });
    await syncCatalog();

    (api.get as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(await unauthorized());
    const state = await syncCatalog();

    expect(state.status).toBe('idle');
    expect(state.error).toContain('Вход не выполнен');
    expect(state.recipes).toBe(1);
    // Метка версии не сдвинута — после входа докачается дельта, а не всё заново.
    expect(await getLocalVersion()).toBe(V1);
  });

  it('401 на дельте: версия не сдвигается, данные не чистятся', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [] },
    });
    await syncCatalog();

    const err401 = await unauthorized();
    const get = api.get as unknown as ReturnType<typeof vi.fn>;
    // mockApi() выбирает ответ по пути ДО поиска маркера __rejected, поэтому
    // отвергнутый промис там не срабатывает — ставим 401 очередным вызовом.
    get.mockImplementationOnce(() => Promise.resolve({ version: V2 }));
    get.mockImplementationOnce(() => Promise.reject(err401));
    const state = await syncCatalog();

    expect(state.status).toBe('idle');
    expect(await getLocalVersion()).toBe(V1);
    expect(await db.recipes.count()).toBe(1);
  });

  it('исключение при записи → статус error, промис не рвётся', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [] },
    });
    const spy = vi.spyOn(db.recipes, 'bulkPut').mockRejectedValue(new Error('QuotaExceededError'));
    try {
      const state = await syncCatalog();
      expect(state.status).toBe('error');
      expect(state.error).toContain('QuotaExceededError');
      // Версия не записана: следующий запуск докачает с прежней точки.
      expect(await getLocalVersion()).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });


  it('hasCatalogAccess отражает наличие токена', () => {
    expect(hasCatalogAccess()).toBe(true);
    localStorage.removeItem('accessToken');
    expect(hasCatalogAccess()).toBe(false);
  });
});

describe('k316 — выход и повторный вход не теряют версию', () => {
  it('выход (токены удалены) → вход → дельта от прежней версии, без полной перекачки', async () => {
    mockApi({
      '/catalog/version': { version: V1 },
      '/catalog/changes': { since: null, version: V1, full: true, recipes: [recipe(1)], ingredients: [product(10)] },
    });
    await syncCatalog();
    expect(await getLocalVersion()).toBe(V1);

    // AuthProvider.logout: токены чистятся, Dexie (каталог и meta) — нет.
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    expect(await getLocalVersion()).toBe(V1);

    localStorage.setItem('accessToken', 'again');
    mockApi({
      '/catalog/version': { version: V2 },
      '/catalog/changes': { since: V1, version: V2, full: false, recipes: [], ingredients: [] },
    });
    const get = api.get as unknown as ReturnType<typeof vi.fn>;
    get.mockImplementationOnce(() => Promise.resolve({ version: V2 }));
    get.mockImplementationOnce(() => Promise.resolve(
      { since: V1, version: V2, full: false, recipes: [], ingredients: [] },
    ));

    const state = await syncCatalog();

    // Какую версию спросили у дельты — проверяем по последним двум вызовам
    // (mock.calls накапливает и первый, полный, запрос с since: undefined).
    expect(get.mock.calls.slice(-2)).toEqual([
      ['/catalog/version'],
      ['/catalog/changes', { params: { since: V1 } }],
    ]);
    expect(await getLocalVersion()).toBe(V2);
    // Данные не потеряны повторным входом.
    expect(await db.recipes.count()).toBe(1);
    expect(await db.products.count()).toBe(1);
    expect(state.recipes).toBe(1);
  });
});
