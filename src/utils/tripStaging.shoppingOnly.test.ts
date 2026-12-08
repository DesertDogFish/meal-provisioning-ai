import 'fake-indexeddb/auto';
/**
 * Задача offline-write-durability (подзадача 3): покупка ≠ склад.
 *
 * Правки «взято» и «факт количества» — это состояние ЗАКУПКИ в походе, а не
 * справочника. Они обязаны уходить ТОЛЬКО trip-scoped путями:
 *   PUT /trips/{id}/checklist-bought        (ChecklistBoughtController)
 *   PUT /trips/{id}/checklist-actual-qty    (ChecklistActualQtyController)
 * Ни один PUT/POST/DELETE не должен касаться /admin/ingredients, /admin/products
 * или /admin/recipes: изменение цены/количества в магазине не имеет права
 * переписать номенклатуру для всех походов.
 *
 * Тест намеренно НЕ мокает отдельные функции api — он перехватывает api-клиент
 * целиком и падает на любом URL вне белого списка.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls = vi.hoisted(() => ({
  entries: [] as Array<{ method: string; path: string }>,
  bought: new Map<string, string[]>(),
  actual: new Map<string, Array<{ ingredientId: string; amount: number; unit: string }>>(),
}));

vi.mock('../api/client', () => {
  const record = (method: string, path: string) => {
    calls.entries.push({ method, path });
  };
  return {
    api: {
      get: vi.fn(async (path: string) => {
        record('GET', path);
        const bought = /^\/trips\/([^/]+)\/checklist-bought$/.exec(path);
        if (bought) {
          return (calls.bought.get(bought[1]) ?? []).map(key => {
            const [ingredientId, stamp] = key.split('@');
            return { ingredientId, neededStamp: Number(stamp) };
          });
        }
        const actual = /^\/trips\/([^/]+)\/checklist-actual-qty$/.exec(path);
        if (actual) return calls.actual.get(actual[1]) ?? [];
        throw new Error(`unexpected GET ${path}`);
      }),
      put: vi.fn(async (path: string, body: unknown) => {
        record('PUT', path);
        const bought = /^\/trips\/([^/]+)\/checklist-bought$/.exec(path);
        if (bought) {
          const items = (body as { items: Array<{ ingredientId: string | number; neededStamp: number }> }).items;
          calls.bought.set(bought[1], items.map(i => `${i.ingredientId}@${i.neededStamp}`));
          return items;
        }
        const actual = /^\/trips\/([^/]+)\/checklist-actual-qty$/.exec(path);
        if (actual) {
          const items = (body as { items: Array<{ ingredientId: string; amount: number; unit: string }> }).items;
          calls.actual.set(actual[1], items);
          return items;
        }
        throw new Error(`unexpected PUT ${path}`);
      }),
      post: vi.fn(async (path: string) => {
        record('POST', path);
        throw new Error(`unexpected POST ${path}`);
      }),
      del: vi.fn(async (path: string) => {
        record('DEL', path);
        throw new Error(`unexpected DELETE ${path}`);
      }),
    },
  };
});

import { forgetChecklistCache, seedChecklistCache } from '../repositories/ChecklistStore';

import {
  setBought,
  setActualQty,
  saveActualPrice,
  flushBoughtPuts,
  flushActualQtyPuts,
} from './tripStaging';

/** Белый список: только trip-scoped закупочные эндпоинты. */
const TRIP_SCOPED = /^\/trips\/[^/]+\/(checklist-bought|checklist-actual-qty|shopping-exclusions|price-overrides|substitutions|manual-items|ingredient-edits)(\/.*)?$/;
/** Админский справочник: сюда закупка не пишет НИКОГДА. */
const ADMIN_CATALOG = /^\/admin\/(ingredients|products|recipes)(\/.*)?$/;

describe('Покупка не правит справочник: только trip-scoped запросы', () => {
  beforeEach(() => {
    calls.entries.length = 0;
    calls.bought.clear();
    calls.actual.clear();
    forgetChecklistCache('t1');
    seedChecklistCache('t1', new Set());
  });

  it('«взято» уходит PUT /trips/{id}/checklist-bought и никуда больше', async () => {
    setBought('t1', new Set(['12@5000', '13@2000']));
    await flushBoughtPuts('t1');

    const writes = calls.entries.filter(e => e.method !== 'GET');
    expect(writes).toEqual([{ method: 'PUT', path: '/trips/t1/checklist-bought' }]);
    expect(writes.every(w => TRIP_SCOPED.test(w.path))).toBe(true);
    expect(writes.some(w => ADMIN_CATALOG.test(w.path))).toBe(false);
  });

  it('факт количества уходит PUT /trips/{id}/checklist-actual-qty и никуда больше', async () => {
    setActualQty('t1', '12', { amount: 2, unit: 'кг' });
    await flushActualQtyPuts('t1');

    const writes = calls.entries.filter(e => e.method !== 'GET');
    expect(writes).toEqual([{ method: 'PUT', path: '/trips/t1/checklist-actual-qty' }]);
    expect(writes.some(w => ADMIN_CATALOG.test(w.path))).toBe(false);
  });

  it('«переопределение цены» — локальный стейдж, ни одного запроса вообще', async () => {
    // Цена чека живёт в стейдже похода (tripStaging) и уходит на сервер только
    // trip-scoped price-overrides из UI, а НЕ как правка номенклатуры.
    saveActualPrice('t1', '12', { price: 99, total: 198 });
    await flushBoughtPuts('t1');
    await flushActualQtyPuts('t1');

    expect(calls.entries).toHaveLength(0);
  });

  it('смешанный сценарий (взято + факт + цена) — ноль запросов в /admin/ingredients|products|recipes', async () => {
    saveActualPrice('t1', '12', { price: 99, total: 198 });
    setBought('t1', new Set(['12@5000']));
    setActualQty('t1', '12', { amount: 2, unit: 'кг' });
    await flushBoughtPuts('t1');
    await flushActualQtyPuts('t1');

    const adminWrites = calls.entries.filter(e => e.method !== 'GET' && ADMIN_CATALOG.test(e.path));
    expect(adminWrites).toEqual([]);
    const allNonTrip = calls.entries.filter(e => !TRIP_SCOPED.test(e.path));
    expect(allNonTrip).toEqual([]);
  });
});
