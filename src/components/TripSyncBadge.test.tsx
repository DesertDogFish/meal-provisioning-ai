/// <reference types="vitest/globals" />
import { createElement } from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../hooks/useOffline', () => ({ useOffline: () => ({ online: false }) }));
vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => ({ syncing: false, pending: 2, lastFailed: 0 }),
    subscribe: () => () => {},
    refreshPending: async () => 2,
    forceSync: async () => ({}),
  },
}));
vi.mock('../sync/SyncQueue', () => ({
  syncQueue: {
    getAll: async () => [
      { id: '1', entityType: 'meal', action: 'update', payload: { mealId: 'm1' }, lastError: '409: данные изменены' },
      { id: '2' },
    ],
    remove: vi.fn(async () => {}),
  },
}));

import { syncQueue } from '../sync/SyncQueue';

import TripSyncBadge from './TripSyncBadge';

afterEach(() => cleanup());

describe('TripSyncBadge (k704)', () => {
  it('офлайн показывает счётчик очереди и повтор', async () => {
    render(createElement(TripSyncBadge));
    expect(await screen.findByText('Офлайн · в очереди 2')).toBeInTheDocument();
    expect(screen.getByTestId('trip-sync-retry')).toBeInTheDocument();
  });

  it('конфликт: показывает локальное/серверное и даёт выбор, откат снимает запись', async () => {
    const rollback = vi.fn();
    window.addEventListener('trip:rollback', rollback);
    render(createElement(TripSyncBadge));
    const conflict = await screen.findByTestId('trip-sync-conflict-1');
    expect(conflict).toHaveTextContent('Локально');
    expect(conflict).toHaveTextContent('409: данные изменены');
    expect(screen.getByTestId('trip-sync-keep-1')).toHaveTextContent('Оставить моё');
    fireEvent.click(screen.getByTestId('trip-sync-accept-1'));
    await screen.findByText('Офлайн · в очереди 2');
    expect(syncQueue.remove).toHaveBeenCalledWith('1');
    expect(rollback).toHaveBeenCalled();
    window.removeEventListener('trip:rollback', rollback);
  });
});
