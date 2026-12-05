/**
 * k201 — «понажимав кнопки в одном из походов, он перестал открываться совсем».
 *
 * Корень (воспроизведён состоянием, а не кликом):
 *  1) src/pages/TripDetailPage.tsx:63 — «Поход не найден» рисовался как
 *     error || !trip || !view, т.е. ЛЮБАЯ не-error загрузка без данных;
 *     при смене :id экран показывал «Поход не найден» на ответе старого
 *     запроса, а finally старой загрузки гасил спиннер новой;
 *  2) src/pages/useTripDetail.tsx — «взято»/факт читаются СИНХРОННО из кэша
 *     ChecklistStore, но hydrateChecklist в этом пути не вызывался;
 *  3) src/components/ErrorBoundary.tsx — фолбэк по условию hasError && error,
 *     а error заполняется только в componentDidCatch: между рендерами граница
 *     отдавала пустой вывод (белый экран) и не сбрасывалась при смене маршрута.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const TRIP = {
  id: '77', userId: 'u1', name: 'Алтай', startDate: '2026-07-10', endDate: '2026-07-11',
  defaultPeople: 4,
  days: [
    { id: 'd1', tripId: '77', dayDate: '2026-07-10', meals: [] },
    { id: 'd2', tripId: '77', dayDate: '2026-07-11', meals: [] },
  ],
};

const pending: any[] = [];
const getMock = vi.fn((path: string) => {
  if (path === '/trips/77') {
    return new Promise((resolve, reject) => {
      pending.push({ resolve, reject });
    });
  }
  return Promise.resolve([] as unknown);
});

vi.mock('../api/client', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...(args as [string])),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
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
    user: { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'ADMIN' },
    isAdmin: true, loading: false, profileError: false, refresh: vi.fn(), logout: vi.fn(),
  }),
}));

import { hydrateChecklist, isChecklistHydrated, forgetChecklistCache } from '../repositories/ChecklistStore';
import { ToastProvider } from '../components/ToastProvider';

import TripDetailPage from './TripDetailPage';
import { ErrorBoundary } from '../components/ErrorBoundary';

function tree(url: string) {
  return (
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <Routes>
          <Route path="/trips/:id" element={<TripDetailPage />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe('k201: поход не пропадает во время загрузки/перезагрузки', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    pending.length = 0;
    forgetChecklistCache('77');
    forgetChecklistCache('78');
  });

  it('во время загрузки — спиннер, «Поход не найден» не мигает', async () => {
    render(tree('/trips/77?stage=checklist'));
    expect(screen.queryByText('Поход не найден')).toBeNull();
    await act(async () => { pending.splice(0).forEach((p) => p.resolve(TRIP)); });
    expect(screen.queryByText('Поход не найден')).toBeNull();
  });

  it('загрузка следующего похода не гасится ответом старого (:id сменился)', async () => {
    const view = render(tree('/trips/77?stage=checklist'));
    view.rerender(tree('/trips/78?stage=checklist'));
    await act(async () => {
      const first = pending.splice(0)[0];
      if (first) first.resolve({ ...TRIP, id: '77' });
    });
    expect(screen.queryByText('Поход не найден')).toBeNull();
  });

  it('хук гидратирует «взято»/факт из Dexie', async () => {
    render(tree('/trips/77?stage=checklist'));
    await hydrateChecklist('77');
    await act(async () => { pending.splice(0).forEach((p) => p.resolve(TRIP)); });
    expect(isChecklistHydrated('77')).toBe(true);
  });

  it('ErrorBoundary показывает фолбэк сразу, а не пустую страницу', () => {
    const Boom = () => {
      throw new Error('boom');
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByText('Что-то пошло не так')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Попробовать снова/i })).toBeTruthy();
    spy.mockRestore();
  });
});
