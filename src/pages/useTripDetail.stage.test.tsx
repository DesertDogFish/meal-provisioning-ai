import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ToastProvider } from '../components/ToastProvider';
import { loadTripBundle } from '../utils/tripLoader';

import { useTripDetail } from './useTripDetail';

/**
 * Ревью 10.12.2026, обязательная правка №1: при переходе между походами без
 * размонтирования (смена `:id`) ключ НОВОГО похода сначала получал стадию
 * старого — `trip:1:lastStage='store'` превращался в `checks`.
 *
 * Здесь интеграционный тест хука (чистый модуль tripStage уже покрыт):
 * - смена `:id` без `?stage=` восстанавливает стадию нового похода и НЕ пишет
 *   чужую стадию в его ключ;
 * - `?stage=` главнее и после монтирования (переход/popstate), а не только при открытии;
 * - старый алиас `?stage=checklist` канонизируется в `?stage=store`;
 * - несуществующий поход не создаёт ключ стадии.
 */

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(async () => []),
    post: vi.fn(async () => ({})),
    put: vi.fn(async () => ({})),
    del: vi.fn(async () => ({})),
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
vi.mock('../utils/tripLoader', () => {
  const trip = (id: string) => ({
    id, userId: 'u1', name: `Поход ${id}`, startDate: '2026-07-10', endDate: '2026-07-11',
    defaultPeople: 4, menuApproved: true, days: [],
  });
  return {
    loadTripBundle: vi.fn(async (id: string) => ({
      trip: trip(id), recipes: [], tripRecipes: [], prices: [], tripEdits: [],
      manualItems: [], products: [], serverOverrides: {}, shoppingEstimate: undefined,
    })),
  };
});

/** Наблюдаемая страница похода: стадия хука, адрес и кнопки перехода. */
function Probe() {
  const d = useTripDetail();
  const nav = useNavigate();
  const loc = useLocation();
  return (
    <div>
      <span data-testid="stage">{d.activeTab}</span>
      <span data-testid="url">{loc.pathname + loc.search}</span>
      <span data-testid="error">{d.error ?? ''}</span>
      <button type="button" data-testid="to-1" onClick={() => nav('/trips/1')}>в поход 1</button>
      <button type="button" data-testid="to-2-store" onClick={() => nav('/trips/2?stage=store')}>поход 2, магазин</button>
      <button type="button" data-testid="to-2-alias" onClick={() => nav('/trips/2?stage=checklist')}>поход 2, алиас</button>
    </div>
  );
}

const stage = () => screen.getByTestId('stage').textContent;
const url = () => screen.getByTestId('url').textContent;
const saved = (id: string) => localStorage.getItem(`trip:${id}:lastStage`);

function renderAt(start: string) {
  return render(
    <MemoryRouter initialEntries={[start]}>
      <ToastProvider>
        <Routes>
          <Route path="/trips/:id" element={<Probe />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('useTripDetail — стадия при смене похода (ревью 10.12.2026)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('смена :id без ?stage= восстанавливает стадию нового похода и не затирает её ключ', async () => {
    localStorage.setItem('trip:1:lastStage', 'store');
    localStorage.setItem('trip:2:lastStage', 'checks');
    const spy = vi.spyOn(Storage.prototype, 'setItem');

    renderAt('/trips/2?stage=checks');
    await waitFor(() => expect(stage()).toBe('checks'));
    await waitFor(() => expect(saved('2')).toBe('checks'));

    fireEvent.click(screen.getByTestId('to-1'));

    // стадия похода 1 — его сохранённая «Магазин», а не «Чеки» похода 2
    await waitFor(() => expect(stage()).toBe('store'));
    await waitFor(() => expect(url()).toBe('/trips/1?stage=store'));
    await waitFor(() => expect(saved('1')).toBe('store'));

    // чужой стадией ключ похода 1 не перезаписывался ни разу
    const writesToTrip1 = spy.mock.calls.filter(([key]) => key === 'trip:1:lastStage').map(([, v]) => String(v));
    expect(writesToTrip1.every((v) => v === 'store')).toBe(true);
    spy.mockRestore();
  });

  it('?stage= главнее и после монтирования (переход/popstate), а не только при открытии', async () => {
    localStorage.setItem('trip:2:lastStage', 'checks');
    renderAt('/trips/2?stage=checks');
    await waitFor(() => expect(stage()).toBe('checks'));

    fireEvent.click(screen.getByTestId('to-2-store'));

    await waitFor(() => expect(stage()).toBe('store'));
    await waitFor(() => expect(url()).toBe('/trips/2?stage=store'));
    await waitFor(() => expect(saved('2')).toBe('store'));
  });

  it('алиас ?stage=checklist канонизируется в ?stage=store', async () => {
    localStorage.setItem('trip:2:lastStage', 'checks');
    renderAt('/trips/2?stage=checks');
    await waitFor(() => expect(stage()).toBe('checks'));

    fireEvent.click(screen.getByTestId('to-2-alias'));

    await waitFor(() => expect(stage()).toBe('store'));
    await waitFor(() => expect(url()).toBe('/trips/2?stage=store'));
  });

  it('несуществующий поход не создаёт ключ стадии', async () => {
    vi.mocked(loadTripBundle).mockRejectedValueOnce(Object.assign(new Error('404'), { status: 404 }));
    renderAt('/trips/99');

    await waitFor(() => expect(screen.getByTestId('error').textContent).not.toBe(''));
    expect(saved('99')).toBeNull();
  });
});
