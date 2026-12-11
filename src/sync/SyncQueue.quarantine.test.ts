import 'fake-indexeddb/auto';
/**
 * Карантин в очереди (`offline-replay-impl`, шаг 9).
 *
 * «Застряло» и «сеть моргнула» различаются ОДНИМ полем: `stuckAt`. Обычная
 * неудача (сеть/5xx/401) инкрементирует попытки и не запирает элемент; карантин
 * (400/403/422, исчерпанный 409) запирает до кнопки «Повторить».
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../db/indexedDb';

import { SyncQueue } from './SyncQueue';

const SERVER_ERROR = 500;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;

async function seed(q: SyncQueue, entityId = '37'): Promise<string> {
  await q.enqueue({ entityType: 'checksGrand', entityId, action: 'update', payload: { amount: 10 } });
  const item = (await q.getAll()).find((i) => i.entityId === entityId);
  if (!item) throw new Error(`элемент ${entityId} не попал в очередь`);
  return item.id;
}

describe('SyncQueue — карантин и обычный повтор', () => {
  let q: SyncQueue;

  beforeEach(async () => {
    await db.syncQueue.clear();
    q = new SyncQueue();
  });

  it('обычная неудача: попытки и статус растут, карантина нет', async () => {
    const id = await seed(q);

    await q.incrementRetry(id, 'sync: HTTP 500', { status: SERVER_ERROR });

    const [item] = await q.getAll();
    expect(item.retries).toBe(1);
    expect(item.lastHttpStatus).toBe(SERVER_ERROR);
    expect(item.lastError).toContain('500');
    expect(item.lastAttemptAt).toBeTypeOf('number');
    expect(item.stuckAt).toBeUndefined();
    expect(item.needsAuth).toBeFalsy();
  });

  it('401 помечает «ждёт входа», но не запирает элемент', async () => {
    const id = await seed(q);

    await q.incrementRetry(id, 'sync: HTTP 401', { status: UNAUTHORIZED, needsAuth: true });

    const [item] = await q.getAll();
    expect(item.needsAuth).toBe(true);
    expect(item.stuckAt).toBeUndefined();
  });

  it('карантин: stuckAt и статус записаны, элемент остаётся в очереди', async () => {
    const id = await seed(q);

    await q.quarantine(id, 'сервер отклонил запрос', BAD_REQUEST);

    const items = await q.getAll();
    expect(items).toHaveLength(1);
    expect(items[0].stuckAt).toBeTypeOf('number');
    expect(items[0].lastHttpStatus).toBe(BAD_REQUEST);
    expect(items[0].retries).toBe(1);
    expect(items[0].lastError).toContain('отклонил');
  });

  it('«Повторить» снимает карантин: элемент снова свежий', async () => {
    const id = await seed(q);
    await q.quarantine(id, 'сервер отклонил запрос', BAD_REQUEST);

    await q.clearQuarantine(id);

    const [item] = await q.getAll();
    expect(item.stuckAt).toBeUndefined();
    expect(item.lastHttpStatus).toBeUndefined();
    expect(item.lastError).toBeUndefined();
    expect(item.needsAuth).toBeFalsy();
    expect(item.retries).toBe(0);
  });

  it('карантин одного элемента не трогает соседние', async () => {
    const first = await seed(q, '37');
    const second = await seed(q, '38');

    await q.quarantine(first, 'сервер отклонил запрос', BAD_REQUEST);

    const byId = new Map((await q.getAll()).map((i) => [i.id, i]));
    expect(byId.get(first)?.stuckAt).toBeTypeOf('number');
    expect(byId.get(second)?.stuckAt).toBeUndefined();
    expect(byId.get(second)?.retries).toBe(0);
  });
});
