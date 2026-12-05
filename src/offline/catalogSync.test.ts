import 'fake-indexeddb/auto';

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { api } from '../api/client';
import { db } from '../db/indexedDb';
import { META_KEYS } from '../db/schema';

import {
  forgetCatalogSync, getLocalVersion, getSyncState, hasCatalogAccess, syncCatalog,
} from './catalogSync';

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

/**
 * Ответ-ошибка сети для mockApi: промис создаётся ЛЕНИВО, в момент запроса.
 *
 * `Promise.reject(...)` прямо в объекте handlers создаёт уже отвергнутый промис
 * в момент вызова mockApi — за несколько микротасков до того, как syncCatalog
 * вообще дойдёт до этой ветки. Node успевает пометить такой промис как
 * необработанный (unhandledRejection) и выкатывает предупреждение уже
 * асинхронно, поэтому vitest валил прогон сообщением «Unhandled Rejection»,
 * хотя тест зелёный. Discriminated-объект откладывает создание промиса до
 * фактического запроса — там его сразу обрабатывает syncCatalog.
 */
const rejected = (message: string) => ({ __rejected: message } as const);

/** Настроить ответы api.get по пути. */
function mockApi(handlers: Record<string, unknown>) {
  (api.get as unknown as ReturnType<typeof vi.fn>).mockImplementation((path: string) => {
    if (!(path in handlers)) return Promise.reject(new Error('unexpected path ' + path));
    const value = handlers[path];
    // Отказ создаётся здесь, синхронно, но промис возвращается вызывающему —
    // обработчик прикрепляется в том же тике (await в syncCatalog).
    if (value && typeof value === 'object' && '__rejected' in (value as object)) {
      return Promise.reject(new Error((value as { __rejected: string }).__rejected));
    }
    return Promise.resolve(value);
  });
}

/**
 * 401 так, как его приносит интерсептор.
 *
 * Класс берётся из НАСТОЯЩЕГО модуля: у `api` здесь фэйк, а `vi.mock` подменяет
 * и классы из того же модуля — стаб-ошибка была бы не Error вовсе.
 * `/api/client` в тесте мокается как `{ api }`, поэтому у стака нет `error`, а
 * `error.status` пишется здесь явно: именно так читает его `isUnauthorized`.
 */
const unauthorized = async () => {
  const { ApiClientError } = await vi.importActual<typeof import('../api/problemDetailParser')>(
    '../api/problemDetailParser',
  );
  const err = new ApiClientError({ status: 401, title: 'Unauthorized', detail: 'Требуется вход' });
  (err as unknown as { status: number }).status = 401;
  return err;
};

beforeEach(async () => {
  vi.clearAllMocks();
  await db.recipes.clear();
  await db.products.clear();
  await db.meta.clear();
  // k316: «вход состоялся» по умолчанию — без токена синк в сеть не ходит
  // (ветка «нет входа» проверяется отдельным describe ниже).
  localStorage.setItem('accessToken', 'test-token');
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
      '/catalog/changes': rejected('connection reset'),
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
