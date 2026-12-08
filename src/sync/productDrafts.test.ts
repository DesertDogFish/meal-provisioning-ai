/// <reference types="vitest/globals" />
/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory fake Dexie rows */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const products: any[] = [];
const recipes: any[] = [];
const composition: any[] = [];
const queue: any[] = [];
const enqueue = vi.fn(async (item: any) => { queue.push({ ...item, id: `q${queue.length + 1}`, attempts: 0 }); });

vi.mock('../db/indexedDb', () => ({
  db: {
    products: {
      put: async (p: any) => { const i = products.findIndex(x => x.id === p.id); if (i >= 0) products[i] = p; else products.push(p); },
      get: async (id: string) => products.find(p => p.id === id),
      delete: async (id: string) => { const i = products.findIndex(p => p.id === id); if (i >= 0) products.splice(i, 1); },
    },
    recipes: {
      toArray: async () => [...recipes],
      put: async (r: any) => { const i = recipes.findIndex(x => x.id === r.id); if (i >= 0) recipes[i] = r; else recipes.push(r); },
    },
    compositionCache: {
      toArray: async () => [...composition],
      put: async (c: any) => { const i = composition.findIndex(x => x.tripId === c.tripId); if (i >= 0) composition[i] = c; else composition.push(c); },
    },
    syncQueue: {
      toArray: async () => queue.map(q => ({ ...q })),
      update: async (id: string, patch: any) => { const q = queue.find(x => x.id === id); if (q) Object.assign(q, patch); },
    },
  },
}));
vi.mock('./SyncQueue', () => ({ syncQueue: { enqueue: (item: any) => enqueue(item) } }));

import { createOfflineProductDraft, remapProductId, isTempProductId } from './productDrafts';

beforeEach(() => {
  products.length = 0; recipes.length = 0; composition.length = 0; queue.length = 0;
  enqueue.mockClear();
});

describe('k684 — офлайн-черновики свободных продуктов', () => {
  it('создаёт черновик с временным id и записью product/create в очереди', async () => {
    const draft = await createOfflineProductDraft({ name: 'Имбирь', unit: 'KG', categoryId: 3 });
    expect(isTempProductId(draft.id)).toBe(true);
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({ id: draft.id, name: 'Имбирь', syncStatus: 'pending' });
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({
      entityType: 'product', entityId: draft.id, action: 'create',
      payload: expect.objectContaining({ name: 'Имбирь', unit: 'KG', categoryId: 3 }),
    }));
  });

  it('два офлайн-продукта с одинаковым именем получают разные id', async () => {
    const a = await createOfflineProductDraft({ name: 'Специи', unit: 'PCS' });
    const b = await createOfflineProductDraft({ name: 'Специи', unit: 'PCS' });
    expect(a.id).not.toBe(b.id);
    expect(products).toHaveLength(2);
    expect(queue).toHaveLength(2);
  });

  it('после отправки перепривязывает id в продукте, блюдах, снимках и очереди', async () => {
    const draft = await createOfflineProductDraft({ name: 'Имбирь', unit: 'KG' });
    recipes.push({ id: 'r1', ingredients: [{ ingredientId: draft.id, amount: 0.1 }, { ingredientId: 'p1', amount: 1 }], updatedAt: 'x' });
    composition.push({ tripId: 't1/m1', snapshot: { meals: [{ ingredients: [{ ingredientId: draft.id }] }] } });
    queue.push({ id: 'q-recipe', entityType: 'recipe', action: 'create', payload: { ingredients: [{ ingredientId: draft.id }] } });
    const affected = await remapProductId(draft.id, '777');
    expect(affected).toBeGreaterThanOrEqual(4);
    expect(products[0].id).toBe('777');
    expect(products[0].syncStatus).toBe('synced');
    expect(recipes[0].ingredients[0].ingredientId).toBe('777');
    expect(recipes[0].ingredients[1].ingredientId).toBe('p1');
    expect((composition[0].snapshot as any).meals[0].ingredients[0].ingredientId).toBe('777');
    expect((queue.find(q => q.id === 'q-recipe')!.payload as any).ingredients[0].ingredientId).toBe('777');
  });

  it('без серверного id (ошибка/офлайн) черновик и очередь не теряются — будет повтор', async () => {
    const draft = await createOfflineProductDraft({ name: 'Имбирь', unit: 'KG' });
    const affected = await remapProductId(draft.id, '');
    expect(affected).toBe(0);
    expect(products.some(p => p.id === draft.id)).toBe(true);
    expect(queue.some(q => q.entityId === draft.id && q.action === 'create')).toBe(true);
  });
});
