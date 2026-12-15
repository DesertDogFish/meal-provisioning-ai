import 'fake-indexeddb/auto';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';

import { AuthProvider, useAuth } from './AuthProvider';

/**
 * Класс «setState после unmount» (tasks/auth-unmount-class.md).
 *
 * React 19 не предупреждает об обновлении размонтированного компонента, а
 * продолжение load() после teardown теста падало в react-dom
 * (ReferenceError: window is not defined в resolveUpdatePriority). Поэтому
 * проверяем сам инвариант: после unmount ни один setState не вызывается,
 * плюс не появляется unhandled rejection/error.
 *
 * Для наблюдения за вызовами сеттеров useState обёрнут счётчиком: это
 * единственный способ увидеть обновление состояния уже размонтированного
 * компонента (DOM после unmount не обновляется).
 */

const { log, getProfileMock, apiGetMock } = vi.hoisted(() => ({
  log: { recording: false, calls: [] as unknown[] },
  getProfileMock: vi.fn(),
  apiGetMock: vi.fn(),
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const useState = ((init?: unknown) => {
    const [value, setValue] = actual.useState(init);
    const wrapped = (arg: unknown) => {
      if (log.recording) log.calls.push(arg);
      return setValue(arg);
    };
    return [value, wrapped];
  }) as typeof actual.useState;
  return { ...actual, useState };
});

vi.mock('../api/client', () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
    post: vi.fn(),
    onSessionLost: () => () => {},
  },
}));

vi.mock('../sync/SyncManager', () => ({ syncManager: { stopAutoSync: vi.fn() } }));

vi.mock('../db/authStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../db/authStorage')>();
  return { ...actual, getProfile: (...args: unknown[]) => getProfileMock(...args) };
});

// process есть в рантайме vitest, но фронтовый tsconfig не подключает @types/node.
declare const process: {
  on(event: 'unhandledRejection', listener: (error: unknown) => void): void;
  off(event: 'unhandledRejection', listener: (error: unknown) => void): void;
};

const USER = { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'USER' };
const CACHED = { ...USER, email: 'cached@b.c' };

function Probe() {
  const { loading, user } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="email">{user?.email ?? 'none'}</span>
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem('accessToken', 'tok');
  log.recording = false;
  log.calls.length = 0;
  apiGetMock.mockResolvedValue(USER);
});

describe('AuthProvider: setState после unmount', () => {
  it('StrictMode: двойной эффект не оставляет loading навсегда', async () => {
    getProfileMock.mockResolvedValue(null);
    let resolveMe!: (value: unknown) => void;
    apiGetMock.mockReturnValue(new Promise((resolve) => { resolveMe = resolve; }));

    render(
      <StrictMode>
        <AuthProvider><Probe /></AuthProvider>
      </StrictMode>,
    );

    await waitFor(() => expect(apiGetMock).toHaveBeenCalled());
    await act(async () => { resolveMe(USER); });

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
  });

  it.each(Array.from({ length: 10 }, (_, i) => i + 1))(
    'unmount до резолва getProfile (повтор %i): ни одного setState и ни одного unhandled',
    async () => {
      let resolveProfile!: (value: unknown) => void;
      getProfileMock.mockReturnValue(new Promise((resolve) => { resolveProfile = resolve; }));

      const unhandled: unknown[] = [];
      const onUnhandled = (error: unknown) => unhandled.push(error);
      process.on('unhandledRejection', onUnhandled);
      window.addEventListener('error', onUnhandled);

      try {
        const { unmount } = render(<AuthProvider><Probe /></AuthProvider>);
        await waitFor(() => expect(getProfileMock).toHaveBeenCalled());

        unmount();
        log.recording = true;
        resolveProfile(CACHED);
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

        expect(log.calls).toEqual([]);
        expect(unhandled).toEqual([]);
      } finally {
        log.recording = false;
        process.off('unhandledRejection', onUnhandled);
        window.removeEventListener('error', onUnhandled);
      }
    },
  );
});
