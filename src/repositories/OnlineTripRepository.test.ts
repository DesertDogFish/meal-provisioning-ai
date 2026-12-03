import { describe, it, expect, vi, beforeEach } from 'vitest';

import { OnlineTripRepository } from '../repositories/OnlineTripRepository';

/**
 * B1 (#5): «В офлайн-режиме при создании блюда меню сразу подтверждено, а не должно».
 *
 * Корень: контракт TripResponse несёт menuApproved, но маппинг в LocalTrip
 * (OnlineTripRepository) поле отбрасывал, а LocalTrip его не объявлял.
 * Поход, прочитанный через репозиторий, терял «меню не утверждено» и дальше
 * трактовался как утверждённый (trip.menuApproved === true в tripDerived/TripsPage).
 *
 * Тест держит контракт: menuApproved из ответа API обязан дожить до LocalTrip,
 * и по новой поездке (menuApproved: false) он не должен превращаться в true.
 */
vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  },
}));

import { api } from '../api/client';

const mockedApi = vi.mocked(api);

function tripFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'trip-1',
    userId: '2',
    name: 'Тестовый поход',
    startDate: '2026-07-01',
    endDate: '2026-07-02',
    defaultPeople: 4,
    notes: 'заметка',
    createdAt: '2026-06-01',
    ...overrides,
  };
}

describe('OnlineTripRepository — menuApproved (B1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getById сохраняет menuApproved=false нового похода', async () => {
    mockedApi.get.mockResolvedValueOnce(tripFixture({ menuApproved: false }));
    const repo = new OnlineTripRepository();

    const trip = await repo.getById('trip-1');

    expect(trip).toBeDefined();
    expect(trip?.menuApproved).toBe(false);
  });

  it('getById сохраняет menuApproved=true утверждённого похода', async () => {
    mockedApi.get.mockResolvedValueOnce(tripFixture({ menuApproved: true }));
    const repo = new OnlineTripRepository();

    const trip = await repo.getById('trip-1');

    expect(trip?.menuApproved).toBe(true);
  });

  it('getAll сохраняет menuApproved по каждому походу списка', async () => {
    mockedApi.get.mockResolvedValueOnce([
      tripFixture({ id: 'trip-1', menuApproved: false }),
      tripFixture({ id: 'trip-2', menuApproved: true }),
    ]);
    const repo = new OnlineTripRepository();

    const trips = await repo.getAll();

    expect(trips.map((t) => t.menuApproved)).toEqual([false, true]);
  });

  it('отсутствие menuApproved в ответе не превращается в true', async () => {
    mockedApi.get.mockResolvedValueOnce(tripFixture());
    const repo = new OnlineTripRepository();

    const trip = await repo.getById('trip-1');

    expect(trip?.menuApproved ?? false).toBe(false);
  });
});
