import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';

import { AuthProvider } from '../components/AuthProvider';
import { ToastProvider } from '../components/ToastProvider';

import TripsPage from './TripsPage';

/** Список пуст; остальные запросы (auth/me) висят - нужен только пустой экран. */
const { get } = vi.hoisted(() => ({
  get: vi.fn((url: string) => (url === '/trips' ? Promise.resolve([]) : new Promise(() => {}))),
}));
vi.mock('../api/client', () => ({
  api: { get, post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
}));

function renderPage() {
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

describe('k1699 п.4: пустое состояние «Походов» с действием', () => {
  it('вместо текста - EmptyState с CTA, кнопка открывает форму создания', async () => {
    renderPage();
    expect(await screen.findByTestId('trips-empty')).toBeTruthy();
    expect(screen.queryByText(/кнопка «＋»/)).toBeNull();
    fireEvent.click(screen.getByTestId('trips-empty-cta'));
    expect(await screen.findByRole('button', { name: 'Создать' })).toBeTruthy();
  });
});
