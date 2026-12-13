import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * k2453 (BUG-3): у приложения ОДНО мнение о сети.
 *
 * До фикса useOffline держал собственную копию online и мог переключить её
 * подсказкой probeOnline() мимо networkMonitor: баннер «нет связи» говорил
 * «офлайн», а точка статуса и плашка — «онлайн» (и наоборот).
 */
const mocks = vi.hoisted(() => ({
  online: true,
  probe: vi.fn(async () => false),
  listeners: [] as Array<(online: boolean) => void>,
}));

vi.mock('../sync/NetworkMonitor', () => ({
  networkMonitor: {
    isOnline: () => mocks.online,
    subscribe: (cb: (online: boolean) => void) => {
      mocks.listeners.push(cb);
      return () => {
        const i = mocks.listeners.indexOf(cb);
        if (i >= 0) mocks.listeners.splice(i, 1);
      };
    },
  },
  probeOnline: () => mocks.probe(),
}));

vi.mock('../repositories/RepositoryFactory', () => ({
  isOfflineMode: () => !mocks.online,
}));

import { useOffline } from './useOffline';

beforeEach(() => {
  mocks.online = true;
  mocks.listeners.length = 0;
  mocks.probe.mockClear();
  mocks.probe.mockResolvedValue(false);
});

describe('useOffline', () => {
  it('returns online and offlineMode', () => {
    const { result } = renderHook(() => useOffline());
    expect(typeof result.current.online).toBe('boolean');
    expect(typeof result.current.offlineMode).toBe('boolean');
  });

  it('не расходится с индикатором: probeOnline не переключает online мимо networkMonitor', async () => {
    const { result } = renderHook(() => useOffline());
    // Дать отработать возможному асинхронному оверрайду (сегодня probe → false).
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(result.current.online).toBe(true);
    expect(result.current.offlineMode).toBe(false);
  });

  it('смена networkMonitor обновляет online и offlineMode (индикатор и баннеры читают её же)', () => {
    const { result } = renderHook(() => useOffline());
    mocks.online = false;
    act(() => { mocks.listeners.forEach((cb) => cb(false)); });
    expect(result.current.online).toBe(false);
    expect(result.current.offlineMode).toBe(true);
    mocks.online = true;
    act(() => { mocks.listeners.forEach((cb) => cb(true)); });
    expect(result.current.online).toBe(true);
    expect(result.current.offlineMode).toBe(false);
  });
});
