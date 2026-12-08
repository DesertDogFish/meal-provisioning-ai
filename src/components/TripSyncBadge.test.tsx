/// <reference types="vitest/globals" />
import { createElement } from 'react';
import { render, screen, cleanup } from '@testing-library/react';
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
  syncQueue: { getAll: async () => [{ id: '1', lastError: 'Сеть недоступна' }, { id: '2' }] },
}));

import TripSyncBadge from './TripSyncBadge';

afterEach(() => cleanup());

describe('TripSyncBadge (k704)', () => {
  it('офлайн показывает счётчик очереди и повтор', async () => {
    render(createElement(TripSyncBadge));
    expect(await screen.findByText('Офлайн · в очереди 2')).toBeInTheDocument();
    expect(screen.getByTestId('trip-sync-retry')).toBeInTheDocument();
  });
});
