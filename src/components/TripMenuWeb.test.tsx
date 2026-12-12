/// <reference types="vitest/globals" />
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MenuDay } from '../types';
import type { Trip } from '../types';

import TripMenuWeb, { type TripMenuWebProps } from './TripMenuWeb';

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

afterEach(cleanup);

const trip = {
  id: '37', userId: 'u1', name: 'T', startDate: '2026-12-15', endDate: '2026-12-17', defaultPeople: 1,
  createdAt: '2026-12-01T00:00:00Z',
  days: [{ id: '112', tripId: '37', dayDate: '2026-12-15', meals: [] }],
} as unknown as Trip;
const menuByDays = [{ dayDate: '2026-12-15', meals: [], effectivePeople: 1 } as unknown as MenuDay];

const props = (): TripMenuWebProps => ({
  trip, menuByDays, manualItems: [],
  onDayPeopleChange: vi.fn(), onSaveDayPeople: vi.fn(), onAddMeal: vi.fn(), onAddDayProduct: vi.fn(),
  onOpenComposition: vi.fn(), onDeleteMeal: vi.fn(), onDeleteManual: vi.fn(),
});

describe('k2116: офлайн-баннер на веб-меню ①', () => {
  it('онлайн: баннера нет, день на месте', () => {
    render(<TripMenuWeb {...props()} />);
    expect(screen.queryByTestId('screen-offline')).toBeNull();
    expect(screen.getByTestId('trip-day-112')).toBeTruthy();
  });

  it('офлайн: баннер виден, день на месте', async () => {
    const { useOffline } = await import('../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    render(<TripMenuWeb {...props()} />);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('trip-day-112')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});
