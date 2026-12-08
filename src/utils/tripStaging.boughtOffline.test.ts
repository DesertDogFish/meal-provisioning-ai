/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { enqueue, pendingFor, remove, setBoughtCached, syncBought } = vi.hoisted(() => ({
  enqueue: vi.fn(async () => {}),
  pendingFor: vi.fn(async () => [] as Array<{ id: string }>),
  remove: vi.fn(async () => {}),
  setBoughtCached: vi.fn(),
  syncBought: vi.fn(),
}));

vi.mock('../api/checklist', () => ({
  syncServerBought: (...a: unknown[]) => syncBought(...a),
  getServerBought: vi.fn(),
  buildBoughtItems: (keys: string[]) => ({
    items: keys.map((k) => { const [id, stamp] = k.split('@'); return { ingredientId: id, neededStamp: Number(stamp) }; }),
    rejected: [],
  }),
}));
vi.mock('../sync/SyncQueue', () => ({ syncQueue: { enqueue, pendingFor, remove } }));
vi.mock('../repositories/ChecklistStore', () => ({
  setBoughtCached: (...a: unknown[]) => setBoughtCached(...a),
  loadBoughtCached: () => new Set(['ing1@100']),
  setDirtyCached: vi.fn(),
  isDirtyCached: () => true,
  loadActualQtyCached: () => ({}),
  replaceActualQtyCached: vi.fn(),
}));

import { setBought, flushBoughtPuts } from './tripStaging';

beforeEach(() => { vi.clearAllMocks(); pendingFor.mockResolvedValue([]); });

describe('B1 k1007 — офлайн «взято»', () => {
  it('сохраняет набор локально и в persistent-очередь при сбое PUT', async () => {
    syncBought.mockResolvedValue({ ok: false, sent: 0, rejected: [] });
    setBought('t1', new Set(['ing1@100']));
    await flushBoughtPuts('t1');
    expect(setBoughtCached).toHaveBeenCalledWith('t1', expect.any(Set));
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({
      entityType: 'checklist', entityId: 't1', action: 'update',
      payload: { items: [{ ingredientId: 'ing1', neededStamp: 100 }] },
    }));
  });

  it('снятие последней галочки офлайн тоже уходит в очередь (items: [])', async () => {
    syncBought.mockResolvedValue({ ok: false, sent: 0, rejected: [] });
    setBought('t1', new Set());
    await flushBoughtPuts('t1');
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({
      entityType: 'checklist', entityId: 't1', action: 'update', payload: { items: [] },
    }));
  });

  it('при успешной отправке очередь-подстраховка снимается', async () => {
    syncBought.mockResolvedValue({ ok: true, sent: 1, rejected: [] });
    pendingFor.mockResolvedValue([{ id: 'q1' }]);
    setBought('t1', new Set(['ing1@100']));
    await flushBoughtPuts('t1');
    expect(remove).toHaveBeenCalledWith('q1');
    expect(enqueue).not.toHaveBeenCalled();
  });
});
