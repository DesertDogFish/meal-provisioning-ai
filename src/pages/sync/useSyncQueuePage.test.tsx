import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SyncJournalRow, SyncQueueItem } from '../../db/schema';
import type { SyncState } from '../../sync/SyncManager';

const JOURNAL_EVENT = 'provision-sync-journal-changed';
const T0 = new Date(2026, 11, 10, 11, 40).getTime();
const HTTP_UNPROCESSABLE = 422;

const mocks = vi.hoisted(() => ({
  online: true,
  items: [] as SyncQueueItem[],
  journal: [] as SyncJournalRow[],
  dirty: [] as { scope: 'bought' | 'fact'; tripId: string }[],
  sync: {
    syncing: false,
    pending: 0,
    lastRunAt: null as number | null,
    lastSent: 0,
    lastFailed: 0,
    lastDropped: 0,
    lastOutcome: null,
    stuckCount: 0,
    authWaiting: 0,
    currentItemId: null as string | null,
    runTotal: 0,
    runDone: 0,
    nextRunAt: null as number | null,
  },
  getAll: vi.fn(),
  listJournal: vi.fn(),
  appendJournal: vi.fn(),
  remove: vi.fn(),
  clearQuarantine: vi.fn(),
  forceSync: vi.fn(),
  refreshPending: vi.fn(),
  confirm: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  rollbackQueuedEdit: vi.fn(),
  stageEvent: 'provision-stage-changed',
}));

vi.mock('../../components/ConfirmDialog', () => ({
  useConfirm: () => ({ confirm: mocks.confirm, dialog: null }),
}));

vi.mock('../../components/ToastProvider', () => ({
  useToast: () => ({ showSuccess: mocks.showSuccess, showError: mocks.showError }),
}));

vi.mock('../../hooks/useOffline', () => ({
  useOffline: () => ({ online: mocks.online }),
}));

vi.mock('../../offline/tripEditRollback', () => ({
  rollbackQueuedEdit: mocks.rollbackQueuedEdit,
}));

vi.mock('../../sync/SyncQueue', () => ({
  syncQueue: {
    getAll: mocks.getAll,
    remove: mocks.remove,
    clearQuarantine: mocks.clearQuarantine,
  },
}));

vi.mock('../../sync/SyncManager', () => ({
  syncManager: {
    getState: () => mocks.sync,
    subscribe: () => () => {},
    refreshPending: mocks.refreshPending,
    forceSync: mocks.forceSync,
  },
}));

vi.mock('../../sync/pendingCount', () => ({
  loadDirtyChecklistScopes: async () => mocks.dirty,
}));

vi.mock('../../sync/syncSettings', () => ({
  getSyncSettings: () => ({ enabled: true, intervalMin: 5 }),
  subscribeSyncSettings: () => () => {},
}));

vi.mock('../../sync/syncJournal', async () => {
  const actual = await vi.importActual<typeof import('../../sync/syncJournal')>('../../sync/syncJournal');
  return {
    ...actual,
    listJournal: mocks.listJournal,
    appendJournal: mocks.appendJournal,
  };
});

vi.mock('../../utils/tripStaging', () => ({
  STAGE_EVENT: mocks.stageEvent,
}));

import { useSyncQueuePage } from './useSyncQueuePage';

const syncBase: SyncState = {
  syncing: false,
  pending: 0,
  lastRunAt: null,
  lastSent: 0,
  lastFailed: 0,
  lastDropped: 0,
  lastOutcome: null,
  stuckCount: 0,
  authWaiting: 0,
  currentItemId: null,
  runTotal: 0,
  runDone: 0,
  nextRunAt: null,
};

const queueItem = (over: Partial<SyncQueueItem> = {}): SyncQueueItem => ({
  id: 'q1',
  entityType: 'product',
  entityId: 'p1',
  action: 'update',
  payload: { name: 'Гречка' },
  timestamp: T0 * 1000,
  retries: 0,
  deviceId: 'device-1',
  updatedAt: T0,
  ...over,
});

const journalRow = (over: Partial<SyncJournalRow> = {}): SyncJournalRow => ({
  id: 'j1',
  at: T0,
  entityType: 'product',
  entityId: 'p1',
  outcome: 'sent',
  ...over,
});

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

async function renderPage() {
  const view = renderHook(() => useSyncQueuePage(), { wrapper });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.online = true;
  mocks.items = [];
  mocks.journal = [];
  mocks.dirty = [];
  Object.assign(mocks.sync, syncBase);
  mocks.getAll.mockImplementation(async () => mocks.items);
  mocks.listJournal.mockImplementation(async () => mocks.journal);
  mocks.appendJournal.mockResolvedValue(null);
  mocks.remove.mockResolvedValue(undefined);
  mocks.clearQuarantine.mockResolvedValue(undefined);
  mocks.refreshPending.mockResolvedValue(0);
  mocks.forceSync.mockResolvedValue({ sent: 1, failed: 0, total: 1, skipped: false, dropped: 0, reason: 'succeeded' });
  mocks.confirm.mockResolvedValue(true);
  mocks.rollbackQueuedEdit.mockResolvedValue({ rolledBack: false });
});

describe('useSyncQueuePage · состояния hero', () => {
  it('empty: пустая очередь', async () => {
    const { result } = await renderPage();
    expect(result.current.hero.state).toBe('empty');
    expect(result.current.groups.stuck).toHaveLength(0);
    expect(result.current.groups.pending).toHaveLength(0);
  });

  it('pendingOnly: есть только ожидающие', async () => {
    mocks.items = [queueItem()];
    const { result } = await renderPage();
    expect(result.current.hero.state).toBe('pendingOnly');
  });

  it('stuck: карантин без ожидающих', async () => {
    mocks.items = [queueItem({ stuckAt: T0, lastHttpStatus: HTTP_UNPROCESSABLE })];
    const { result } = await renderPage();
    expect(result.current.hero.state).toBe('stuck');
    expect(result.current.groups.stuck).toHaveLength(1);
  });

  it('default: карантин и ожидающие вместе', async () => {
    mocks.items = [
      queueItem({ id: 'stuck', stuckAt: T0 }),
      queueItem({ id: 'pending' }),
    ];
    const { result } = await renderPage();
    expect(result.current.hero.state).toBe('default');
  });

  it('auth: элементы ждут входа', async () => {
    mocks.items = [queueItem({ needsAuth: true })];
    mocks.sync.authWaiting = 1;
    const { result } = await renderPage();
    expect(result.current.hero.state).toBe('auth');
  });

  it('offline: сети нет, hero офлайн', async () => {
    mocks.online = false;
    const { result } = await renderPage();
    expect(result.current.hero.state).toBe('offline');
  });

  it('syncing: идёт прогон, hero показывает прогресс', async () => {
    mocks.sync.syncing = true;
    mocks.sync.runDone = 2;
    mocks.sync.runTotal = 5;
    const { result } = await renderPage();
    expect(result.current.hero.state).toBe('syncing');
    expect(result.current.hero.sub).toBe('Отправлено 2 из 5.');
  });
});

describe('useSyncQueuePage · журнал и текущая строка', () => {
  it('читает реальный журнал, а не sessionStorage, и держит лимит владельца', async () => {
    mocks.journal = [journalRow({ id: 'new', outcome: 'merged', detail: 'слито' }), journalRow({ id: 'old' })];
    const { result } = await renderPage();
    expect(result.current.journal.map((e) => e.id)).toEqual(['new', 'old']);
    expect(result.current.journal[0].out).toBe('merged');
    expect(mocks.listJournal).toHaveBeenCalled();
  });

  it('обновляет журнал по событию syncJournal', async () => {
    const { result } = await renderPage();
    expect(result.current.journal).toHaveLength(0);
    mocks.journal = [journalRow({ id: 'live' })];
    act(() => { window.dispatchEvent(new Event(JOURNAL_EVENT)); });
    await waitFor(() => expect(result.current.journal.map((e) => e.id)).toEqual(['live']));
  });

  it('текущий элемент: живая строка и авто-раскрытие', async () => {
    mocks.items = [queueItem({ id: 'current' })];
    mocks.sync.currentItemId = 'current';
    const { result } = await renderPage();
    expect(result.current.groups.pending[0].current).toBe(true);
    await waitFor(() => expect(result.current.expanded.has('current')).toBe(true));
  });

  it('пустой журнал остаётся пустым массивом', async () => {
    const { result } = await renderPage();
    expect(result.current.journal).toEqual([]);
  });
});

describe('useSyncQueuePage · загрузка и ошибки', () => {
  it('ошибка чтения очереди видна и повтор загружает данные', async () => {
    mocks.getAll.mockRejectedValueOnce(new Error('IndexedDB закрыт'));
    const { result } = await renderPage();
    expect(result.current.error).toBeTruthy();
    expect(result.current.loading).toBe(false);

    mocks.items = [queueItem()];
    await act(async () => { await result.current.reloadPage(); });
    expect(result.current.error).toBeNull();
    expect(result.current.groups.pending).toHaveLength(1);
  });

  it('загрузка: пока очередь читается, loading=true', async () => {
    let resolveQueue: (value: SyncQueueItem[]) => void = () => {};
    mocks.getAll.mockImplementationOnce(() => new Promise((resolve) => { resolveQueue = resolve; }));
    const { result } = renderHook(() => useSyncQueuePage(), { wrapper });
    expect(result.current.loading).toBe(true);
    await act(async () => { resolveQueue([]); });
    await waitFor(() => expect(result.current.loading).toBe(false));
  });
});

describe('useSyncQueuePage · действия', () => {
  it('retry снимает карантин и запускает синхронизацию', async () => {
    mocks.items = [queueItem({ stuckAt: T0 })];
    const { result } = await renderPage();
    const row = result.current.groups.stuck[0];
    await act(async () => { await result.current.retryRow(row); });
    expect(mocks.clearQuarantine).toHaveBeenCalledWith(row.id);
    expect(mocks.forceSync).toHaveBeenCalledTimes(1);
  });

  it('remove подтверждает, откатывает и пишет снятие в реальный журнал', async () => {
    mocks.items = [queueItem({ stuckAt: T0, entityType: 'meal', entityId: 't1/m1' })];
    mocks.rollbackQueuedEdit.mockResolvedValue({ rolledBack: true });
    const { result } = await renderPage();
    const row = result.current.groups.stuck[0];
    await act(async () => { await result.current.removeRow(row); });
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Снять правку?',
      confirmLabel: 'Снять',
      cancelLabel: 'Оставить',
      tone: 'danger',
    }));
    expect(mocks.rollbackQueuedEdit).toHaveBeenCalled();
    expect(mocks.appendJournal).toHaveBeenCalledWith('dropped', expect.objectContaining({
      entityType: 'meal',
      entityId: 't1/m1',
      detail: expect.stringContaining('Снято вручную'),
    }));
  });

  it('remove при отказе пользователя ничего не делает', async () => {
    mocks.items = [queueItem({ stuckAt: T0 })];
    mocks.confirm.mockResolvedValue(false);
    const { result } = await renderPage();
    await act(async () => { await result.current.removeRow(result.current.groups.stuck[0]); });
    expect(mocks.rollbackQueuedEdit).not.toHaveBeenCalled();
    expect(mocks.appendJournal).not.toHaveBeenCalled();
  });
});
