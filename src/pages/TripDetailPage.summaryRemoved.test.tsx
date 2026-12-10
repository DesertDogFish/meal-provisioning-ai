/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import { ToastProvider } from '../components/ToastProvider';

import TripDetailPage from './TripDetailPage';

/**
 * k1677 (10.12.2026): KPI-панель `TripSummaryPanel` и её скрытая полоса
 * `.trip-strip` удалены — это был недостижимый дубль «Итога». jsdom не считает
 * ширину окна: `useIsMobile` читает matchMedia, поэтому тест проверяет ОБЕ ВЕТКИ
 * рендера (мобильную и десктопную), а не реальные 390/1440 px. В каждой ветке
 * в DOM нет `trip-strip` и summary-панели, а числа «Закупка»/«На человека»
 * видны в этапе ⑤ «Итог» (единственный источник чисел вместе с печатью).
 */

const TRIP = {
  id: '77', userId: 'u1', name: 'У моря', startDate: '2026-07-10', endDate: '2026-07-12',
  defaultPeople: 4,
  days: [{ id: 'd1', tripId: '77', dayDate: '2026-07-10', meals: [] }],
};

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(async (path: string) => (path === '/trips/77' ? TRIP : [])),
    post: vi.fn(), put: vi.fn(), del: vi.fn(),
    onSessionLost: vi.fn(() => () => {}),
  },
  getRecipes: vi.fn(async () => []),
  getTripRecipes: vi.fn(async () => []),
}));
vi.mock('../api/tripEdits', () => ({ getTripEdits: vi.fn(async () => []) }));
vi.mock('../api/tripManualItems', () => ({ getManualItems: vi.fn(async () => []), deleteManualItem: vi.fn() }));
vi.mock('../api/shoppingExclusions', () => ({
  getServerExclusions: vi.fn(async () => []),
  syncServerExclusions: vi.fn(async () => undefined),
}));
vi.mock('../components/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'USER' },
    isAdmin: false, loading: false, profileError: false, refresh: vi.fn(), logout: vi.fn(),
  }),
}));

/** `useIsMobile` читает matchMedia: подменяем под нужную ширину. */
function stubViewport(mobile: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: mobile && query.includes('max-width'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

function renderReady() {
  return render(
    <MemoryRouter initialEntries={['/trips/77?stage=ready']}>
      <ToastProvider>
        <Routes>
          <Route path="/trips/:id" element={<TripDetailPage />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('k1677: KPI-панель и скрытая полоса удалены, числа остались в «Итоге»', () => {
  it('мобильная ветка (matchMedia → isMobile): нет .trip-strip и summary-панели, в «Итоге» есть «Закупка» и «На человека»', async () => {
    stubViewport(true);
    renderReady();
    await screen.findByTestId('m-trip-itog');
    expect(screen.queryByTestId('trip-strip')).toBeNull();
    expect(document.querySelector('.trip-strip')).toBeNull();
    expect(screen.queryByTestId('trip-summary-sheet')).toBeNull();
    expect(screen.getAllByText('На человека').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Закупка/).length).toBeGreaterThan(0);
  });

  it('десктопная ветка (matchMedia → не isMobile): нет .trip-strip и summary-панели, в «Итоге» есть «Закупка» и «На человека»', async () => {
    stubViewport(false);
    renderReady();
    await screen.findByTestId('trip-itog');
    expect(screen.queryByTestId('trip-strip')).toBeNull();
    expect(document.querySelector('.trip-strip')).toBeNull();
    expect(screen.getByText('На человека')).toBeTruthy();
    expect(screen.getByText(/Закупка \(/)).toBeTruthy();
  });
});
