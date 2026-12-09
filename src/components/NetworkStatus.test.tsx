/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => {
  const netListeners: Array<(v: boolean) => void> = [];
  const syncListeners: Array<(s: unknown) => void> = [];
  const sync = {
    syncing: false,
    pending: 0,
    lastRunAt: null as number | null,
    lastSent: 0,
    lastFailed: 0,
    lastDropped: 0,
    lastOutcome: null as 'offline' | 'busy' | 'empty' | 'remaining' | 'succeeded' | null,
  };
  const forceSync = vi.fn(async () => ({
    sent: 0,
    failed: 0,
    total: 0,
    skipped: false,
    dropped: 0,
    reason: 'empty' as const,
  }));
  return { netListeners, syncListeners, state: { online: true }, sync, forceSync };
});

vi.mock('../sync/NetworkMonitor', () => ({
  networkMonitor: {
    isOnline: () => mocks.state.online,
    subscribe: (cb: (v: boolean) => void) => {
      mocks.netListeners.push(cb);
      return () => {
        const i = mocks.netListeners.indexOf(cb);
        if (i >= 0) mocks.netListeners.splice(i, 1);
      };
    },
  },
}));

vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => mocks.sync,
    subscribe: (cb: (s: unknown) => void) => {
      mocks.syncListeners.push(cb);
      return () => {
        const i = mocks.syncListeners.indexOf(cb);
        if (i >= 0) mocks.syncListeners.splice(i, 1);
      };
    },
    forceSync: mocks.forceSync,
  },
}));

import NetworkStatus from './NetworkStatus';

/** Обновить состояние синка и уведомить подписчиков. */
function setSync(patch: Partial<typeof mocks.sync>) {
  Object.assign(mocks.sync, patch);
  act(() => { mocks.syncListeners.forEach((cb) => cb(mocks.sync)); });
}

describe('NetworkStatus', () => {
  beforeEach(() => {
    mocks.state.online = true;
    mocks.netListeners.length = 0;
    mocks.syncListeners.length = 0;
    mocks.forceSync.mockClear();
    Object.assign(mocks.sync, {
      syncing: false,
      pending: 0,
      lastRunAt: null,
      lastSent: 0,
      lastFailed: 0,
      lastDropped: 0,
      lastOutcome: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders nothing when online and idle', () => {
    render(<NetworkStatus />);
    expect(screen.queryByTestId('network-status')).not.toBeInTheDocument();
  });

  it('shows the offline pill when offline', () => {
    mocks.state.online = false;
    render(<NetworkStatus />);
    expect(screen.getByText(/Нет связи/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Повторить/i })).not.toBeInTheDocument();
  });

  it('reacts to network changes', () => {
    render(<NetworkStatus />);
    expect(screen.queryByTestId('network-status')).not.toBeInTheDocument();
    act(() => { mocks.netListeners.forEach((cb) => cb(false)); });
    expect(screen.getByText(/Нет связи/i)).toBeInTheDocument();
    act(() => { mocks.netListeners.forEach((cb) => cb(true)); });
    expect(screen.getByText(/Снова на связи/i)).toBeInTheDocument();
  });

  it('shows sync state while the queue is being sent', () => {
    setSync({ syncing: true, pending: 3 });
    render(<NetworkStatus />);
    expect(screen.getByText(/Синхронизируем/i)).toBeInTheDocument();
  });

  it('shows error with retry when the last run left items in the queue', () => {
    setSync({ pending: 2, lastOutcome: 'remaining', lastFailed: 2 });
    render(<NetworkStatus />);
    expect(screen.getByText(/Не удалось отправить/i)).toBeInTheDocument();
    act(() => { screen.getByRole('button', { name: /Повторить/i }).click(); });
    expect(mocks.forceSync).toHaveBeenCalledTimes(1);
  });

  it('stays hidden when nothing is pending', () => {
    setSync({ pending: 0, lastOutcome: 'remaining' });
    render(<NetworkStatus />);
    expect(screen.queryByTestId('network-status')).not.toBeInTheDocument();
  });

  it('fades «Снова на связи» out after the flash window', () => {
    vi.useFakeTimers();
    render(<NetworkStatus />);
    act(() => { mocks.netListeners.forEach((cb) => cb(false)); });
    act(() => { mocks.netListeners.forEach((cb) => cb(true)); });
    expect(screen.getByText(/Снова на связи/i)).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2300); });
    expect(screen.queryByText(/Снова на связи/i)).not.toBeInTheDocument();
  });
});
