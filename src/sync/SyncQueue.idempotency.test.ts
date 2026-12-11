import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../db/indexedDb';

import { SyncQueue } from './SyncQueue';

/**
 * k704: ключ идемпотентности живёт вместе с элементом очереди и не меняется при
 * повторах отправки. k1717: повторная постановка ТОГО ЖЕ ключа обновляет элемент
 * (второго не появляется), а для update/delete выдаётся новый ключ — тело могло
 * измениться, старый кэш ответа переиспользовать нельзя.
 */
describe('SyncQueue k704/k1717 — idempotency-key', () => {
  let queue: SyncQueue;

  beforeEach(async () => {
    await db.syncQueue.clear();
    queue = new SyncQueue();
  });

  it('ключ выдаётся и не меняется при повторе', async () => {
    await queue.enqueue({ entityType: 'meal', entityId: 't1/d1', action: 'create', payload: { recipeId: 'r1' } });
    const [item] = await queue.getAll();
    const key = item.idempotencyKey;
    expect(key).toBeTruthy();

    await queue.incrementRetry(item.id, 'Сеть недоступна');

    const [after] = await queue.getAll();
    expect(after.idempotencyKey).toBe(key);
    expect(after.lastError).toBe('Сеть недоступна');
    expect(after.retries).toBe(1);
  });

  it('повтор update по тому же ключу: один элемент, новый ключ идемпотентности', async () => {
    await queue.enqueue({ entityType: 'shopping', entityId: 't1/x', action: 'update', payload: { items: [] } });
    const [first] = await queue.getAll();

    await queue.enqueue({ entityType: 'shopping', entityId: 't1/x', action: 'update', payload: { items: [] } });

    const all = await queue.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(first.id);
    expect(all[0].idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it('повтор создания сохраняет ключ: это та же операция создания, а не новая', async () => {
    const input = {
      entityType: 'meal' as const,
      entityId: 't1/d1',
      action: 'create' as const,
      payload: { recipeId: 'r1' },
    };
    await queue.enqueue(input);
    const [first] = await queue.getAll();

    await queue.enqueue(input);

    const [after] = await queue.getAll();
    expect(after.id).toBe(first.id);
    expect(after.idempotencyKey).toBe(first.idempotencyKey);
  });
});
