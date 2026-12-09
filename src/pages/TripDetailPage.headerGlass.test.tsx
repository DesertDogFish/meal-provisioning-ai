/**
 * Задача tasks/design-atmosphere-art.md (подзадача 5, утверждено 03.11.2026):
 * шапка страницы похода — «стекло поверх арта»: TripActions + KPI/готовность
 * (TripSummaryPanel) + десктопные сегменты этапов обёрнуты ОДНОЙ glass-
 * карточкой .trip-header-glass с арт-слоем обложки похода (aria-hidden).
 * Мобильная sticky-полоса .trip-strip не должна потерять липкость: на mobile
 * обёртка уходит в display:contents (CSS), в DOM структура сохраняется.
 * RED: до правки data-testid="trip-header-glass" на странице нет.
 */
/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const TRIP = {
  id: '77', userId: 'u1', name: 'У моря', startDate: '2026-07-10', endDate: '2026-07-12',
  defaultPeople: 4,
  days: [
    { id: 'd1', tripId: '77', dayDate: '2026-07-10', meals: [] },
  ],
};

const getMock = vi.fn();
vi.mock('../api/client', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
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

import { ToastProvider } from '../components/ToastProvider';

import TripDetailPage from './TripDetailPage';

function renderPage(url = '/trips/77?stage=menu') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <Routes>
          <Route path="/trips/:id" element={<TripDetailPage />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  getMock.mockImplementation(async (path: string) => {
    if (path === '/trips/77') return TRIP;
    return [];
  });
});

describe('TripDetailPage — шапка trip-web.html (k1123)', () => {
  it('page-head с названием, подписью и действиями; glass/KPI удалены', async () => {
    renderPage();
    const head = await screen.findByTestId('trip-page-head');
    expect(within(head).getByText('У моря')).toBeTruthy();
    expect(head.textContent).toMatch(/чел/);
    expect(within(head).getByRole('button', { name: 'PDF' })).toBeTruthy();
    expect(screen.queryByTestId('trip-header-glass')).toBeNull();
    expect(screen.queryByTestId('trip-summary')).toBeNull();
  });

  it('арт/вуаль на странице похода больше не рендерятся', async () => {
    renderPage();
    await screen.findByTestId('trip-page-head');
    expect(document.querySelector('.trip-header-glass__art')).toBeNull();
    expect(document.querySelector('.stage-ready__art')).toBeNull();
  });

  it('k1551: дробное realPeople в подписи шапки округляется до целого', async () => {
    // два дня с override'ами 5 и 4 → среднее 4.5; в подписи не должно быть «4.5».
    getMock.mockImplementation(async (path: string) => {
      if (path === '/trips/77') {
        return {
          ...TRIP,
          days: [
            { id: 'd1', tripId: '77', dayDate: '2026-07-10', peopleOverride: 5, meals: [] },
            { id: 'd2', tripId: '77', dayDate: '2026-07-11', peopleOverride: 4, meals: [] },
          ],
        };
      }
      return [];
    });
    renderPage();
    const head = await screen.findByTestId('trip-page-head');
    expect(head.textContent).toMatch(/5 человек/);
    expect(head.textContent).not.toMatch(/4[.,]5/);
  });
});
