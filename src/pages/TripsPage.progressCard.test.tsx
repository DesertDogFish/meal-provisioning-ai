import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { AuthProvider } from '../components/AuthProvider';
import { ToastProvider } from '../components/ToastProvider';

import TripsPage from './TripsPage';

/**
 * Владелец 10.12.2026: на мобильной карточке подпись «куплено 82 %» врала —
 * полоса про воркфлоу (5 этапов), а не про закупку. Проверяем:
 * готовый поход = 100 % и подпись «Этап 5 из 5 · Итог · куплено 2 из 2»;
 * меню утверждено, куплено 0 из 2 → 40 % и подпись про этап «Магазин», а не «100 %».
 */

const TRIPS = [
  {
    id: '32', name: 'Parity Trip', startDate: '2026-06-01', endDate: '2026-06-03', defaultPeople: 2,
    menuApproved: true,
    progress: { stage: 'checks', meals: 1, checklistTotal: 2, facts: 2, factsTotal: 2, totalCost: 100, costPerPerson: 50 },
  },
  {
    id: '33', name: 'Поход без закупки', startDate: '2026-06-05', endDate: '2026-06-06', defaultPeople: 2,
    menuApproved: true,
    progress: { stage: 'store', meals: 1, checklistTotal: 2, facts: 0, factsTotal: 2, totalCost: 0, costPerPerson: 0 },
  },
];

// Список отдаём сразу; остальные запросы (auth/me, «взято» с сервера) не отвечают —
// для подписи и полосы достаточно локального стейджа.
vi.mock('../api/client', () => ({
  api: {
    get: vi.fn((url: string) => (url === '/trips' ? Promise.resolve(TRIPS) : new Promise(() => {}))),
    post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}),
  },
}));

// «взято» — из локального стейджа (в бою его наполняет Dexie/сервер).
vi.mock('../utils/tripStaging', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/tripStaging')>();
  return {
    ...actual,
    loadBought: (tripId: string) => new Set(tripId === '32' ? ['a@1', 'b@2'] : []),
  };
});

function renderMobile() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
  return render(
    <MemoryRouter>
      <AuthProvider>
        <ToastProvider>
          <TripsPage />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const barWidth = (tripId: string): string => {
  const row = screen.getByTestId(`trip-progress-${tripId}`);
  const fill = row.querySelector('.bar > span') as HTMLElement | null;
  return fill?.style.width ?? '';
};

describe('TripsPage — подпись и полоса прогресса не врут (10.12.2026)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('готовый поход: полоса 100 %, подпись — этап 5 и «куплено 2 из 2»', async () => {
    renderMobile();
    await waitFor(() => expect(screen.getByText('Parity Trip')).toBeTruthy());
    expect(barWidth('32')).toBe('100%');
    const caption = screen.getByTestId('trip-stage-32').textContent ?? '';
    expect(caption).toBe('Этап 5 из 5 · Итог · куплено 2 из 2');
    expect(caption).not.toMatch(/%/); // процент «куплено N %» больше не показываем
  });

  it('меню утверждено, куплено 0 из 2 → 40 %, подпись про этап «Магазин», не 100 %', async () => {
    renderMobile();
    await waitFor(() => expect(screen.getByText('Поход без закупки')).toBeTruthy());
    expect(barWidth('33')).toBe('40%');
    expect(barWidth('33')).not.toBe('100%');
    const caption = screen.getByTestId('trip-stage-33').textContent ?? '';
    expect(caption).toBe('Этап 3 из 5 · Магазин · куплено 0 из 2');
  });
});
