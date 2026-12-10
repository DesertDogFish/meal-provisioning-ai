import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';

import { db } from '../db/indexedDb';
import { syncQueue } from '../sync/SyncQueue';
import { resolveSyncRoute } from '../sync/syncRoutes';

import { enqueueTripEdit, pendingTripEditKeys } from './tripEditsOffline';
import {
  hydrateAmountOverrides, hydrateChecksGrand, readAmountOverridesLocal,
  readChecksGrandLocal, saveAmountOverrideLocal, saveChecksGrandLocal,
} from './tripEditStaging';

/**
 * offline-trip-edits: очередь правок похода — единственный канал досылки.
 * Проверяем: правка офлайн попадает в очередь, переживает «reload» (очередь в
 * IndexedDB, стейдж в localStorage), а гидрация отдаёт локальное значение, пока
 * правка не подтверждена сервером.
 */

const TRIP = '37';

beforeEach(async () => {
  await db.syncQueue.clear();
  localStorage.clear();
});

describe('очередь правок похода', () => {
  it('правка количества без сети → очередь; повтор той же позиции заменяет прошлую', async () => {
    await enqueueTripEdit('amountOverride', `${TRIP}/640`, 'update', { amount: 2 });
    await enqueueTripEdit('amountOverride', `${TRIP}/640`, 'update', { amount: 3 });

    const items = await syncQueue.getAll();
    expect(items).toHaveLength(1);
    expect(items[0].payload).toEqual({ amount: 3 });
    expect(items[0].action).toBe('update');
  });

  it('«после reload» неподтверждённое остаётся в очереди (IndexedDB, не память)', async () => {
    await enqueueTripEdit('shopping', TRIP, 'update', { items: [{ ingredientId: 640, dayDate: null }] });
    // «reload»: читаем заново из IndexedDB, без кэша объекта SyncQueue
    const again = await syncQueue.getAll();
    expect(again.map(i => i.entityType)).toEqual(['shopping']);
  });

  it('ключи pending для похода: исключения, сумма, позиции', async () => {
    await enqueueTripEdit('shopping', TRIP, 'update', { items: [] });
    await enqueueTripEdit('checksGrand', TRIP, 'update', { amount: 5000 });
    await enqueueTripEdit('amountOverride', `${TRIP}/640`, 'update', { amount: 2 });
    await enqueueTripEdit('priceOverride', `${TRIP}/641`, 'delete', {});
    await enqueueTripEdit('shopping', 'other-trip', 'update', { items: [] });

    const keys = await pendingTripEditKeys(TRIP);
    expect(keys.has('shopping')).toBe(true);
    expect(keys.has('checksGrand')).toBe(true);
    expect(keys.has(`amountOverride:${TRIP}/640`)).toBe(true);
    expect(keys.has(`priceOverride:${TRIP}/641`)).toBe(true);
    // чужой поход не попадает
    expect(keys.size).toBe(4);
  });

  it('адреса записи: PUT/DELETE количества, чека и общей суммы', () => {
    expect(resolveSyncRoute({ entityType: 'amountOverride', entityId: `${TRIP}/640`, action: 'update' }))
      .toEqual({ method: 'put', path: '/trips/37/amount-overrides/640' });
    expect(resolveSyncRoute({ entityType: 'amountOverride', entityId: `${TRIP}/640`, action: 'delete' }))
      .toEqual({ method: 'del', path: '/trips/37/amount-overrides/640' });
    expect(resolveSyncRoute({ entityType: 'priceOverride', entityId: `${TRIP}/641`, action: 'update' }))
      .toEqual({ method: 'put', path: '/trips/37/price-overrides/641' });
    expect(resolveSyncRoute({ entityType: 'checksGrand', entityId: TRIP, action: 'update' }))
      .toEqual({ method: 'put', path: '/trips/37/checks-grand' });
    expect(resolveSyncRoute({ entityType: 'checksGrand', entityId: TRIP, action: 'delete' }))
      .toEqual({ method: 'del', path: '/trips/37/checks-grand' });
  });
});

describe('стейдж офлайн-правок (гидрация после reload)', () => {
  it('неподтверждённое количество главнее серверного; «сброс» убирает строку', async () => {
    saveAmountOverrideLocal(TRIP, '640', 2.5);
    saveAmountOverrideLocal(TRIP, '641', null); // сброшенное, ещё не ушло
    await enqueueTripEdit('amountOverride', `${TRIP}/640`, 'update', { amount: 2.5 });
    await enqueueTripEdit('amountOverride', `${TRIP}/641`, 'delete', {});

    const { values, pending } = await hydrateAmountOverrides(TRIP, { '640': 1, '641': 9, '642': 4 });
    expect(values).toEqual({ '640': 2.5, '642': 4 });
    expect(pending.has(`amountOverride:${TRIP}/640`)).toBe(true);
  });

  it('досланное (нет в очереди) не перебивает сервер', async () => {
    saveAmountOverrideLocal(TRIP, '640', 2.5); // осталось в localStorage
    const { values } = await hydrateAmountOverrides(TRIP, { '640': 7 });
    expect(values).toEqual({ '640': 7 });
  });

  it('общая сумма чека: pending перебивает сервер, после досылки — сервер', async () => {
    saveChecksGrandLocal(TRIP, 5000);
    await enqueueTripEdit('checksGrand', TRIP, 'update', { amount: 5000 });
    expect(await hydrateChecksGrand(TRIP, null)).toEqual({ value: 5000, pending: true });

    await db.syncQueue.clear(); // дослали
    expect(await hydrateChecksGrand(TRIP, 5000)).toEqual({ value: 5000, pending: false });
    expect(readChecksGrandLocal(TRIP)).toEqual({ value: 5000 });
  });

  it('снятие общей суммы офлайн: pending null — считается по позициям', async () => {
    saveChecksGrandLocal(TRIP, null);
    await enqueueTripEdit('checksGrand', TRIP, 'delete', {});
    expect(await hydrateChecksGrand(TRIP, 5000)).toEqual({ value: null, pending: true });
    expect(readAmountOverridesLocal(TRIP)).toEqual({});
  });
});
