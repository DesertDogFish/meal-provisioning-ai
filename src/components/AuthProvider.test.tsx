import 'fake-indexeddb/auto';
/**
 * План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.7): /auth/me — ОДИН раз
 * на сессию. Провайдер: single-flight загрузка, refresh после логина,
 * logout-инвалидация, подписка на session-lost, profileError.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { clearTokens, getTokens, saveTokens } from '../db/authStorage';

const sessionLostHandlers: Array<() => void> = [];
const getMock = vi.fn();
const postMock = vi.fn();
vi.mock('../api/client', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    onSessionLost: (h: () => void) => { sessionLostHandlers.push(h); return () => {}; },
  },
}));

import { AuthProvider, useAuth } from './AuthProvider';
import ProtectedRoute from './ProtectedRoute';

const stopAutoSync = vi.fn();
vi.mock('../sync/SyncManager', () => ({
  syncManager: { stopAutoSync: () => stopAutoSync() },
}));

const ADMIN = { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'ADMIN' };

function Probe() {
  const { user, isAdmin, loading, profileError, refresh, logout } = useAuth();
  return (
    <div>
      <span data-testid="probe-user">{user ? user.email : 'none'}</span>
      <span data-testid="probe-admin">{String(isAdmin)}</span>
      <span data-testid="probe-loading">{String(loading)}</span>
      <span data-testid="probe-error">{String(profileError)}</span>
      <button data-testid="probe-refresh" onClick={() => void refresh()}>refresh</button>
      <button data-testid="probe-logout" onClick={() => void logout()}>logout</button>
    </div>
  );
}

function renderTree(initialEntry = '/x') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        {/* дерево как в App: несколько ProtectedRoute + контент — каждый раньше
            делал СВОЙ /auth/me (аудит: до 7 запросов) */}
        <ProtectedRoute><Probe /></ProtectedRoute>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('AuthProvider (cleanup-п.7)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    sessionLostHandlers.length = 0;
    localStorage.clear();
    localStorage.setItem('accessToken', 'mock-access-token-1');
    // Быстрый старт по кэшу профиля (исправление «минуты на спиннере»):
    // если в Dexie остался профиль от прошлого теста, AuthProvider отдаст
    // интерфейс сразу и НЕ пойдёт в /auth/me — тесты это ломало.
    await clearTokens();
    getMock.mockResolvedValue(ADMIN);
    postMock.mockResolvedValue(null);
  });

  it('один GET /auth/me на сессию, контекст раздаёт user/isAdmin', async () => {
    renderTree();
    expect(await screen.findByText('a@b.c')).toBeTruthy();
    expect(screen.getByTestId('probe-admin').textContent).toBe('true');
    const meCalls = getMock.mock.calls.filter(c => c[0] === '/auth/me');
    expect(meCalls.length).toBe(1);
  });

  it('без токена — запроса нет, ProtectedRoute редиректит (контент не рендерится)', async () => {
    localStorage.removeItem('accessToken');
    renderTree();
    await waitFor(() => expect(screen.queryByTestId('probe-user')).toBeNull());
    expect(getMock).not.toHaveBeenCalled();
  });

  it('ошибка /auth/me → чистит токены, profileError=true', async () => {
    getMock.mockRejectedValue(new Error('401'));
    renderTree();
    await waitFor(() => expect(localStorage.getItem('accessToken')).toBeNull());
    // ProtectedRoute редиректил — проба не рендерится; токены очищены
    expect(screen.queryByTestId('probe-user')).toBeNull();
  });

  it('refresh после логина перечитывает /auth/me (смена роли видна)', async () => {
    const user = userEvent.setup();
    renderTree();
    await screen.findByText('a@b.c');
    getMock.mockResolvedValue({ ...ADMIN, role: 'USER', email: 'u@b.c' });
    await user.click(screen.getByTestId('probe-refresh'));
    expect(await screen.findByText('u@b.c')).toBeTruthy();
    expect(screen.getByTestId('probe-admin').textContent).toBe('false');
  });

  it('logout: POST /auth/logout + токены очищены + контекст пуст', async () => {
    const user = userEvent.setup();
    localStorage.setItem('refreshToken', 'rt-1');
    renderTree();
    await screen.findByText('a@b.c');
    await user.click(screen.getByTestId('probe-logout'));
    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/auth/logout', { refreshToken: 'rt-1' }));
    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('logout останавливает автосинк: после выхода таймер не дёргает API без сессии', async () => {
    const user = userEvent.setup();
    renderTree();
    await screen.findByText('a@b.c');
    expect(stopAutoSync).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('probe-logout'));
    await waitFor(() => expect(stopAutoSync).toHaveBeenCalled());
  });

  it('session-lost событие обнуляет пользователя (редирект на /login)', async () => {
    renderTree();
    await screen.findByText('a@b.c');
    act(() => { sessionLostHandlers.forEach(h => h()); });
    await waitFor(() => expect(screen.queryByTestId('probe-user')).toBeNull());
  });

  it('logout чистит токены и в Dexie: после перезагрузки без сети сессия не восстанавливается', async () => {
    const user = userEvent.setup();
    localStorage.setItem('refreshToken', 'rt-1');
    await saveTokens('at-dexie', 'rt-dexie');
    renderTree();
    await screen.findByText('a@b.c');
    await user.click(screen.getByTestId('probe-logout'));
    await waitFor(async () => expect(await getTokens()).toBeNull());
  });

  it('session-lost чистит токены и в Dexie', async () => {
    await saveTokens('at-dexie', 'rt-dexie');
    renderTree();
    await screen.findByText('a@b.c');
    act(() => { sessionLostHandlers.forEach(h => h()); });
    await waitFor(async () => expect(await getTokens()).toBeNull());
  });

  it('баг (e2e navigation-п.10): монтирование БЕЗ токена → логин → refresh() реально запрашивает /auth/me', async () => {
    // Воспроизводит залипание «Проверяем сессию…»: старт с /login (токена нет),
    // затем токен появился (логин) и вызван refresh. Single-flight не должен
    // отдавать устаревший промис монтирования вместо настоящего /auth/me.
    localStorage.removeItem('accessToken');
    render(
      <MemoryRouter>
        <AuthProvider><Probe /></AuthProvider>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByTestId('probe-loading').textContent).toBe('false'));
    expect(getMock).not.toHaveBeenCalled();
    // «логин»: токен записан, страница НЕ перезагружалась (SPA-сценарий)
    localStorage.setItem('accessToken', 'tok-after-login');
    getMock.mockResolvedValue(ADMIN);
    const user = userEvent.setup();
    await user.click(screen.getByTestId('probe-refresh'));
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/auth/me'));
    expect(await screen.findByText('a@b.c')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('probe-loading').textContent).toBe('false'));
  });

  it('single-flight: refresh во время загрузки не плодит запросы', async () => {
    let resolveMe: (v: unknown) => void = () => {};
    getMock.mockReturnValue(new Promise(r => { resolveMe = r; }));
    render(
      <MemoryRouter>
        <AuthProvider><Probe /></AuthProvider>
      </MemoryRouter>
    );
    // первичная загрузка идёт (token есть) — loading=true
    await waitFor(() => expect(screen.getByTestId('probe-loading').textContent).toBe('true'));
    const user = userEvent.setup();
    await user.click(screen.getByTestId('probe-refresh')); // refresh во время in-flight
    resolveMe(ADMIN);
    expect(await screen.findByText('a@b.c')).toBeTruthy();
    const meCalls = getMock.mock.calls.filter(c => c[0] === '/auth/me');
    expect(meCalls.length).toBe(1);
  });
});
