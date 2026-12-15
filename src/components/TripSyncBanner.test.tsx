/// <reference types="vitest/globals" />
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => {
  const state = {
    syncing: false,
    pending: 1,
    lastRunAt: null as number | null,
    lastSent: 0,
    lastFailed: 0,
    lastDropped: 0,
    lastOutcome: 'remaining' as 'offline' | 'busy' | 'empty' | 'remaining' | 'succeeded' | null,
    stuckCount: 0,
    authWaiting: 0,
    currentItemId: null as string | null,
    runTotal: 0,
    runDone: 0,
    nextRunAt: null as number | null,
  };
  return {
    state,
    stageEvent: 'provision-trip-stage-changed',
    flushStage: vi.fn(async () => {}),
    forceSync: vi.fn(async () => ({
      sent: 0, failed: 0, total: 0, skipped: false, dropped: 0, reason: 'empty' as const,
    })),
    refreshPending: vi.fn(async () => 1),
  };
});

vi.mock('../sync/NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => true, subscribe: () => () => {} },
}));

vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => mocks.state,
    subscribe: () => () => {},
    refreshPending: mocks.refreshPending,
    forceSync: mocks.forceSync,
  },
}));

vi.mock('../utils/tripStaging', () => ({
  STAGE_EVENT: mocks.stageEvent,
  flushPendingStageWrites: mocks.flushStage,
}));

import TripSyncBanner from './TripSyncBanner';

describe('TripSyncBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.pending = 1;
    mocks.state.syncing = false;
  });

  it('«Повторить» сначала досылает канал этапа, потом общую очередь', async () => {
    render(<TripSyncBanner />);
    // Эффект на монтировании тоже досылает (online + pending): даём ему завершиться,
    // дальше проверяем именно кнопку.
    await waitFor(() => expect(mocks.forceSync).toHaveBeenCalledTimes(1));
    vi.clearAllMocks();

    // Флаш этапа не завершён, пока не разрешим: так видно ПОРЯДОК, а не только факт вызова.
    let releaseStage!: () => void;
    mocks.flushStage.mockImplementationOnce(
      () => new Promise<void>((resolve) => { releaseStage = resolve; }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(mocks.flushStage).toHaveBeenCalledTimes(1);
    expect(mocks.forceSync).not.toHaveBeenCalled();
    releaseStage();
    await waitFor(() => expect(mocks.forceSync).toHaveBeenCalledTimes(1));
  });

  it('плашка вне потока: живёт в слое статусов, а не в разметке страницы', async () => {
    const { container } = render(<TripSyncBanner />);

    const banner = await screen.findByTestId('trip-sync-banner');
    expect(container.contains(banner)).toBe(false);
    expect(document.getElementById('status-banners')?.contains(banner)).toBe(true);
  });

  it('событие этапа пересчитывает счётчик', async () => {
    mocks.state.pending = 0; // без авто-досылки на монтировании
    render(<TripSyncBanner />);
    mocks.refreshPending.mockClear();

    act(() => { window.dispatchEvent(new Event(mocks.stageEvent)); });

    await waitFor(() => expect(mocks.refreshPending).toHaveBeenCalledTimes(1));
  });
});
