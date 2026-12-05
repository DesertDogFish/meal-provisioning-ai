import 'fake-indexeddb/auto';

import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { api } from '../api/client';
import { db } from '../db/indexedDb';
import { saveProfile, saveTokens } from '../db/authStorage';

import { AuthProvider, useAuth } from './AuthProvider';

/**
 * k430 (владелец: «хреново работает офлайн, он что-то грузит, а грузить нечего»).
 *
 * Проверяется ПОВЕДЕНИЕ СТАРТА без сети:
 *  - при кэше профиля НЕ уходит ни одного запроса (в том числе фонового /auth/me);
 *  - без кэша профиля /auth/me не зовётся вовсе (ждать нечего), а «нужна сеть»
 *    показывается сразу;
 *  - при СЕТИ всё как раньше: /auth/me вызывается, профиль кэшируется; после
 *    возвращения сети сессия до-проверяется (онлайн-поведение не сломано).
 */

vi.mock('../api/client', () => {
  const handlers: Array<() => void> = [];
  return {
    api: {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      del: vi.fn(),
      onSessionLost: (cb: () => void) => {
        handlers.push(cb);
        return () => { handlers.splice(handlers.indexOf(cb), 1); };
      },
    },
  };
});

// probeOnline — единственный вход «есть ли сеть» в AuthProvider. Мокаем его,
// чтобы управлять капителем сети, не трогая navigator.onLine (он в happy-dom
// раздаётся на весь файл и сломал бы соседние тесты).
const onlineState = { value: true };
vi.mock('../sync/NetworkMonitor', () => ({
  probeOnline: () => Promise.resolve(onlineState.value),
  networkMonitor: { isOnline: () => onlineState.value, subscribe: () => () => {} },
}));

const USER = { id: '1', email: 'a@b.c', role: 'ADMIN', firstName: 'И', lastName: 'Т' };

function Probe() {
  const { user, loading, profileError } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="email">{user?.email ?? 'нет'}</span>
      <span data-testid="profile-error">{String(profileError)}</span>
    </div>
  );
}

const renderProbe = () =>
  render(
    <MemoryRouter>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </MemoryRouter>,
  );

const flush = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  await db.table('auth').clear();
  onlineState.value = true;
});

afterEach(() => { localStorage.clear(); });

describe('k430: офлайн-старт не ходит в сеть', () => {
  it('нет сети + кэш профиля → НИ ОДНОГО запроса (в т.ч. фонового /auth/me)', async () => {
    localStorage.setItem('accessToken', 'tok');
    localStorage.setItem('refreshToken', 'ref');
    await saveTokens('tok', 'ref');
    await saveProfile(USER);
    onlineState.value = false;
    (api.get as any).mockResolvedValue(USER);

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('email').textContent).toBe('a@b.c');
    await flush();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('нет сети + кэша профиля НЕТ → /auth/me не зовётся, сразу «нужна сеть»', async () => {
    localStorage.setItem('accessToken', 'tok');
    await saveTokens('tok', 'ref');
    onlineState.value = false;
    (api.get as any).mockResolvedValue(USER);

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('profile-error').textContent).toBe('true');
    await flush();
    expect(api.get).not.toHaveBeenCalled();
    // Токен сохранён: как только сеть вернётся, вход пройдёт без пароля.
    expect(localStorage.getItem('accessToken')).toBe('tok');
  });

  it('сеть есть + кэш профиля → фоновый /auth/me по-прежнему идёт (онлайн не сломан)', async () => {
    localStorage.setItem('accessToken', 'tok');
    await saveTokens('tok', 'ref');
    await saveProfile({ ...USER, role: 'USER' });
    (api.get as any).mockResolvedValue(USER);

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    // Интерфейс на кэше сразу...
    expect(screen.getByTestId('email').textContent).toBe('a@b.c');
    // ...а роль догоняется с сервера.
    await flush();
    expect(api.get).toHaveBeenCalledWith('/auth/me');
  });

  it('без сети экран на кэше, сеть вернулась → следующая проверка сессии доходит до сервера', async () => {
    localStorage.setItem('accessToken', 'tok');
    await saveTokens('tok', 'ref');
    await saveProfile(USER);
    onlineState.value = false;
    (api.get as any).mockResolvedValue(USER);

    function RefreshProbe() {
      const { refresh } = useAuth();
      return <button data-testid="refresh" onClick={() => { void refresh(); }}>r</button>;
    }
    render(
      <MemoryRouter>
        <AuthProvider>
          <Probe />
          <RefreshProbe />
        </AuthProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(api.get).not.toHaveBeenCalled();

    onlineState.value = true; // сеть вернулась
    screen.getByTestId('refresh').click();

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/auth/me'));
  });
});
