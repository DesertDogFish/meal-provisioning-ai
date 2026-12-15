import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';

import { AuthProvider } from '../components/AuthProvider';
import { ToastProvider } from '../components/ToastProvider';

import TripsPage from './TripsPage';

/** '/trips' падает, остальные запросы (auth/me) висят: нужен только экран ошибки. */
const { get } = vi.hoisted(() => ({
  get: vi.fn((url: string) => (url === '/trips' ? Promise.reject(new Error('Сервер недоступен')) : new Promise(() => {}))),
}));
vi.mock('../api/client', () => ({
  api: { get, post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
}));

/** k1699: управляемый онлайн-статус для офлайн-ветки. */
const offlineState = vi.hoisted(() => ({ online: true }));
vi.mock('../hooks/useOffline', () => ({ useOffline: () => ({ online: offlineState.online, offlineMode: false }) }));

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

describe('k1699 P1: ошибка списка походов', () => {
  it('показывает текст ошибки и «Повторить», кнопка повторяет запрос', async () => {
    renderPage();
    const retry = await screen.findByRole('button', { name: 'Повторить' });
    expect(screen.getAllByRole('alert').some((el) => el.textContent?.includes('Повторить'))).toBe(true);
    const calls = () => get.mock.calls.filter(([u]) => u === '/trips').length;
    const before = calls();
    fireEvent.click(retry);
    await waitFor(() => expect(calls()).toBe(before + 1));
  });
});

describe('k3460: загрузка списка — скелетон, а не полноэкранный спиннер', () => {
  it('пока грузится /trips — screen-skeleton и шапка «Походы», page-loader нет', async () => {
    const original = get.getMockImplementation();
    get.mockImplementation(() => new Promise(() => {}));
    try {
      renderPage();
      expect(await screen.findByTestId('screen-skeleton')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Походы' })).toBeTruthy();
      expect(screen.queryByTestId('page-loader')).toBeNull();
    } finally {
      if (original) get.mockImplementation(original);
    }
  });
});

describe('k1699: офлайн-ветка Поездок', () => {
  it('показывает офлайн-баннер, когда сеть пропала', async () => {
    offlineState.online = false;
    get.mockImplementation((url: string) => (url === '/trips' ? Promise.resolve([]) : new Promise(() => {})));
    renderPage();
    expect(await screen.findByTestId('screen-offline')).toBeTruthy();
    offlineState.online = true;
  });
});
