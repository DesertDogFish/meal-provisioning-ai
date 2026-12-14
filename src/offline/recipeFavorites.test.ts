/// <reference types="vitest/globals" />
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** In-memory очередь: тест проверяет, ЧТО и сколько раз поставлено в синк. */
const queue: Array<{ id: string; entityType: string; entityId: string; action: string; payload: Record<string, unknown> }> = [];

vi.mock('../sync/SyncQueue', () => ({
  syncQueue: {
    enqueue: vi.fn(async (item: { entityType: string; entityId: string; action: string; payload: Record<string, unknown> }) => {
      queue.push({ ...item, id: `q${queue.length + 1}` });
    }),
    getAll: vi.fn(async () => queue.map((item) => ({ ...item }))),
    remove: vi.fn(async (id: string) => {
      const index = queue.findIndex((item) => item.id === id);
      if (index >= 0) queue.splice(index, 1);
    }),
  },
}));

import { db } from '../db/indexedDb';

import { readFavoriteIds, reconcileFavorites, toggleLocalFavorite } from './recipeFavorites';

const RECIPE_ID = 'r1';

beforeEach(async () => {
  queue.length = 0;
  await db.recipeFavorites.clear();
  await db.table('auth').clear();
});

describe('recipeFavorites (k2926)', () => {
  it('отметка сразу в кэше и в очереди синка (PUT favorite)', async () => {
    await toggleLocalFavorite(RECIPE_ID, true);

    expect(await readFavoriteIds()).toEqual(new Set([RECIPE_ID]));
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ entityType: 'recipe', entityId: RECIPE_ID, action: 'favorite' });
  });

  it('двойной клик схлопывается в одну операцию, а не две', async () => {
    await toggleLocalFavorite(RECIPE_ID, true);
    await toggleLocalFavorite(RECIPE_ID, false);

    expect(queue).toHaveLength(1);
    expect(queue[0].action).toBe('unfavorite');
    expect(await readFavoriteIds()).toEqual(new Set());
  });

  it('сверка с сервером пишет true и убирает снятые отметки', async () => {
    await reconcileFavorites([
      { id: 'r1', favorite: true },
      { id: 'r2', favorite: false },
    ]);

    expect(await readFavoriteIds()).toEqual(new Set(['r1']));
  });

  it('сверка не перетирает недосланную правку', async () => {
    await toggleLocalFavorite('r2', true); // лежит в очереди

    await reconcileFavorites([{ id: 'r2', favorite: false }]);

    expect(await readFavoriteIds()).toEqual(new Set(['r2']));
  });
});
