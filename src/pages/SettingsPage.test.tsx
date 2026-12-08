/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const USER = { id: 'u1', email: 'ivan@example.com', firstName: 'Иван', lastName: 'Петров', role: 'ADMIN' };
const logout = vi.fn(async () => {});
const showSuccess = vi.fn();
const showError = vi.fn();
const showInfo = vi.fn();
const forceSync = vi.fn(async () => ({ sent: 0, failed: 0, total: 0 }));

vi.mock('../components/AuthProvider', () => ({
  useAuth: () => ({
    user: USER,
    loading: false,
    profileError: false,
    logout,
  }),
}));

vi.mock('../components/ToastProvider', () => ({
  useToast: () => ({ showSuccess, showError, showInfo }),
}));

vi.mock('../hooks/useOffline', () => ({ useOffline: () => ({ online: true }) }));

vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => ({ pending: 0, syncing: false }),
    subscribe: () => () => {},
    refreshPending: async () => 0,
    forceSync: () => forceSync(),
  },
}));

vi.mock('../sync/syncSettings', () => ({
  SYNC_INTERVALS_MIN: [5, 10, 30],
  getSyncSettings: () => ({ enabled: true, intervalMin: 5 }),
  setSyncSettings: vi.fn(),
  subscribeSyncSettings: () => () => {},
}));

vi.mock('../db/indexedDb', () => ({ db: { products: { clear: vi.fn() }, recipes: { clear: vi.fn() } } }));

import SettingsPage from './SettingsPage';

function renderPage() {
  return render(<MemoryRouter initialEntries={['/settings']}><SettingsPage /></MemoryRouter>);
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'dark';
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe('SettingsPage (k864)', () => {
  it('профиль: имя, locked-логин, смена пароля и выход', () => {
    renderPage();
    expect(screen.getByTestId('settings-email')).toHaveTextContent('ivan@example.com');
    expect(screen.getByTestId('settings-name')).toHaveValue('Иван Петров');
    expect(screen.getByTestId('settings-change-password')).toBeInTheDocument();
    expect(screen.getByTestId('settings-logout')).toBeInTheDocument();
  });

  it('имя сохраняется локально и показывает success', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('settings-name'), { target: { value: 'Пётр Иванов' } });
    fireEvent.click(screen.getByTestId('settings-save-name'));
    expect(localStorage.getItem('pv-settings-name')).toBe('Пётр Иванов');
    expect(showSuccess).toHaveBeenCalled();
  });

  it('тема переключается, применяется и персистится в pv-theme', async () => {
    renderPage();
    fireEvent.click(screen.getByTestId('settings-nav-look'));
    await waitFor(() => expect(screen.getByTestId('settings-theme-light')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('settings-theme-light'));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('pv-theme')).toBe('light');
    fireEvent.click(screen.getByTestId('settings-theme-auto'));
    expect(localStorage.getItem('pv-theme')).toBe('auto');
  });

  it('пароль: короткий и несовпадающий отклоняются, валидный закрывает форму', async () => {
    renderPage();
    fireEvent.click(screen.getByTestId('settings-change-password'));
    fireEvent.change(screen.getByTestId('settings-password-current'), { target: { value: 'oldpass1' } });
    fireEvent.change(screen.getByTestId('settings-password-next'), { target: { value: 'short' } });
    fireEvent.change(screen.getByTestId('settings-password-repeat'), { target: { value: 'short' } });
    fireEvent.click(screen.getByTestId('settings-password-submit'));
    expect(screen.getByTestId('settings-password-error')).toHaveTextContent('8');

    fireEvent.change(screen.getByTestId('settings-password-next'), { target: { value: 'newpass123' } });
    fireEvent.change(screen.getByTestId('settings-password-repeat'), { target: { value: 'newpass124' } });
    fireEvent.click(screen.getByTestId('settings-password-submit'));
    expect(screen.getByTestId('settings-password-error')).toHaveTextContent('не совпадают');

    fireEvent.change(screen.getByTestId('settings-password-repeat'), { target: { value: 'newpass123' } });
    fireEvent.click(screen.getByTestId('settings-password-submit'));
    await waitFor(() => expect(screen.queryByTestId('settings-password-error')).toBeNull());
    expect(showInfo).toHaveBeenCalled();
  });

  it('офлайн-раздел: очередь и кнопки синка/очистки', () => {
    renderPage();
    fireEvent.click(screen.getByTestId('settings-nav-offline'));
    expect(screen.getByTestId('settings-sync-state')).toHaveTextContent('всё отправлено');
    expect(screen.getByTestId('settings-sync-now')).toBeEnabled();
    expect(screen.getByTestId('settings-clear-cache')).toBeInTheDocument();
  });

  it('выход вызывает logout', async () => {
    renderPage();
    fireEvent.click(screen.getByTestId('settings-logout'));
    await waitFor(() => expect(logout).toHaveBeenCalled());
  });
});
