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
import { db } from '../db/indexedDb';
import type { Trip, TripMeal } from '../types';

import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';
import { listJournal } from './syncJournal';

/**
 * Правка приёма через автосолв (шаг 7): PUT принимает ПОЛНЫЙ TripMealRequest,
 * поэтому перед отправкой читается поход, а тело собирается из серверных полей
 * и патча. Тесты держат три вещи:
 *  - патч не затирает поля, которых в нём нет (тип, блюдо, люди, порядок);
 *  - приём, удалённый на сервере, снимается с журналом, а не застревает в 404;
 *  - конфликт версии лечится перечитыванием, сеть — повтором позже.
 */

/* --- фикстуры: свои id и значения, названные один раз --- */

const TRIP_ID = 't1';
const DAY_ID = 'd1';
const MEAL_ID = 'm1';
const RECIPE_ID = 'r1';
/** Другое блюдо для патча «только recipeId». */
const OTHER_RECIPE_ID = 'r2';
const USER_ID = 'u1';
/** Поля серверного приёма: патч не должен их затирать. */
const SERVER_PEOPLE = 3;
const SERVER_SORT = 5;
const DEFAULT_PEOPLE = 2;

function httpError(status: number, detail = 'error') {
  return Object.assign(new Error(detail), { status, detail });
}

const serverMeal = (over: Partial<TripMeal> = {}): TripMeal => ({
  id: MEAL_ID,
  tripDayId: DAY_ID,
  mealType: 'LUNCH',
  recipeId: RECIPE_ID,
  peopleOverride: SERVER_PEOPLE,
  sortOrder: SERVER_SORT,
  ...over,
});

function serverTrip(meals: TripMeal[] = [serverMeal()]): Trip {
  return {
    id: TRIP_ID,
    userId: USER_ID,
    name: 'Поход',
    startDate: '2026-12-01',
    endDate: '2026-12-03',
    defaultPeople: DEFAULT_PEOPLE,
    createdAt: 'x',
    days: [{ id: DAY_ID, tripId: TRIP_ID, dayDate: '2026-12-02', meals }],
  };
}

async function enqueueMealUpdate(payload: Record<string, unknown> = { mealId: MEAL_ID, mealType: 'DINNER' }) {
  await syncQueue.enqueue({ entityType: 'meal', entityId: `${TRIP_ID}/${DAY_ID}/${MEAL_ID}`, action: 'update', payload });
}

describe('SyncManager — реплей правки приёма через автосолв (шаг 7)', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.syncBase.clear();
    await db.syncJournal.clear();
    vi.clearAllMocks();
    net.online = true;
    vi.mocked(api.put).mockResolvedValue({} as never);
    manager = new SyncManager();
  });

  it('(а) тело PUT собирается из серверных полей + патча (поля не теряются)', async () => {
    vi.mocked(api.get).mockResolvedValue(serverTrip() as never);
    await enqueueMealUpdate();

    const result = await manager.forceSync();

    expect(result.sent).toBe(1);
    expect(api.get).toHaveBeenCalledWith(`/trips/${TRIP_ID}`);
    expect(api.put).toHaveBeenCalledWith(
      `/trips/${TRIP_ID}/days/${DAY_ID}/meals/${MEAL_ID}`,
      { mealType: 'DINNER', recipeId: RECIPE_ID, peopleOverride: SERVER_PEOPLE, sortOrder: SERVER_SORT },
      expect.objectContaining({ headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }) }),
    );
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('merged');
    expect(entry.detail).toContain('mealType');
  });

  it('(б) патч только с блюдом: тип и порядок берутся с сервера', async () => {
    vi.mocked(api.get).mockResolvedValue(serverTrip() as never);
    await enqueueMealUpdate({ mealId: MEAL_ID, recipeId: OTHER_RECIPE_ID });

    await manager.forceSync();

    const body = vi.mocked(api.put).mock.calls[0][1] as Record<string, unknown>;
    expect(body).toMatchObject({
      mealType: 'LUNCH', recipeId: OTHER_RECIPE_ID, sortOrder: SERVER_SORT, peopleOverride: SERVER_PEOPLE,
    });
  });

  it('(в) приёма нет на сервере → dropped, элемент снят, журнал объясняет', async () => {
    vi.mocked(api.get).mockResolvedValue(serverTrip([]) as never);
    await enqueueMealUpdate();

    const result = await manager.forceSync();

    expect(result.sent).toBe(0);
    expect(result.dropped).toBe(1);
    expect(await syncQueue.getAll()).toHaveLength(0);
    expect(api.put).not.toHaveBeenCalled();
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('dropped');
    expect(entry.detail).toContain('приём удалён на сервере');
  });

  it('(г) поход удалён (GET 404) → dropped с журналом', async () => {
    vi.mocked(api.get).mockRejectedValue(httpError(404, 'not found'));
    await enqueueMealUpdate();

    const result = await manager.forceSync();

    expect(result.dropped).toBe(1);
    expect(await syncQueue.getAll()).toHaveLength(0);
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('dropped');
    expect(entry.detail).toContain('404');
  });

  it('(д) 409 CONCURRENT_MODIFICATION → перечитывает и повторяет (2 PUT)', async () => {
    vi.mocked(api.get).mockResolvedValue(serverTrip() as never);
    vi.mocked(api.put)
      .mockRejectedValueOnce(httpError(409, 'CONCURRENT_MODIFICATION'))
      .mockResolvedValueOnce({} as never);
    await enqueueMealUpdate();

    const result = await manager.forceSync();

    expect(result.sent).toBe(1);
    expect(api.put).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('(е) сеть недоступна на GET → stuck, элемент остаётся с причиной', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network down'));
    await enqueueMealUpdate();

    const result = await manager.forceSync();

    expect(result.sent).toBe(0);
    expect(result.failed).toBe(1);
    const left = await syncQueue.getAll();
    expect(left).toHaveLength(1);
    expect(left[0].lastError).toContain('прочитать поход');
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('stuck');
  });
});
