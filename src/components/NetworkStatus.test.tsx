/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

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

/** Плашка живёт в оболочке: в офлайне/ошибке она ведёт на /sync. */
function renderPill() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<NetworkStatus />} />
        <Route path="/sync" element={<div data-testid="sync-route">Синхронизация</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

/**
 * Обновить состояние сети и уведомить подписчиков. Стор (networkMonitor) —
 * единственный источник: подписчик обязан увидеть изменившийся снимок, а не
 * только событие (так сеть меняет и настоящий NetworkMonitor).
 */
function setNet(online: boolean) {
  mocks.state.online = online;
  act(() => { mocks.netListeners.forEach((cb) => cb(online)); });
}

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
    renderPill();
    expect(screen.queryByTestId('network-status')).not.toBeInTheDocument();
  });

  it('shows the offline pill when offline', () => {
    mocks.state.online = false;
    renderPill();
    expect(screen.getByText(/Нет связи/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Повторить/i })).not.toBeInTheDocument();
  });

  it('reacts to network changes', () => {
    renderPill();
    expect(screen.queryByTestId('network-status')).not.toBeInTheDocument();
    setNet(false);
    expect(screen.getByText(/Нет связи/i)).toBeInTheDocument();
    setNet(true);
    expect(screen.getByText(/Снова на связи/i)).toBeInTheDocument();
  });

  it('shows sync state while the queue is being sent', () => {
    setSync({ syncing: true, pending: 3 });
    renderPill();
    expect(screen.getByText(/Синхронизируем/i)).toBeInTheDocument();
  });

  it('shows error with retry when the last run left items in the queue', () => {
    setSync({ pending: 2, lastOutcome: 'remaining', lastFailed: 2 });
    renderPill();
    expect(screen.getByText(/Не удалось отправить/i)).toBeInTheDocument();
    act(() => { screen.getByRole('button', { name: /Повторить/i }).click(); });
    expect(mocks.forceSync).toHaveBeenCalledTimes(1);
    // «Повторить» — действие над очередью, а не переход на экран
    expect(screen.queryByTestId('sync-route')).toBeNull();
  });

  it('stays hidden when nothing is pending', () => {
    setSync({ pending: 0, lastOutcome: 'remaining' });
    renderPill();
    expect(screen.queryByTestId('network-status')).not.toBeInTheDocument();
  });

  it('fades «Снова на связи» out after the flash window', () => {
    vi.useFakeTimers();
    renderPill();
    setNet(false);
    setNet(true);
    expect(screen.getByText(/Снова на связи/i)).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2300); });
    expect(screen.queryByText(/Снова на связи/i)).not.toBeInTheDocument();
  });

  it('в офлайне плашка ведёт на /sync', () => {
    mocks.state.online = false;
    renderPill();
    fireEvent.click(screen.getByTestId('network-status-sync-link'));
    expect(screen.getByTestId('sync-route')).toBeInTheDocument();
  });

  it('при ошибке плашка ведёт на /sync', () => {
    setSync({ pending: 2, lastOutcome: 'remaining', lastFailed: 2 });
    renderPill();
    fireEvent.click(screen.getByTestId('network-status-sync-link'));
    expect(screen.getByTestId('sync-route')).toBeInTheDocument();
  });
});
