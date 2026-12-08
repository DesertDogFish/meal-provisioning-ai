/// <reference types="vitest/globals" />
/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory fake queue rows */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rows: any[] = [];
vi.mock('../db/indexedDb', () => ({
  db: { syncQueue: {
    add: async (r: any) => { rows.push(r); },
    get: async (id: string) => rows.find(r => r.id === id),
    update: async (id: string, patch: any) => { const r = rows.find(x => x.id === id); if (r) Object.assign(r, patch); },
  } },
}));

import { SyncQueue } from './SyncQueue';

beforeEach(() => { rows.length = 0; });

describe('SyncQueue k704 — idempotency-key', () => {
  it('ключ выдаётся и не меняется при повторе', async () => {
    const q = new SyncQueue();
    await q.enqueue({ entityType: 'meal', entityId: 't1/d1', action: 'create', payload: { recipeId: 'r1' } });
    const item = rows[0];
    const key = item.idempotencyKey;
    expect(key).toBeTruthy();
    await q.incrementRetry(item.id, 'Сеть недоступна');
    expect(rows[0].idempotencyKey).toBe(key);
    expect(rows[0].lastError).toBe('Сеть недоступна');
    expect(rows[0].retries).toBe(1);
  });
  it('две операции — разные ключи', async () => {
    const q = new SyncQueue();
    await q.enqueue({ entityType: 'shopping', entityId: 't1/x', action: 'update', payload: {} });
    await q.enqueue({ entityType: 'shopping', entityId: 't1/x', action: 'update', payload: {} });
    expect(rows[0].idempotencyKey).not.toBe(rows[1].idempotencyKey);
  });
});
