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
  // «не дослано» только по отметкам: флаш этапов не должен трогать факт. количество
  isDirtyCached: (_tripId: string, scope: string) => scope === 'bought',
  loadActualQtyCached: () => ({}),
  replaceActualQtyCached: vi.fn(),
}));

import { setBought, flushBoughtPuts, flushPendingStageWrites } from './tripStaging';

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

/**
 * k1648: чекбокс в DOM переключается оптимистично, а отправка стартовала
 * микрозадачей позже. Убийство WebView в этом окне (0–10 мс) теряло отметку.
 * Проверяем гарантию, которую можно проверить без браузера: работа начинается
 * СИНХРОННО, до возврата из обработчика, и флаш этапов её видит.
 */
describe('k1648 — окно потери между кликом и отправкой', () => {
  beforeEach(() => { syncBought.mockResolvedValue({ ok: true, sent: 1, rejected: [] }); });

  it('первый PUT стартует синхронно в том же тике (до любого await)', async () => {
    setBought('t1', new Set(['ing1@100']));

    // без await: очередь обязана уже начать отправку до возврата из обработчика
    expect(syncBought).toHaveBeenCalledTimes(1);

    await flushBoughtPuts('t1');
  });

  it('флаш этапов (pagehide/visibilitychange) покрывает очередь отметок', async () => {
    let release!: (value: { ok: boolean; sent: number; rejected: string[] }) => void;
    const gate = new Promise<{ ok: boolean; sent: number; rejected: string[] }>(
      resolve => { release = resolve; },
    );
    syncBought.mockImplementationOnce(() => gate);
    setBought('t1', new Set(['ing1@100']));
    expect(syncBought).toHaveBeenCalledTimes(1);

    const flushed = flushPendingStageWrites();
    await Promise.resolve(); // дать прочитать очередь синка
    release({ ok: true, sent: 1, rejected: [] });
    await flushed;
    await flushBoughtPuts('t1');

    // вторая отправка могла встать в очередь только если поход попал в stageSyncTrips
    expect(syncBought).toHaveBeenCalledTimes(2);
  });
});
