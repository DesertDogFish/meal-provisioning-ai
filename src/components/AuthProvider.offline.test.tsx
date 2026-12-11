import 'fake-indexeddb/auto';

import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { api } from '../api/client';
import { db } from '../db/indexedDb';
import { saveProfile, saveTokens } from '../db/authStorage';

import { AuthProvider, useAuth } from './AuthProvider';

/**
 * Задача offline-first-mobile, подзадача 6: офлайн-логин.
 *
 * Главное различие, которое проверяется: «нет сети» ≠ «сессия недействительна».
 * Раньше ЛЮБОЙ сбой /auth/me чистил токены и выкидывал на логин — офлайн-вход
 * был невозможен по определению.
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

const USER = { id: '1', email: 'a@b.c', role: 'ADMIN', firstName: 'И', lastName: 'Т' };

/** Компонент-зонд: показывает состояние контекста. */
function Probe() {
  const { user, loading, profileError } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="email">{user?.email ?? 'нет'}</span>
      <span data-testid="role">{user?.role ?? 'нет'}</span>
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

/** Ошибка сети без HTTP-статуса — то, что даёт fetch при офлайне. */
const networkError = () => Object.assign(new TypeError('Failed to fetch'), {});

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  await db.table('auth').clear();
});

afterEach(async () => {
  localStorage.clear();
  // Очистка и после теста: поздняя запись из незавершённого промиса не должна
  // протекать в следующий тест (флейк «expected a@b.c to be нет»).
  await db.table('auth').clear();
});

describe('офлайн-логин (offline-first-mobile п.6)', () => {
  it('нет сети + кэш профиля → вход проходит, роль сохранена', async () => {
    localStorage.setItem('accessToken', 'tok');
    localStorage.setItem('refreshToken', 'ref');
    await saveTokens('tok', 'ref');
    await saveProfile(USER);
    (api.get as any).mockRejectedValue(networkError());

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    // Это главное: при офлайне не выкинуло на логин.
    expect(screen.getByTestId('email').textContent).toBe('a@b.c');
    expect(screen.getByTestId('role').textContent).toBe('ADMIN');
  });

  it('нет сети и НЕТ кэша → «нужна сеть», но токены не выброшены', async () => {
    localStorage.setItem('accessToken', 'tok');
    (api.get as any).mockRejectedValue(networkError());

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('email').textContent).toBe('нет');
    expect(screen.getByTestId('profile-error').textContent).toBe('true');
    // Токен остался: сеть вернётся — войдём без повторного пароля.
    expect(localStorage.getItem('accessToken')).toBe('tok');
  });

  it('токены восстанавливаются из Dexie, если localStorage пуст', async () => {
    await saveTokens('from-dexie', 'ref-dexie');
    await saveProfile(USER);
    (api.get as any).mockRejectedValue(networkError());

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('email').textContent).toBe('a@b.c');
    expect(localStorage.getItem('accessToken')).toBe('from-dexie');
  });

  it('ДО подъёма токена из Dexie loading = true (иначе редирект на первом кадре)', async () => {
    // Регрессия: loading стартовал как Boolean(localStorage.token) → false,
    // когда токен лежал только в Dexie. ProtectedRoute успевал увидеть
    // «не авторизован» и дёрнуть /login до восстановления.
    await saveTokens('from-dexie', 'ref-dexie');
    await saveProfile(USER);
    // Профиль отдаём с задержкой, чтобы поймать промежуточное состояние.
    (api.get as any).mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(USER), 30)),
    );

    renderProbe();

    // Первый кадр: ещё проверяем, а НЕ «не авторизован».
    expect(screen.getByTestId('loading').textContent).toBe('true');
    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('email').textContent).toBe('a@b.c');
  });

  it('401 (сессия мертва) → токены очищаются, отличие от офлайна', async () => {
    localStorage.setItem('accessToken', 'tok');
    await saveTokens('tok', 'ref');
    // ВАЖНО: профиль в кэше должен ОТСУТСТВОВАТЬ. С быстрым стартом по кэшу
    // (исправление «минуты на спиннере») наличие профиля означает, что до
    // /auth/me дело не доходит вовсе — и 401 не воспроизводится. Прошлый тест
    // в этом файле профиль как раз сохраняет, поэтому чистим явно.
    await db.table('auth').delete('profile');
    // ApiClientError всегда со статусом — это НЕ сеть.
    (api.get as any).mockRejectedValue({ status: 401, detail: 'Unauthorized' });

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('email').textContent).toBe('нет');
    expect(localStorage.getItem('accessToken')).toBeNull();
    // И из Dexie тоже — иначе следующий старт поднял бы мёртвый токен.
    await waitFor(async () => {
      expect(await db.table('auth').get('tokens')).toBeUndefined();
    });
  });

  it('сеть есть, профиль получен → кэшируется для будущего офлайна', async () => {
    localStorage.setItem('accessToken', 'tok');
    (api.get as any).mockResolvedValue(USER);

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('email').textContent).toBe('a@b.c'));
    await waitFor(async () => {
      const row = await db.table('auth').get('profile');
      expect(row?.profile?.email).toBe('a@b.c');
    });
  });
});
