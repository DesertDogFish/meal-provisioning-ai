/// <reference types="vitest/globals" />
import { act, cleanup, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TripManualItem } from '../../api/tripManualItems';
import type { Trip } from '../../types/tripDetail';

import { useTripMutations } from './useTripMutations';

const mocks = vi.hoisted(() => ({
  del: vi.fn(),
  deleteLocalMeal: vi.fn(),
  showInfo: vi.fn(),
  showError: vi.fn(),
}));

vi.mock('../../api/client', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../api/client')>();
  return { ...mod, api: { ...mod.api, del: mocks.del } };
});
vi.mock('../../offline/tripLocalActions', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../offline/tripLocalActions')>();
  return { ...mod, deleteLocalMeal: mocks.deleteLocalMeal };
});
vi.mock('../../components/ToastProvider', () => ({
  useToast: () => ({ showInfo: mocks.showInfo, showError: mocks.showError }),
}));

const baseTrip = () => ({
  id: '37', userId: 'u1', name: 'T', startDate: '2026-12-15', endDate: '2026-12-16', defaultPeople: 4,
  days: [
    { id: 'd1', tripId: '37', dayDate: '2026-12-15', meals: [
      { id: 'm1', tripDayId: 'd1', mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 0 },
      { id: 'm9', tripDayId: 'd1', mealType: 'LUNCH', recipeId: 'r9', sortOrder: 1 },
    ] },
    { id: 'd2', tripId: '37', dayDate: '2026-12-16', meals: [
      { id: 'm2', tripDayId: 'd2', mealType: 'DINNER', recipeId: 'r2', sortOrder: 0 },
    ] },
  ],
}) as unknown as Trip;

type Handlers = ReturnType<typeof useTripMutations>;

function Harness({ capture }: { capture: (h: Handlers, trip: Trip) => void }) {
  const [trip, setTrip] = useState<Trip | null>(baseTrip);
  const [, setManual] = useState<TripManualItem[]>([]);
  const handlers = useTripMutations({
    id: '37',
    confirm: async () => true,
    trip,
    setTrip,
    view: null,
    tripKey: 't37',
    invalidateApprovals: vi.fn(),
    loadData: async () => {},
    setAmountOverrides: vi.fn(),
    setChecklistBought: vi.fn(),
    setActualQtyState: vi.fn(),
    setManualItems: setManual,
    setSortSpec: vi.fn(),
  });
  if (trip) capture(handlers, trip);
  return null;
}

let h: Handlers;
let current: Trip;
function renderHarness() {
  render(<Harness capture={(handlers, trip) => { h = handlers; current = trip; }} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.del.mockResolvedValue(undefined);
  mocks.deleteLocalMeal.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('k2938: удаление после локального переноса блюда', () => {
  it('онлайн: DELETE уходит в ИСХОДНЫЙ серверный день, а не в локальный (204)', async () => {
    renderHarness();
    act(() => h.handleMoveMeal('m1', 'd2', null));
    // локально блюдо уже во втором дне, но серверный адрес строки не переписан
    expect(current.days?.[1].meals?.some((m) => m.id === 'm1')).toBe(true);
    expect(current.days?.[1].meals?.find((m) => m.id === 'm1')?.tripDayId).toBe('d1');

    await act(async () => { await h.handleDeleteMeal('d2', 'm1', 'Овсянка', '2026-12-15'); });

    expect(mocks.del).toHaveBeenCalledTimes(1);
    expect(mocks.del).toHaveBeenCalledWith('/trips/37/days/d1/meals/m1');
    expect(mocks.showError).not.toHaveBeenCalled();
  });

  it('офлайн: в очередь удаления тоже уходит исходный день, строка убрана локально', async () => {
    mocks.del.mockRejectedValue(new Error('network down'));
    renderHarness();
    act(() => h.handleMoveMeal('m1', 'd2', null));

    await act(async () => { await h.handleDeleteMeal('d2', 'm1', 'Овсянка', '2026-12-15'); });

    expect(mocks.deleteLocalMeal).toHaveBeenCalledWith('37', 'd1', 'm1');
    expect(current.days?.every((d) => !(d.meals ?? []).some((m) => m.id === 'm1'))).toBe(true);
    expect(mocks.showInfo).toHaveBeenCalled();
  });
});
