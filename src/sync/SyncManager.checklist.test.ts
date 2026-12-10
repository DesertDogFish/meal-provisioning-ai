import 'fake-indexeddb/auto';
/**
 * Реплей «взято» через автосолв (`offline-replay-impl`, шаг 4б).
 *
 * Проверяем поведение, а не тайминг: паузы между попытками подменены нулями.
 * Сценарии повторяют приёмку карточки: конфликт версии лечится перечитыванием,
 * 404 снимает правку, три неудачи оставляют элемент и базу, двойной прогон не
 * удваивает PUT, журнал объясняет решение словами.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

/** Паузы между попытками в тестах не нужны: проверяем поведение, а не тайминг. */
vi.mock('./replayBackoff', () => ({
  REPLAY_ATTEMPTS: 3,
  REPLAY_BACKOFF_MS: [0, 0, 0],
  sleep: async () => {},
}));

import { api } from '../api/client';
import { db } from '../db/indexedDb';
import { forgetChecklistCache, seedChecklistCache } from '../repositories/ChecklistStore';

import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';
import { checklistScope, getBase, rememberBase } from './syncBase';
import { listJournal } from './syncJournal';

const TRIP = 't1';
const scope = () => checklistScope(TRIP);

function httpError(status: number, detail = 'error') {
  return Object.assign(new Error(detail), { status, detail });
}

const serverItem = (ingredientId: string, neededStamp: number) => ({ ingredientId, neededStamp });

async function enqueueBought(): Promise<void> {
  await syncQueue.enqueue({
    entityType: 'checklist',
    entityId: TRIP,
    action: 'update',
    payload: { items: [] },
  });
}

describe('SyncManager — реплей «взято» через автосолв (шаг 4б)', () => {
  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.syncBase.clear();
    await db.syncJournal.clear();
    forgetChecklistCache(TRIP);
    seedChecklistCache(TRIP, new Set());
    vi.clearAllMocks();
    net.online = true;
  });

  it('(б) 412 → перечитывает и повторяет: 2 PUT, второй успешен, база удалена', async () => {
    await rememberBase(scope(), ['a@1']);
    seedChecklistCache(TRIP, new Set(['a@1', 'c@3']));
    await enqueueBought();
    vi.mocked(api.get).mockResolvedValue([serverItem('a', 1)] as never);
    vi.mocked(api.put)
      .mockRejectedValueOnce(httpError(412, 'VERSION_CONFLICT'))
      .mockResolvedValue([] as never);

    const result = await new SyncManager().forceSync();

    expect(result.sent).toBe(1);
    expect(api.put).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledTimes(2); // перечитали перед повтором
    expect(await getBase(scope())).toBeNull();
    expect(await syncQueue.getAll()).toHaveLength(0);
  });

  it('(в) сервер удалил поход (GET 404) → dropped, элемент снят, база очищена', async () => {
    await rememberBase(scope(), ['a@1']);
    seedChecklistCache(TRIP, new Set(['a@1']));
    await enqueueBought();
    vi.mocked(api.get).mockRejectedValue(httpError(404, 'not found'));

    const result = await new SyncManager().forceSync();

    expect(result.sent).toBe(0);
    expect(result.dropped).toBe(1);
    expect(await syncQueue.getAll()).toHaveLength(0);
    expect(api.put).not.toHaveBeenCalled();
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('dropped');
    expect(entry.detail).toContain('удалён на сервере');
    expect(await getBase(scope())).toBeNull();
  });

  it('(г) 3 неудачи → stuck: элемент остаётся с причиной, база на месте', async () => {
    await rememberBase(scope(), ['a@1']);
    seedChecklistCache(TRIP, new Set(['a@1']));
    await enqueueBought();
    vi.mocked(api.get).mockResolvedValue([serverItem('a', 1)] as never);
    vi.mocked(api.put).mockRejectedValue(httpError(409, 'CONCURRENT_MODIFICATION'));

    const result = await new SyncManager().forceSync();

    expect(result.sent).toBe(0);
    expect(api.put).toHaveBeenCalledTimes(3);
    const left = await syncQueue.getAll();
    expect(left).toHaveLength(1);
    expect(left[0].lastError).toContain('меняются');
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('stuck');
    expect(entry.detail).toContain('исчерпаны');
    // база сохранена: следующая попытка должна сливаться от неё же
    expect(await getBase(scope())).not.toBeNull();
  });

  it('(д) двойной реплей не удваивает PUT', async () => {
    await rememberBase(scope(), ['a@1']);
    seedChecklistCache(TRIP, new Set(['a@1']));
    await enqueueBought();
    vi.mocked(api.get).mockResolvedValue([serverItem('a', 1)] as never);
    vi.mocked(api.put).mockResolvedValue([] as never);

    const manager = new SyncManager();
    await manager.forceSync();
    await manager.forceSync();

    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('(ж) merged в журнале с деталями: моё — 1, с сервера — 1, удалено мной — 1', async () => {
    await rememberBase(scope(), ['a@1', 'b@2']);
    seedChecklistCache(TRIP, new Set(['a@1', 'c@3']));
    await enqueueBought();
    vi.mocked(api.get).mockResolvedValue([serverItem('a', 1), serverItem('b', 2)] as never);
    vi.mocked(api.put).mockResolvedValue([] as never);

    await new SyncManager().forceSync();

    const body = vi.mocked(api.put).mock.calls[0][1] as {
      items: Array<{ ingredientId: string; neededStamp: number }>;
    };
    expect(body.items).toEqual([
      { ingredientId: 'a', neededStamp: 1 },
      { ingredientId: 'c', neededStamp: 3 },
    ]);
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('merged');
    expect(entry.detail).toContain('моё — 1');
    expect(entry.detail).toContain('с сервера — 1');
    expect(entry.detail).toContain('удалено мной — 1');
  });

  it('чужая добавленная отметка не откатывается, моя сохранена', async () => {
    // база: a, b. Я офлайн: снял a, добавил c. Сервер: b снял, d добавил.
    await rememberBase(scope(), ['a@1', 'b@2']);
    seedChecklistCache(TRIP, new Set(['b@2', 'c@3']));
    await enqueueBought();
    vi.mocked(api.get).mockResolvedValue([serverItem('d', 4)] as never);
    vi.mocked(api.put).mockResolvedValue([] as never);

    await new SyncManager().forceSync();

    const body = vi.mocked(api.put).mock.calls[0][1] as {
      items: Array<{ ingredientId: string; neededStamp: number }>;
    };
    const ids = body.items.map((it) => it.ingredientId).sort();
    expect(ids).toEqual(['c', 'd']); // a и b удалены мной/сервером, d чужое живое
  });
});
