import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ToastProvider } from '../components/ToastProvider';
import { loadActualPrices, loadBought } from '../utils/tripStaging';

import { useTripDetail } from './useTripDetail';

/**
 * P0 10.12.2026: «чеки на исключённых позициях молча игнорируются».
 *
 * Сервер теперь отвечает 409 EXCLUDED_FROM_SHOPPING. Хук обязан не делать вид,
 * что чек сохранён: локальную (оптимистичную) запись откатить, показать причину,
 * снять добавленную отметку «куплено».
 */

const TRIP = {
  id: '32', userId: 'u1', name: 'Поход 32', startDate: '2026-07-10', endDate: '2026-07-11',
  defaultPeople: 2, menuApproved: true, days: [],
};

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(async () => []),
    post: vi.fn(async () => ({})),
    // PUT чека отклоняется сервером: позиция исключена из закупки
    put: vi.fn(async () => {
      throw {
        status: 409,
        error: {
          status: 409,
          title: 'Conflict',
          detail: 'EXCLUDED_FROM_SHOPPING: позиция «Вода питьевая» исключена из закупки — '
            + 'чек по ней не учитывается. Верните позицию в состав, чтобы ввести сумму.',
        },
      };
    }),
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
vi.mock('../utils/tripLoader', () => ({
  loadTripBundle: vi.fn(async () => ({
    trip: TRIP, recipes: [], tripRecipes: [], prices: [], tripEdits: [],
    manualItems: [], products: [], serverOverrides: {}, shoppingEstimate: undefined,
  })),
}));

function Probe() {
  const d = useTripDetail();
  return (
    <div>
      <span data-testid="stage">{d.activeTab}</span>
      <button
        type="button"
        data-testid="enter-check"
        onClick={() => void d.commitCheckTotal({
          ingredientId: '628',
          ingredientName: 'Вода питьевая',
          unit: 'L',
          totalAmount: 2,
          enteredUnitPrice: null,
          excluded: false,
          hasPlannedPrice: true,
        }, 100)}
      >
        ввести чек
      </button>
    </div>
  );
}

describe('useTripDetail — чек по исключённой позиции отклонён сервером', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('409: чек не сохранён локально, показана причина, отметка «куплено» снята', async () => {
    render(
      <MemoryRouter initialEntries={['/trips/32']}>
        <ToastProvider>
          <Routes>
            <Route path="/trips/:id" element={<Probe />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('stage')).toBeTruthy());

    fireEvent.click(screen.getByTestId('enter-check'));

    // причина показана пользователю, а не проглочена
    await waitFor(() => expect(screen.getByText(/EXCLUDED_FROM_SHOPPING/)).toBeTruthy());
    // оптимистичная запись откатилась: после reload поле не покажет «сохранённую» сумму
    expect(loadActualPrices('32')).toEqual({});
    // «куплено» не осталось висеть без чека
    expect(loadBought('32').size).toBe(0);
  });
});
