import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

/** Паузы между попытками в тестах не нужны: проверяем поведение, а не тайминг. */
vi.mock('./replayBackoff', () => ({
  REPLAY_ATTEMPTS: 3,
  REPLAY_BACKOFF_MS: [0, 0, 0],
  sleep: async () => {},
}));

import { api } from '../api/client';
import type { CompositionItem, CompositionResponse } from '../api/client';
import { db } from '../db/indexedDb';

import { DEVICE_ID_STORAGE_KEY } from './deviceId';
import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';
import { compositionScope, rememberBase } from './syncBase';
import { listJournal } from './syncJournal';

/**
 * k1717: два устройства правят одно блюдо офлайн.
 *
 * Очередь этого устройства хранит МОИ правки (у элемента deviceId/updatedAt),
 * правки второго устройства приходят на сервер и видны в свежем GET. После
 * досылки:
 *  - разные ключи: живы обе правки;
 *  - одно поле: побеждает правило (`mergePolicy`: моя правка ключа), но журнал
 *    обязан назвать устройство и ключ, а не молча перезаписать.
 *
 * Второе устройство моделируется серверным ответом: у него своя база и своя
 * очередь, на сервер попадает только итог.
 */
const TRIP_ID = 't1';
const MEAL_ID = '42';
const DEVICE_A = 'device-a-1111';

const item = (
  ingredientId: string,
  amount: number,
  state: CompositionItem['state'] = 'EXTRA',
): CompositionItem => ({
  ingredientId,
  name: `n-${ingredientId}`,
  unit: 'KG',
  effectiveAmount: amount,
  state,
  ratio: state === 'SCALED' ? amount : null,
  kcalTotal: 0,
});

const serverOf = (items: CompositionItem[]): CompositionResponse => ({
  mealId: MEAL_ID,
  dayDate: '2026-12-11',
  mealType: 'BREAKFAST',
  people: 2,
  baseServings: 2,
  recipeId: 'r1',
  recipeName: 'Каша',
  items,
  substitutions: [],
  totals: { kcal: 0, weightGrams: 0, plannedCost: 0 },
} as unknown as CompositionResponse);

const putItem = (ingredientId: string, amount: number) => ({ ingredientId, state: 'EXTRA' as const, amount });

async function enqueueComposition(items: ReturnType<typeof putItem>[]) {
  await syncQueue.enqueue({
    entityType: 'composition',
    entityId: `${TRIP_ID}/${MEAL_ID}`,
    action: 'update',
    payload: { items, substitutions: [] },
  });
}

describe('SyncManager k1717 — конфликт двух устройств по ключам', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.syncBase.clear();
    await db.syncJournal.clear();
    localStorage.clear();
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, DEVICE_A);
    vi.clearAllMocks();
    net.online = true;
    vi.mocked(api.put).mockResolvedValue(serverOf([]) as never);
    manager = new SyncManager();
  });

  it('(а) второе устройство правило ДРУГОЙ ключ: обе правки живы после синка', async () => {
    await rememberBase(compositionScope(TRIP_ID, MEAL_ID), serverOf([item('oil', 100), item('salt', 10)]));
    await enqueueComposition([putItem('oil', 80), putItem('salt', 10)]);
    const [queued] = await syncQueue.getAll();
    expect(queued.deviceId).toBe(DEVICE_A);
    expect(queued.updatedAt).toBeGreaterThan(0);

    // Второе устройство успело изменить соль на сервере.
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 100), item('salt', 20)]) as never);

    const result = await manager.forceSync();

    expect(result.sent).toBe(1);
    const body = vi.mocked(api.put).mock.calls[0][1] as {
      items: Array<{ ingredientId: string; amount?: number }>;
    };
    const byId = new Map(body.items.map((it) => [String(it.ingredientId), it]));
    expect(byId.get('oil')?.amount).toBe(80); // моя правка
    expect(byId.get('salt')?.amount).toBe(20); // чужая правка другого ключа

    const [entry] = await listJournal();
    expect(entry.outcome).toBe('merged');
    expect(entry.detail).toContain('устройство device-a…');
    expect(entry.detail).toContain('ключи: oil');
    expect(entry.detail).not.toContain('конфликт');
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('(б) оба правили ОДНО поле: побеждает по правилу, журнал называет устройство и ключ', async () => {
    await rememberBase(compositionScope(TRIP_ID, MEAL_ID), serverOf([item('oil', 100)]));
    await enqueueComposition([putItem('oil', 80)]);

    // Второе устройство поставило по тому же ключу своё значение.
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 70)]) as never);

    await manager.forceSync();

    const body = vi.mocked(api.put).mock.calls[0][1] as { items: Array<{ ingredientId: string; amount?: number }> };
    expect(body.items.find((it) => String(it.ingredientId) === 'oil')?.amount).toBe(80);

    const [entry] = await listJournal();
    expect(entry.outcome).toBe('merged');
    expect(entry.detail).toContain('конфликт по 1 ключу (oil)');
    expect(entry.detail).toContain('оставлена моя правка');
    expect(entry.detail).toContain('устройство device-a…');
    expect(entry.detail).toMatch(/правка \d{2}:\d{2}/);
  });
});
