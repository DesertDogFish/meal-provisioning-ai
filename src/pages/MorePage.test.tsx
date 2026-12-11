/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const logout = vi.fn(async () => {});
const showSuccess = vi.fn();
const showError = vi.fn();
const getResolutionReport = vi.fn(async () => ({ summary: { unresolved: 1, suggested: 1 }, items: [] }));
const syncState = vi.hoisted(() => ({ pending: 0, stuckCount: 0, syncing: false, lastFailed: 0 }));

vi.mock('../components/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'ivan@example.com', firstName: 'Иван', lastName: 'Петров', role: 'ADMIN' }, isAdmin: true, logout }),
}));
vi.mock('../components/ToastProvider', () => ({ useToast: () => ({ showSuccess, showError }) }));
vi.mock('../hooks/useOffline', () => ({ useOffline: () => ({ online: true }) }));
vi.mock('../api/resolution', () => ({ getResolutionReport: () => getResolutionReport() }));
vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => syncState,
    subscribe: () => () => {},
    refreshPending: async () => syncState.pending,
  },
}));

import MorePage from './MorePage';

function renderPage() {
  return render(<MemoryRouter initialEntries={['/more']}><MorePage /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(syncState, { pending: 0, stuckCount: 0, syncing: false, lastFailed: 0 });
});
afterEach(() => cleanup());

describe('MorePage (k870)', () => {
  it('сервис: интеграции и разбор со счётчиком ожидающих', async () => {
    renderPage();
    expect(screen.getByTestId('more-integrations')).toHaveAttribute('href', '/integrations');
    expect(screen.getByTestId('more-resolution')).toHaveAttribute('href', '/resolution');
    await waitFor(() => expect(screen.getByTestId('more-resolution-badge')).toHaveTextContent('2'));
    expect(screen.getByText('2 ждут решения')).toBeInTheDocument();
  });

  it('аккаунт: настройки и ссылка на синхронизацию без бейджа при пустой очереди', () => {
    getResolutionReport.mockReturnValueOnce(new Promise(() => {}));
    renderPage();
    expect(screen.getByTestId('more-settings')).toHaveAttribute('href', '/settings');
    expect(screen.getByTestId('more-sync')).toHaveAttribute('href', '/sync');
    expect(screen.getByTestId('more-sync-status')).toHaveTextContent('всё отправлено');
    expect(screen.queryByTestId('more-sync-badge')).toBeNull();
  });

  it('бейдж синхронизации считает ожидающие правки, а не «онлайн»', () => {
    getResolutionReport.mockReturnValueOnce(new Promise(() => {}));
    syncState.pending = 3;
    renderPage();
    expect(screen.getByTestId('more-sync-badge')).toHaveTextContent('3');
    expect(screen.getByTestId('more-sync-status')).toHaveTextContent('3 ждут');
  });

  it('застрявшая правка важнее ожидающих', () => {
    getResolutionReport.mockReturnValueOnce(new Promise(() => {}));
    Object.assign(syncState, { pending: 3, stuckCount: 1 });
    renderPage();
    expect(screen.getByTestId('more-sync-badge')).toHaveTextContent('1');
    expect(screen.getByTestId('more-sync-status')).toHaveTextContent('1 застряла');
  });

  it('выход вызывает logout', async () => {
    renderPage();
    fireEvent.click(screen.getByTestId('more-logout'));
    await waitFor(() => expect(logout).toHaveBeenCalled());
  });

  it('ошибка счётчика не ломает экран', async () => {
    getResolutionReport.mockRejectedValueOnce(new Error('fail'));
    renderPage();
    await waitFor(() => expect(screen.getByText('счётчик недоступен')).toBeInTheDocument());
  });

  it('мобильный «Ещё»: та же ссылка на синхронизацию и бейдж', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;
    syncState.pending = 2;
    getResolutionReport.mockReturnValueOnce(new Promise(() => {}));
    try {
      renderPage();
      expect(screen.getByTestId('m-more')).toBeInTheDocument();
      expect(screen.getByTestId('more-sync')).toHaveAttribute('href', '/sync');
      expect(screen.getByTestId('more-sync-badge')).toHaveTextContent('2');
    } finally {
      window.matchMedia = original;
    }
  });
});
