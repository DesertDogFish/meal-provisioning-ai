import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';


import { AuthProvider } from '../components/AuthProvider';
import { ToastProvider } from '../components/ToastProvider';

import TripsPage from './TripsPage';

/**
 * k543: экран «Походы» показывает локальную копию списка СРАЗУ, не ожидая сеть.
 * GET /trips здесь никогда не отвечает — это и есть «сеть пропала/тормозит».
 */
vi.mock('../api/client', () => ({
  api: { get: vi.fn(() => new Promise(() => {})), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
}));

describe('TripsPage — k543 локальная копия сразу', () => {
  it('список из localStorage виден, пока сеть не ответила', async () => {
    localStorage.clear();
    localStorage.setItem('trips-cache-v1', JSON.stringify({
      at: Date.now(),
      list: [{ id: 't1', name: 'Поход из кэша', startDate: '2026-06-01', endDate: '2026-06-03', defaultPeople: 2 }],
    }));
    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <TripsPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Поход из кэша')).toBeTruthy());
    expect(screen.queryByText('Не удалось загрузить данные')).toBeNull();
  });
});
