/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const logout = vi.fn(async () => {});
const showSuccess = vi.fn();
const showError = vi.fn();
const getResolutionReport = vi.fn(async () => ({ summary: { unresolved: 1, suggested: 1 }, items: [] }));

vi.mock('../components/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'ivan@example.com', firstName: 'Иван', lastName: 'Петров', role: 'ADMIN' }, isAdmin: true, logout }),
}));
vi.mock('../components/ToastProvider', () => ({ useToast: () => ({ showSuccess, showError }) }));
vi.mock('../hooks/useOffline', () => ({ useOffline: () => ({ online: true }) }));
vi.mock('../api/resolution', () => ({ getResolutionReport: () => getResolutionReport() }));
vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => ({ pending: 0, syncing: false }),
    subscribe: () => () => {},
    refreshPending: async () => 0,
  },
}));

import MorePage from './MorePage';

function renderPage() {
  return render(<MemoryRouter initialEntries={['/more']}><MorePage /></MemoryRouter>);
}

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => cleanup());

describe('MorePage (k870)', () => {
  it('сервис: интеграции и разбор со счётчиком ожидающих', async () => {
    renderPage();
    expect(screen.getByTestId('more-integrations')).toHaveAttribute('href', '/integrations');
    expect(screen.getByTestId('more-resolution')).toHaveAttribute('href', '/resolution');
    await waitFor(() => expect(screen.getByTestId('more-resolution-badge')).toHaveTextContent('2'));
    expect(screen.getByText('2 ждут решения')).toBeInTheDocument();
  });

  it('аккаунт: настройки, статус синхронизации', () => {
    renderPage();
    expect(screen.getByTestId('more-settings')).toHaveAttribute('href', '/settings');
    expect(screen.getByTestId('more-sync-status')).toHaveTextContent('всё отправлено');
    expect(screen.getByTestId('more-sync-badge')).toHaveTextContent('ок');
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
});
