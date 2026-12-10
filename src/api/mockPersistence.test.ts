/**
 * k1645: персистентность mock-состояния в IndexedDB.
 *
 * Сценарий задачи — «отметил куплено, ввёл чек → reload → всё на месте» — здесь
 * воспроизведён без браузера: `fake-indexeddb` + повторная гидратация после сброса
 * памяти модуля (это ровно то, что делает перезагрузка WebView).
 */

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  MOCK_DB_NAME,
  MOCK_STATE_ROW_KEY,
  __resetMockPersistenceForTests,
  flushMockPersist,
  hydrateMockState,
  mockStateDb,
  resetMockState,
} from './mockPersistence';
import { MOCK_STATE_SCHEMA_VERSION, resetMockStateToSeed } from './mockStateSnapshot';
import { mockServer } from './mockServer';
import { checklistBought, prices, products, recipes, trips } from './mockState';

const TRIP = 'trip1';

/** «Перезагрузка страницы»: память модулей мока — сид, индекс — как есть. */
function simulateReload(): void {
  __resetMockPersistenceForTests();
}

beforeEach(async () => {
  // Тесты в файле делят живые модули мока — возвращаем демо-сид и чистим индекс.
  resetMockStateToSeed();
  simulateReload();
  await Dexie.delete(MOCK_DB_NAME);
});

afterEach(async () => {
  simulateReload();
  await Dexie.delete(MOCK_DB_NAME);
  vi.unstubAllGlobals();
});

describe('PERSIST-01: состояние мока переживает «перезагрузку»', () => {
  it('отметки «куплено» и сумма чека восстанавливаются из IndexedDB', async () => {
    // 1. чистый старт: индекс пуст → мок на демо-сиде
    expect(await hydrateMockState()).toBe('seed');

    // 2. пользователь отмечает «куплено» и вводит чек (маршруты мока, не прямая запись)
    const bought = mockServer.handleRequest<Array<{ ingredientId: string }>>(
      'PUT', `/trips/${TRIP}/checklist-bought`, { items: [{ ingredientId: 'ing1', neededStamp: 0 }] },
    );
    expect(bought).toEqual([{ ingredientId: 'ing1', neededStamp: 0 }]);
    mockServer.handleRequest('PUT', `/trips/${TRIP}/checks-grand`, { amount: 5000 });
    await flushMockPersist();

    // 3. «reload»: состояние в памяти сбрасывается к сиду, затем читается индекс
    checklistBought[TRIP] = [];
    simulateReload();
    expect(await hydrateMockState()).toBe('restored');

    expect(checklistBought[TRIP]).toEqual([{ ingredientId: 'ing1', neededStamp: 0 }]);
    const trip = trips.find(t => t.id === TRIP) as { checksGrandTotal?: number | null } | undefined;
    expect(trip?.checksGrandTotal).toBe(5000);
  });

  it('созданные вручную продукты и рецепты и весь каталог восстанавливаются', async () => {
    expect(await hydrateMockState()).toBe('seed');
    const seedProducts = products.length;
    const seedRecipes = recipes.length;
    const seedPrices = prices.length;

    products.push({
      id: 'ing-persist-1', name: 'Аптечка', unit: 'PCS', category: 'Прочее',
      createdAt: '2026-12-10', updatedAt: '2026-12-10',
    } as (typeof products)[number]);
    recipes.push({
      id: 'rec-persist-1', name: 'Каша походная', mealType: 'BREAKFAST', baseServings: 2,
      source: 'MANUAL', ingredients: [{ ingredientId: 'ing1', amount: 0.5 }],
      createdAt: '2026-12-10', updatedAt: '2026-12-10',
    } as (typeof recipes)[number]);
    await flushMockPersist();

    simulateReload();
    await hydrateMockState();

    expect(products.length).toBe(seedProducts + 1);
    expect(products.some(p => p.id === 'ing-persist-1')).toBe(true);
    expect(recipes.length).toBe(seedRecipes + 1);
    expect(recipes.some(r => r.id === 'rec-persist-1')).toBe(true);
    expect(prices.length).toBe(seedPrices);
  });

  it('документ в индексе имеет текущую версию формата', async () => {
    await hydrateMockState();
    mockServer.handleRequest('PUT', `/trips/${TRIP}/checks-grand`, { amount: 100 });
    await flushMockPersist();

    const row = await mockStateDb()?.state.get(MOCK_STATE_ROW_KEY);
    expect(row?.schemaVersion).toBe(MOCK_STATE_SCHEMA_VERSION);
    expect(typeof row?.savedAt).toBe('string');
  });
});

describe('PERSIST-02: миграция формата при чтении', () => {
  it('документ v1 применяется, а затем перезаписывается в текущей версии', async () => {
    const seedProducts = products.length;
    const db = mockStateDb();
    expect(db).not.toBeNull();
    await db!.state.put({
      key: MOCK_STATE_ROW_KEY,
      schemaVersion: 1,
      savedAt: '2026-01-01T00:00:00.000Z',
      data: {
        checklistBought: { [TRIP]: [{ ingredientId: 'ing1', neededStamp: 0 }] },
      },
    } as never);

    expect(await hydrateMockState()).toBe('restored');
    expect(checklistBought[TRIP]).toEqual([{ ingredientId: 'ing1', neededStamp: 0 }]);
    // каталог после миграции — из сида (v1 его не хранил)
    expect(products.length).toBe(seedProducts);
    expect(products.length).toBeGreaterThan(0);
    expect(recipes.length).toBeGreaterThan(0);

    await flushMockPersist();
    const row = await mockStateDb()?.state.get(MOCK_STATE_ROW_KEY);
    expect(row?.schemaVersion).toBe(MOCK_STATE_SCHEMA_VERSION);
  });

  it('документ из будущей версии не применяется, мок остаётся на сиде', async () => {
    const seedProducts = products.length;
    await mockStateDb()!.state.put({
      key: MOCK_STATE_ROW_KEY,
      schemaVersion: MOCK_STATE_SCHEMA_VERSION + 1,
      savedAt: '2026-12-10T00:00:00.000Z',
      data: { products: [] },
    } as never);

    expect(await hydrateMockState()).toBe('error');
    expect(products.length).toBe(seedProducts);
  });
});

describe('PERSIST-03: сброс к демо-состоянию', () => {
  it('resetMockState чистит индекс и возвращает сид', async () => {
    await hydrateMockState();
    mockServer.handleRequest('PUT', `/trips/${TRIP}/checks-grand`, { amount: 777 });
    await flushMockPersist();
    expect(checklistBought[TRIP]).toBeUndefined();

    await resetMockState();

    const trip = trips.find(t => t.id === TRIP) as { checksGrandTotal?: number | null } | undefined;
    expect(trip?.checksGrandTotal).toBeUndefined();
    expect(await mockStateDb()?.state.get(MOCK_STATE_ROW_KEY)).toBeUndefined();
    // после сброса гидратация честно отдаёт «сид», а не «восстановлено»
    expect(await hydrateMockState()).toBe('seed');
  });

  it('сброс доступен из консоли WebView командой window.__pvMockReset', async () => {
    await hydrateMockState();
    expect(typeof window.__pvMockReset).toBe('function');
  });
});

describe('PERSIST-04: без IndexedDB мок работает как раньше', () => {
  it('гидратация → unavailable, мутации не падают', async () => {
    vi.stubGlobal('indexedDB', undefined);
    simulateReload();

    expect(await hydrateMockState()).toBe('unavailable');
    expect(() => mockServer.handleRequest('PUT', `/trips/${TRIP}/checks-grand`, { amount: 42 })).not.toThrow();
    await expect(flushMockPersist()).resolves.toBeUndefined();
  });
});
