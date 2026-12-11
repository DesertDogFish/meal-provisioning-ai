import 'fake-indexeddb/auto';
/**
 * Таблица состояний политики ретраев (`offline-replay-impl`, шаг 9).
 *
 * Приёмка карточки: для КАЖДОГО класса ошибки записано ожидаемое состояние
 * (`stuckAt` / `needsAuth` / обычный повтор) и число попыток. Отдельно
 * проверяется главное различие: «застряло» (400) больше не отправляется само,
 * а «сеть моргнула» отправляется снова.
 *
 * Паузы между попытками подменены нулями: проверяем поведение, а не тайминг.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

vi.mock('./replayBackoff', () => ({
  REPLAY_ATTEMPTS: 3,
  REPLAY_BACKOFF_MS: [0, 0, 0],
  sleep: async () => {},
}));

import { api } from '../api/client';
import { db } from '../db/indexedDb';

import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';
import { listJournal } from './syncJournal';

const PRODUCT_A = 'a';
const PRODUCT_B = 'b';
const COMPOSITION = 't1/42';

const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const UNPROCESSABLE = 422;
const CONFLICT = 409;
const SERVER_ERROR = 500;

const ATTEMPTS_PER_RUN = 3;
const CONCURRENT = 'CONCURRENT_MODIFICATION';
const PLAIN_DENIED = 'Access Denied';
const EXPIRED_TOKEN = 'JWT expired';

function httpError(status: number, detail = 'error') {
  return Object.assign(new Error(detail), { status, detail });
}

async function enqueueProduct(id: string): Promise<void> {
  await syncQueue.enqueue({ entityType: 'product', entityId: id, action: 'update', payload: { name: id } });
}

async function enqueueComposition(): Promise<void> {
  await syncQueue.enqueue({
    entityType: 'composition',
    entityId: COMPOSITION,
    action: 'update',
    payload: { items: [], substitutions: [] },
  });
}

async function itemOf(entityId: string) {
  const item = (await syncQueue.getAll()).find((i) => i.entityId === entityId);
  if (!item) throw new Error(`элемента ${entityId} нет в очереди`);
  return item;
}

describe('SyncManager — таблица состояний политики ретраев (шаг 9)', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.syncJournal.clear();
    await db.syncBase.clear();
    vi.clearAllMocks();
    net.online = true;
    vi.mocked(api.get).mockResolvedValue({ items: [], substitutions: [] } as never);
    vi.mocked(api.post).mockResolvedValue({} as never);
    vi.mocked(api.put).mockResolvedValue({} as never);
    vi.mocked(api.del).mockResolvedValue({} as never);
    manager = new SyncManager();
  });

  it.each([
    [BAD_REQUEST, 'invalid body'],
    [FORBIDDEN, PLAIN_DENIED],
    [UNPROCESSABLE, 'unprocessable entity'],
  ])('%i → карантин: stuckAt + lastHttpStatus, ровно 1 попытка', async (status, detail) => {
    vi.mocked(api.put).mockRejectedValue(httpError(status, detail));
    await enqueueProduct(PRODUCT_A);

    await manager.forceSync();

    const item = await itemOf(PRODUCT_A);
    expect(item.stuckAt).toBeTypeOf('number');
    expect(item.lastHttpStatus).toBe(status);
    expect(item.retries).toBe(1);
    expect(item.needsAuth).toBeFalsy();
    expect(api.put).toHaveBeenCalledTimes(1);

    // Карантин не отправляется сам: следующий прогон не делает ни одного вызова.
    await manager.forceSync();
    expect(api.put).toHaveBeenCalledTimes(1);
    expect((await itemOf(PRODUCT_A)).retries).toBe(1);
  });

  it('401 → needsAuth без карантина; после успеха элемент уходит', async () => {
    vi.mocked(api.put)
      .mockRejectedValueOnce(httpError(UNAUTHORIZED, 'expired'))
      .mockResolvedValue({} as never);
    await enqueueProduct(PRODUCT_A);

    await manager.forceSync();
    const waiting = await itemOf(PRODUCT_A);
    expect(waiting.needsAuth).toBe(true);
    expect(waiting.stuckAt).toBeUndefined();
    expect(manager.getState().authWaiting).toBe(1);

    await manager.forceSync();
    expect(await syncQueue.getAll()).toHaveLength(0);
    expect(manager.getState().authWaiting).toBe(0);
  });

  it('403 про истёкшую сессию → needsAuth, а не карантин', async () => {
    vi.mocked(api.put).mockRejectedValue(httpError(FORBIDDEN, EXPIRED_TOKEN));
    await enqueueProduct(PRODUCT_A);

    await manager.forceSync();

    const item = await itemOf(PRODUCT_A);
    expect(item.needsAuth).toBe(true);
    expect(item.stuckAt).toBeUndefined();
  });

  it('500 → обычный повтор: карантина нет, 3 попытки за прогон, следующий прогон снова', async () => {
    vi.mocked(api.put).mockRejectedValue(httpError(SERVER_ERROR, 'boom'));
    await enqueueProduct(PRODUCT_A);

    await manager.forceSync();
    const afterFirst = await itemOf(PRODUCT_A);
    expect(afterFirst.stuckAt).toBeUndefined();
    expect(afterFirst.lastHttpStatus).toBe(SERVER_ERROR);
    expect(api.put).toHaveBeenCalledTimes(ATTEMPTS_PER_RUN);

    await manager.forceSync();
    expect(api.put).toHaveBeenCalledTimes(ATTEMPTS_PER_RUN * 2);
  });

  it('сеть → обычный повтор, а не карантин', async () => {
    vi.mocked(api.put).mockRejectedValue(new Error('Failed to fetch'));
    await enqueueProduct(PRODUCT_A);

    await manager.forceSync();
    const item = await itemOf(PRODUCT_A);
    expect(item.stuckAt).toBeUndefined();
    expect(item.lastHttpStatus).toBeUndefined();
    expect(api.put).toHaveBeenCalledTimes(ATTEMPTS_PER_RUN);

    await manager.forceSync();
    expect(api.put).toHaveBeenCalledTimes(ATTEMPTS_PER_RUN * 2);
  });

  it('«застряло» ≠ «сеть моргнула»: 400 запирает, сеть повторяется', async () => {
    vi.mocked(api.put).mockImplementation((async (path: string) => {
      if (path.endsWith(`/${PRODUCT_A}`)) throw httpError(BAD_REQUEST, 'invalid body');
      throw new Error('Failed to fetch');
    }) as never);
    await enqueueProduct(PRODUCT_A);
    await enqueueProduct(PRODUCT_B);

    await manager.forceSync();

    expect((await itemOf(PRODUCT_A)).stuckAt).toBeTypeOf('number');
    expect((await itemOf(PRODUCT_B)).stuckAt).toBeUndefined();
    // 400 — одна попытка; сеть — три попытки за прогон.
    expect(api.put).toHaveBeenCalledTimes(1 + ATTEMPTS_PER_RUN);

    await manager.forceSync();
    // 400 больше не пробуется, сеть пробуется снова.
    expect(api.put).toHaveBeenCalledTimes(1 + ATTEMPTS_PER_RUN * 2);
  });

  it('409 CONCURRENT_MODIFICATION вне реплея: 3 прогона, затем карантин', async () => {
    vi.mocked(api.put).mockRejectedValue(httpError(CONFLICT, CONCURRENT));
    await enqueueProduct(PRODUCT_A);

    await manager.forceSync();
    expect((await itemOf(PRODUCT_A)).stuckAt).toBeUndefined();
    await manager.forceSync();
    expect((await itemOf(PRODUCT_A)).stuckAt).toBeUndefined();

    await manager.forceSync();
    const item = await itemOf(PRODUCT_A);
    expect(item.stuckAt).toBeTypeOf('number');
    expect(item.lastHttpStatus).toBe(CONFLICT);

    // Четвёртый прогон в карантин не стучится.
    const calls = vi.mocked(api.put).mock.calls.length;
    await manager.forceSync();
    expect(vi.mocked(api.put).mock.calls.length).toBe(calls);
  });

  it('409 в реплее состава: 3 слияния за прогон, затем карантин', async () => {
    vi.mocked(api.put).mockRejectedValue(httpError(CONFLICT, CONCURRENT));
    await enqueueComposition();

    await manager.forceSync();

    expect(api.put).toHaveBeenCalledTimes(ATTEMPTS_PER_RUN);
    const item = await itemOf(COMPOSITION);
    expect(item.stuckAt).toBeTypeOf('number');
    expect(item.lastHttpStatus).toBe(CONFLICT);
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('stuck');
    expect(entry.detail).toContain('исчерпаны');

    // Карантин заперт: повтор только по кнопке.
    await manager.forceSync();
    expect(api.put).toHaveBeenCalledTimes(ATTEMPTS_PER_RUN);
  });

  it('«Повторить» снимает карантин: элемент снова отправляется', async () => {
    vi.mocked(api.put).mockRejectedValueOnce(httpError(BAD_REQUEST, 'invalid body'));
    await enqueueProduct(PRODUCT_A);
    await manager.forceSync();
    const stuck = await itemOf(PRODUCT_A);
    expect(stuck.stuckAt).toBeTypeOf('number');

    // Кнопка «Повторить» делает ровно это, а затем запускает синк.
    await syncQueue.clearQuarantine(stuck.id);
    vi.mocked(api.put).mockResolvedValue({} as never);
    const result = await manager.forceSync();

    expect(result.sent).toBe(1);
    expect(await syncQueue.getAll()).toHaveLength(0);
  });
});
