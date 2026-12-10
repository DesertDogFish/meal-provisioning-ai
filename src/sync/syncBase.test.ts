import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';

import { db, ProvisionDB } from '../db/indexedDb';

import { syncQueue } from './SyncQueue';
import {
  checklistScope,
  clearBaseIfDrained,
  compositionScope,
  getBase,
  rememberBase,
  remapScope,
} from './syncBase';

/**
 * База слияния (`tasks/offline-sync-autosolve.md`, п.1).
 *
 * База — снимок серверного состояния «до первой недосланной правки» этого
 * scope. Тесты держат три вещи, которые легко испортить незаметно:
 *  - база фиксируется ПЕРВОЙ правкой и больше не сдвигается;
 *  - чистится только когда очередь по этому scope опустела;
 *  - переезжает вместе с переименованием scope, не теряя очередь.
 */

/** Схема ProvisionDB v4 — копия версий 1–4 из `indexedDb.ts`. */
const V4_STORES = {
  products: 'id, name, category, syncStatus',
  recipes: 'id, name, mealType, tripId, syncStatus',
  trips: 'id, userId, name, syncStatus',
  syncQueue: 'id, entityType, entityId, timestamp',
  auth: 'key',
  checklistBought: '[tripId+key], tripId, key, taken',
  checklistActual: '[tripId+key], tripId, key, qty',
  dirtyFlags: '[tripId+scope], tripId, scope, dirty',
  meta: 'key',
  compositionCache: 'tripId',
};

describe('ProvisionDB v5 — миграция существующей базы v4', () => {
  it('старая база С ДАННЫМИ открывается на v5: данные целы, новые таблицы есть', async () => {
    await Dexie.delete('ProvisionDB');
    const legacy = new Dexie('ProvisionDB');
    legacy.version(4).stores(V4_STORES);
    await legacy.table('compositionCache').put({ tripId: 't1', snapshot: { mealId: '1' } });
    await legacy.table('syncQueue').put({
      id: 'q1',
      entityType: 'composition',
      entityId: 't1/1',
      action: 'update',
      payload: { items: [] },
      timestamp: 1,
      retries: 0,
    });
    legacy.close();

    const upgraded = new ProvisionDB();
    await upgraded.open();
    expect(upgraded.verno).toBe(5);
    expect(await upgraded.compositionCache.get('t1')).toEqual({ tripId: 't1', snapshot: { mealId: '1' } });
    expect(await upgraded.syncQueue.get('q1')).toBeTruthy();
    expect(await upgraded.syncBase.count()).toBe(0);
    expect(await upgraded.syncJournal.count()).toBe(0);
    upgraded.close();
    await Dexie.delete('ProvisionDB');
  });

  it('пустая база v4 тоже открывается на v5 (без потери схемы)', async () => {
    await Dexie.delete('ProvisionDB');
    const legacy = new Dexie('ProvisionDB');
    legacy.version(4).stores(V4_STORES);
    await legacy.open();
    legacy.close();

    const upgraded = new ProvisionDB();
    await upgraded.open();
    expect(upgraded.verno).toBe(5);
    expect(await upgraded.syncQueue.count()).toBe(0);
    expect(await upgraded.syncBase.count()).toBe(0);
    upgraded.close();
    await Dexie.delete('ProvisionDB');
  });
});

describe('syncBase — база слияния по scope', () => {
  const SCOPE = compositionScope('t1', 'local-meal-x');

  beforeEach(async () => {
    await db.syncBase.clear();
    await db.syncQueue.clear();
    await db.syncJournal.clear();
  });

  it('rememberBase записывает снимок и getBase его читает', async () => {
    const row = { mealId: 'local-meal-x', items: [{ ingredientId: 'oil', effectiveAmount: 100 }] };
    const written = await rememberBase(SCOPE, row);
    expect(written).toBe(true);
    const base = await getBase(SCOPE);
    expect(base?.data).toEqual(row);
    expect(base?.entityType).toBe('composition');
    expect(base?.capturedAt).toBeGreaterThan(0);
  });

  it('повторный rememberBase базу НЕ сдвигает (идемпотентность первой правки)', async () => {
    await rememberBase(SCOPE, { v: 'base' });
    const first = await getBase(SCOPE);
    const second = await rememberBase(SCOPE, { v: 'later' });
    expect(second).toBe(false);
    const after = await getBase(SCOPE);
    expect(after?.data).toEqual({ v: 'base' });
    expect(after?.capturedAt).toBe(first?.capturedAt);
  });

  it('нет базы — getBase возвращает null (не выдумывает)', async () => {
    expect(await getBase(SCOPE)).toBeNull();
  });

  it('clearBaseIfDrained не чистит базу, пока в очереди есть элемент этого scope', async () => {
    await rememberBase(SCOPE, { v: 1 });
    await syncQueue.enqueue({
      entityType: 'composition',
      entityId: 't1/local-meal-x',
      action: 'update',
      payload: { items: [] },
    });
    expect(await clearBaseIfDrained(SCOPE)).toBe(false);
    expect(await getBase(SCOPE)).not.toBeNull();
  });

  it('clearBaseIfDrained чистит базу, когда очередь по scope опустела', async () => {
    await rememberBase(SCOPE, { v: 1 });
    await syncQueue.enqueue({
      entityType: 'composition',
      entityId: 't1/local-meal-x',
      action: 'update',
      payload: { items: [] },
    });
    await syncQueue.remove((await syncQueue.getAll())[0].id);
    expect(await clearBaseIfDrained(SCOPE)).toBe(true);
    expect(await getBase(SCOPE)).toBeNull();
  });

  it('чужой scope в очереди не удерживает базу', async () => {
    const other = compositionScope('t2', '5');
    await rememberBase(SCOPE, { v: 1 });
    await syncQueue.enqueue({
      entityType: 'composition',
      entityId: 't2/5',
      action: 'update',
      payload: { items: [] },
    });
    expect(await clearBaseIfDrained(SCOPE)).toBe(true);
    // и наоборот: база другого scope цела
    await rememberBase(other, { v: 2 });
    expect(await getBase(other)).not.toBeNull();
  });

  it('checklist-scope: очередь похода удерживает базу', async () => {
    const scope = checklistScope('t1');
    await rememberBase(scope, { keys: ['a'] });
    await syncQueue.enqueue({ entityType: 'checklist', entityId: 't1', action: 'update', payload: { items: [] } });
    expect(await clearBaseIfDrained(scope)).toBe(false);
    expect((await getBase(scope))?.entityType).toBe('checklist');
  });

  it('remapScope переносит базу и элемент очереди на серверный id', async () => {
    const target = compositionScope('t1', '42');
    await rememberBase(SCOPE, { v: 'snapshot' });
    await syncQueue.enqueue({
      entityType: 'composition',
      entityId: 't1/local-meal-x',
      action: 'update',
      payload: { items: [] },
    });

    const moved = await remapScope(SCOPE, target);
    expect(moved).toBe(1);

    expect(await getBase(SCOPE)).toBeNull();
    expect((await getBase(target))?.data).toEqual({ v: 'snapshot' });

    const queue = await syncQueue.getAll();
    expect(queue).toHaveLength(1);
    expect(queue[0].entityId).toBe('t1/42');
    // база больше не «застряла» на старом id: очередь нового scope её удерживает
    expect(await clearBaseIfDrained(target)).toBe(false);
  });

  it('remapScope с уже существующей базой нового scope не теряет более раннюю', async () => {
    const target = compositionScope('t1', '42');
    await rememberBase(target, { v: 'newer' });
    await db.syncBase.update(target, { capturedAt: 999 });
    await rememberBase(SCOPE, { v: 'older' });
    await db.syncBase.update(SCOPE, { capturedAt: 1 });

    await remapScope(SCOPE, target);
    const base = await getBase(target);
    expect(base?.data).toEqual({ v: 'older' });
    expect(base?.capturedAt).toBe(1);
  });
});
