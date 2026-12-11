import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ online: true }));

vi.mock('./NetworkMonitor', () => ({
  networkMonitor: { isOnline: () => net.online, subscribe: () => () => {} },
}));

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

import { api } from '../api/client';
import { db } from '../db/indexedDb';

import { mergeComposition } from './mergePolicy';
import { SyncManager } from './SyncManager';
import { syncQueue } from './SyncQueue';
import {
  JOURNAL_CHANGED_EVENT,
  JOURNAL_LIMIT,
  appendJournal,
  countStuckJournal,
  dropDetail,
  listJournal,
  mergeDetail,
  stuckDetail,
} from './syncJournal';

function httpError(status: number, detail = 'error') {
  return Object.assign(new Error(detail), { status, detail });
}

describe('syncJournal — записи решений', () => {
  beforeEach(async () => {
    await db.syncJournal.clear();
    await db.syncQueue.clear();
  });

  it('пишет запись с исходом, entity и объяснением', async () => {
    const row = await appendJournal('merged', {
      entityType: 'composition',
      entityId: 't1/42',
      detail: 'слито: моё — 1, с сервера — 2',
    });
    expect(row?.outcome).toBe('merged');
    expect(row?.entityType).toBe('composition');
    expect(row?.entityId).toBe('t1/42');
    expect(row?.detail).toContain('слито');
    expect(await db.syncJournal.count()).toBe(1);
  });

  it('хранит 50 последних: 51-я вытесняет самую старую (удаление при записи)', async () => {
    for (let i = 1; i <= JOURNAL_LIMIT + 1; i++) {
      await appendJournal('sent', { entityType: 'product', entityId: String(i), detail: `#${i}` });
    }
    const entries = await listJournal();
    expect(entries).toHaveLength(JOURNAL_LIMIT);
    expect(entries[0].detail).toBe(`#${JOURNAL_LIMIT + 1}`); // новые сверху
    expect(entries[entries.length - 1].detail).toBe('#2'); // #1 вытеснена
    expect(await db.syncJournal.count()).toBe(JOURNAL_LIMIT);
  });

  it('порядок детерминирован даже при записях в одну миллисекунду', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-10T12:00:00.000Z').getTime());
    try {
      await appendJournal('sent', { entityType: 'product', entityId: 'a', detail: 'first' });
      await appendJournal('sent', { entityType: 'product', entityId: 'b', detail: 'second' });
    } finally {
      now.mockRestore();
    }
    const entries = await listJournal();
    expect(entries.map((e) => e.detail)).toEqual(['second', 'first']);
  });

  it('после записи диспатчится provision-sync-journal-changed', async () => {
    const listener = vi.fn();
    window.addEventListener(JOURNAL_CHANGED_EVENT, listener);
    await appendJournal('sent', { entityType: 'product', entityId: 'a' });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(JOURNAL_CHANGED_EVENT, listener);
  });

  it('countStuckJournal считает объекты, у которых последнее решение — stuck', async () => {
    await appendJournal('stuck', { entityType: 'product', entityId: 'a', detail: stuckDetail({ status: 500 }) });
    await appendJournal('sent', { entityType: 'product', entityId: 'b' });
    expect(await countStuckJournal()).toBe(1);

    // повторная удачная отправка снимает «застряло» — решает последнее решение
    await appendJournal('sent', { entityType: 'product', entityId: 'a' });
    expect(await countStuckJournal()).toBe(0);
  });
});

describe('syncJournal — тексты понятны человеку, а не кодами', () => {
  it('mergeDetail называет, что взяли своё и что оставили серверу', () => {
    const text = mergeDetail({ keptServer: 3, tookLocal: 2, removedLocal: 1 });
    expect(text).toContain('слито');
    expect(text).toContain('моё — 2');
    expect(text).toContain('с сервера — 3');
    expect(text).toContain('удалено мной — 1');
  });

  it('mergeDetail называет устройство, время, ключи и конфликт (k1717)', () => {
    const text = mergeDetail(
      {
        keptServer: 1,
        tookLocal: 1,
        removedLocal: 0,
        tookLocalKeys: ['oil'],
        conflictKeys: ['oil'],
      },
      { deviceId: 'device-a-1111', updatedAt: new Date(2026, 11, 11, 12, 40).getTime() },
    );
    expect(text).toContain('устройство device-a…');
    expect(text).toContain('правка 12:40');
    expect(text).toContain('ключи: oil');
    expect(text).toContain('конфликт по 1 ключу (oil)');
    expect(text).toContain('оставлена моя правка');
  });

  it('mergeDetail после реального слияния объясняет решение', () => {
    const { decisions } = mergeComposition(
      { items: [{ ingredientId: 'oil', state: 'EXTRA', effectiveAmount: 100 } as never], substitutions: [] },
      { items: [{ ingredientId: 'oil', state: 'EXTRA', effectiveAmount: 80 } as never], substitutions: [] },
      { items: [{ ingredientId: 'oil', state: 'EXTRA', effectiveAmount: 100 } as never], substitutions: [] },
    );
    expect(mergeDetail(decisions)).toContain('моё — 1');
  });

  it('dropDetail: 409 EXCLUDED_FROM_SHOPPING объясняется словами', () => {
    const text = dropDetail({ status: 409, detail: 'EXCLUDED_FROM_SHOPPING' });
    expect(text).toContain('исключена из закупки');
    expect(text).toContain('снята');
  });

  it('dropDetail: 404 — «объект уже удалён на сервере»', () => {
    expect(dropDetail({ status: 404 })).toContain('удалён на сервере');
  });

  it('stuckDetail различает вход, сеть и ошибку сервера', () => {
    expect(stuckDetail({ status: 401 })).toContain('вход');
    expect(stuckDetail({ status: null })).toContain('сеть');
    expect(stuckDetail({ status: 503 })).toContain('временно недоступен');
  });
});

describe('SyncManager — состояние для экрана синка', () => {
  let manager: SyncManager;

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.syncJournal.clear();
    vi.clearAllMocks();
    net.online = true;
    vi.mocked(api.post).mockResolvedValue({} as never);
    vi.mocked(api.put).mockResolvedValue({} as never);
    vi.mocked(api.del).mockResolvedValue({} as never);
    manager = new SyncManager();
  });

  const enqueueProduct = (id = '42') => syncQueue.enqueue({
    entityType: 'product', entityId: id, action: 'update', payload: { name: 'Гречка' },
  });

  it('runTotal/runDone/currentItemId отражают прогон, а не догадку', async () => {
    await enqueueProduct('a');
    await enqueueProduct('b');
    const result = await manager.forceSync();
    expect(result.sent).toBe(2);
    const state = manager.getState();
    expect(state.runTotal).toBe(2);
    expect(state.runDone).toBe(2);
    expect(state.currentItemId).toBeNull();
  });

  it('authWaiting встаёт при 401 и снимается после успешной отправки', async () => {
    vi.mocked(api.put).mockRejectedValueOnce(httpError(401, 'expired'));
    await enqueueProduct();
    await manager.forceSync();
    expect(manager.getState().authWaiting).toBe(1);
    // журнал объясняет, чего ждём
    const [entry] = await listJournal();
    expect(entry.outcome).toBe('stuck');
    expect(entry.detail).toContain('вход');

    vi.mocked(api.put).mockResolvedValue({} as never);
    await manager.forceSync();
    expect(manager.getState().authWaiting).toBe(0);
  });

  it('stuckCount считает карантин, а не любую неудачу: «застряло» ≠ «сеть моргнула»', async () => {
    // Сетевая ошибка: элемент повторяется сам, карантина нет.
    await enqueueProduct('net');
    vi.mocked(api.put).mockRejectedValue(new Error('Failed to fetch'));
    await manager.forceSync();
    expect(manager.getState().stuckCount).toBe(0);

    // 400: повтор бессмыслен, пока правку не поправят → карантин.
    await enqueueProduct('bad');
    vi.mocked(api.put).mockImplementation((async (path: string) => {
      if (path === '/admin/ingredients/bad') throw httpError(400, 'invalid body');
      return {};
    }) as never);
    await manager.forceSync();
    expect(manager.getState().stuckCount).toBe(1);

    // «Повторить» снимает карантин — счётчик возвращается к нулю.
    const bad = (await syncQueue.getAll()).find((i) => i.entityId === 'bad');
    if (!bad) throw new Error('карантинный элемент не найден');
    await syncQueue.clearQuarantine(bad.id);
    await manager.refreshPending();
    expect(manager.getState().stuckCount).toBe(0);
  });

  it('nextRunAt выставлен при включённом автосинке и снят после stopAutoSync', async () => {
    manager.startAutoSync();
    const next = manager.getState().nextRunAt;
    expect(next).toBeGreaterThan(Date.now());
    manager.stopAutoSync();
    expect(manager.getState().nextRunAt).toBeNull();
  });
});
