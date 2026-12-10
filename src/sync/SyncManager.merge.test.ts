import 'fake-indexeddb/auto';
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
import type { CompositionItem, CompositionResponse } from '../api/client';

import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';
import { compositionScope, getBase, rememberBase } from './syncBase';
import { listJournal } from './syncJournal';

function httpError(status: number, detail = 'error') {
  return Object.assign(new Error(detail), { status, detail });
}

const item = (
  ingredientId: string,
  amount: number,
  state: CompositionItem['state'] = 'EXTRA',
): CompositionItem => ({
  ingredientId,
  name: `n-${ingredientId}`,
  unit: 'KG',
  effectiveAmount: amount,
  state,
  ratio: state === 'SCALED' ? amount : null,
  kcalTotal: 0,
});

const serverOf = (items: CompositionItem[]): CompositionResponse => ({
  mealId: '42',
  dayDate: '2026-12-11',
  mealType: 'BREAKFAST',
  people: 2,
  baseServings: 2,
  recipeId: 'r1',
  recipeName: 'Каша',
  items,
  substitutions: [],
  totals: { kcal: 0, weightGrams: 0, plannedCost: 0 },
} as unknown as CompositionResponse);

const putItem = (ingredientId: string, amount: number) => ({ ingredientId, state: 'EXTRA' as const, amount });

async function enqueueComposition(mealId = '42', body?: Record<string, unknown>) {
  await syncQueue.enqueue({
    entityType: 'composition',
    entityId: `t1/${mealId}`,
    action: 'update',
    payload: body ?? { items: [putItem('oil', 80)], substitutions: [] },
  });
}

describe('SyncManager — реплей состава через автосолв (шаг 4)', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.syncBase.clear();
    await db.syncJournal.clear();
    vi.clearAllMocks();
    net.online = true;
    vi.mocked(api.put).mockResolvedValue(serverOf([]) as never);
    manager = new SyncManager();
  });

  it('(а) 409 CONCURRENT_MODIFICATION → перечитывает, второй PUT успешен, ровно 2 PUT', async () => {
    await rememberBase(compositionScope('t1', '42'), serverOf([item('oil', 100), item('salt', 10)]));
    // тело PUT — полный набор приёма: соль не трогали, значит она в теле как есть
    await enqueueComposition('42', { items: [putItem('oil', 80), putItem('salt', 10)], substitutions: [] });
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 100), item('salt', 10)]) as never);
    vi.mocked(api.put)
      .mockRejectedValueOnce(httpError(409, 'CONCURRENT_MODIFICATION'))
      .mockResolvedValueOnce(serverOf([item('oil', 80), item('salt', 10)]) as never);

    const result = await manager.forceSync();

    expect(result.sent).toBe(1);
    expect(api.put).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledTimes(2); // перечитали перед повтором
    const secondBody = vi.mocked(api.put).mock.calls[1][1] as { items: unknown[] };
    expect(secondBody.items).toEqual([putItem('oil', 80), putItem('salt', 10)]);
    // база после успеха не переживает синк
    expect(await getBase(compositionScope('t1', '42'))).toBeNull();
    expect((await listJournal())[0].outcome).toBe('merged');
  });

  it('(б) сервер удалил приём (GET 404) → dropped, элемент снят, журнал объясняет', async () => {
    await rememberBase(compositionScope('t1', '42'), serverOf([item('oil', 100)]));
    await enqueueComposition();
    vi.mocked(api.get).mockRejectedValue(httpError(404, 'not found'));

    const result = await manager.forceSync();

    expect(result.sent).toBe(0);
    expect(result.dropped).toBe(1);
    expect(await syncQueue.getAll()).toHaveLength(0);
    expect(api.put).not.toHaveBeenCalled();
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('dropped');
    expect(entry.detail).toContain('удалён на сервере');
    expect(await getBase(compositionScope('t1', '42'))).toBeNull();
  });

  it('(в) чужие изменения в ДРУГИХ ключах живы после слияния', async () => {
    // база: масло 100, соль 10. Я офлайн поменял масло на 80.
    await rememberBase(compositionScope('t1', '42'), serverOf([item('oil', 100), item('salt', 10)]));
    await enqueueComposition('42', { items: [putItem('oil', 80), putItem('salt', 10)], substitutions: [] });
    vi.mocked(api.get).mockResolvedValue(
      // другое устройство тем временем убрало соль и добавило перец
      serverOf([item('oil', 100), item('pepper', 5)]) as never,
    );

    await manager.forceSync();

    const body = vi.mocked(api.put).mock.calls[0][1] as {
      items: Array<{ ingredientId: string; amount?: number; state: string }>;
    };
    const byId = new Map(body.items.map((it) => [String(it.ingredientId), it]));
    expect(byId.get('oil')?.amount).toBe(80); // моя правка жива
    expect(byId.get('pepper')?.amount).toBe(5); // чужая правка жива
    expect(byId.has('salt')).toBe(false); // чужое удаление не воскресло
  });

  it('(г) 3 попытки исчерпаны → stuck, элемент остаётся с причиной', async () => {
    await rememberBase(compositionScope('t1', '42'), serverOf([item('oil', 100)]));
    await enqueueComposition();
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 100)]) as never);
    vi.mocked(api.put).mockRejectedValue(httpError(409, 'VERSION_CONFLICT'));

    const result = await manager.forceSync();

    expect(result.sent).toBe(0);
    expect(api.put).toHaveBeenCalledTimes(3);
    const left = await syncQueue.getAll();
    expect(left).toHaveLength(1);
    expect(left[0].lastError).toContain('Данные на сервере меняются');
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('stuck');
    expect(entry.detail).toContain('исчерпаны');
    // база сохранена: следующая попытка должна сливаться от неё же
    expect(await getBase(compositionScope('t1', '42'))).not.toBeNull();
  });

  it('(д) двойной реплей не удваивает PUT', async () => {
    await rememberBase(compositionScope('t1', '42'), serverOf([item('oil', 100)]));
    await enqueueComposition();
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 100)]) as never);
    vi.mocked(api.put).mockResolvedValue(serverOf([item('oil', 80)]) as never);

    await manager.forceSync();
    await manager.forceSync();

    expect(api.put).toHaveBeenCalledTimes(1); // второй прогон: очередь пуста
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('(е) merged пишется в журнал с деталями: какие ключи взяли свои', async () => {
    await rememberBase(compositionScope('t1', '42'), serverOf([item('oil', 100), item('salt', 10)]));
    await enqueueComposition('42', { items: [putItem('oil', 80), putItem('salt', 10)], substitutions: [] });
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 100), item('salt', 10)]) as never);

    await manager.forceSync();

    const [entry] = await listJournal();
    expect(entry.outcome).toBe('merged');
    expect(entry.detail).toContain('слито');
    expect(entry.detail).toContain('моё — 1');
    expect(entry.detail).toContain('с сервера — 1');
  });

  it('без базы: отправляет тело как есть и честно пишет это в журнал', async () => {
    await enqueueComposition();
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 100)]) as never);

    await manager.forceSync();

    const body = vi.mocked(api.put).mock.calls[0][1] as { items: unknown[] };
    expect(body.items).toEqual([putItem('oil', 80)]);
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('sent');
    expect(entry.detail).toContain('базы слияния нет');
  });

  it('порядок очереди сохраняется: правки уходят в порядке создания', async () => {
    await rememberBase(compositionScope('t1', '1'), serverOf([item('oil', 100)]));
    await rememberBase(compositionScope('t1', '2'), serverOf([item('oil', 100)]));
    vi.mocked(api.get).mockResolvedValue(serverOf([item('oil', 100)]) as never);
    await enqueueComposition('1');
    await enqueueComposition('2');

    await manager.forceSync();

    const paths = vi.mocked(api.put).mock.calls.map((call) => call[0]);
    expect(paths).toEqual([
      '/trips/t1/meals/1/composition',
      '/trips/t1/meals/2/composition',
    ]);
  });
});
