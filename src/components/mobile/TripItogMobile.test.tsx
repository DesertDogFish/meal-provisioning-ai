/// <reference types="vitest/globals" />
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { deriveTripView, type TripViewInput } from '../../utils/tripDerived';
import type { Trip } from '../../types/tripDetail';

import TripItogMobile from './TripItogMobile';

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

const trip: Trip = {
  id: 't1', userId: 'u1', name: 'Тестовый поход',
  startDate: '2026-07-01', endDate: '2026-07-01', defaultPeople: 2,
  days: [{ id: 'd1', tripId: 't1', dayDate: '2026-07-01', meals: [] }],
};

function viewInput(): TripViewInput {
  return {
    trip, recipes: [], tripRecipes: [], recipesMap: new Map(), tripEdits: [], prices: [],
    manualItems: [], products: [], draftOverrides: {}, shoppingExcluded: new Set<string>(),
    checklistBought: new Set<string>(), sortSpec: { field: 'ingredientName', dir: 'asc' },
  };
}

afterEach(cleanup);

describe('k2116: офлайн-баннер на ⑤', () => {
  it('офлайн: баннер виден, экран итога на месте', async () => {
    const { useOffline } = await import('../../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    const view = deriveTripView(viewInput());
    render(<TripItogMobile trip={trip} view={view} boughtSet={new Set()} onShare={vi.fn()} onPrint={vi.fn()} />);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('m-trip-itog')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});
