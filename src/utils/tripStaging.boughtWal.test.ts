import 'fake-indexeddb/auto';
/**
 * k1648: отметка «куплено» не должна теряться, если процесс убили до коммита
 * записи в Dexie.
 *
 * Урок из ревью k1646: мокать `syncServerBought` недостаточно — такой тест
 * проверяет только «функция вызвана». Здесь доходит до настоящих IndexedDB
 * (fake-indexeddb + настоящий ChecklistRepository) и localStorage; мокается
 * только сетевой край (`api/client`), как в tripStaging.server.test.ts.
 *
 * «Обрыв» моделируется отказом транзакции Dexie: память ещё содержит клик,
 * база — нет. «Перезагрузка» — свежий граф модулей (vi.resetModules) при тех же
 * IndexedDB и localStorage.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { db } from '../db/indexedDb';
import { ChecklistRepository } from '../repositories/ChecklistRepository';
import { forgetChecklistCache } from '../repositories/ChecklistStore';

const st = vi.hoisted(() => ({
  /** tripId -> набор ключей «на сервере» */
  server: new Map<string, string[]>(),
  putCalls: [] as string[][],
}));

vi.mock('../api/client', () => {
  const parseTrip = (path: string) => {
    const m = /^\/trips\/([^/]+)\/checklist-bought$/.exec(path);
    if (!m) throw new Error(`unexpected url ${path}`);
    return m[1];
  };
  const snapshot = (tripId: string) =>
    (st.server.get(tripId) ?? []).map(key => {
      const [ingredientId, neededStamp] = key.split('@');
      return { ingredientId, neededStamp: Number(neededStamp) };
    });
  return {
    api: {
      get: vi.fn((path: string) => Promise.resolve(snapshot(parseTrip(path)))),
      put: vi.fn(async (path: string, body: { items: Array<{ ingredientId: string; neededStamp: number }> }) => {
        const keys = (body.items ?? []).map(it => `${it.ingredientId}@${it.neededStamp}`);
        st.putCalls.push(keys);
        st.server.set(parseTrip(path), keys);
        return body.items;
      }),
      post: vi.fn(),
      del: vi.fn(),
    },
  };
});

import { hydrateChecklist } from '../repositories/ChecklistStore';

import { flushBoughtPuts, setBought } from './tripStaging';

const TRIP = 't-wal';
const KEY = '1@100';
const WAL_KEY = `trip-bought-wal-${TRIP}`;

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  st.server.clear();
  st.putCalls = [];
  await db.checklistBought.clear();
  await db.dirtyFlags.clear();
  forgetChecklistCache(TRIP);
});

describe('k1648 — WAL переживает обрыв до коммита Dexie', () => {
  it('контроль: без обрыва отметка переживает reload из Dexie', async () => {
    await hydrateChecklist(TRIP);
    setBought(TRIP, new Set([KEY]));
    await flushBoughtPuts(TRIP);
    await vi.waitFor(async () => {
      expect(await ChecklistRepository.loadBought(TRIP)).toEqual(new Set([KEY]));
    });

    vi.resetModules();
    const store = await import('../repositories/ChecklistStore');
    await store.hydrateChecklist(TRIP);

    expect(store.loadBoughtCached(TRIP).has(KEY)).toBe(true);
  });

  it('отметка → обрыв до коммита Dexie → reload → отметка на месте и дослана', async () => {
    await hydrateChecklist(TRIP);
    const crash = vi.spyOn(ChecklistRepository, 'setBought')
      .mockRejectedValueOnce(new Error('crash: транзакция не закоммитилась'));

    setBought(TRIP, new Set([KEY]));

    // WAL записан СИНХРОННО, до возврата из обработчика клика.
    expect(localStorage.getItem(WAL_KEY)).toContain(KEY);

    await vi.waitFor(() => { expect(crash).toHaveBeenCalled(); });
    crash.mockRestore();
    expect(await ChecklistRepository.loadBought(TRIP)).toEqual(new Set());

    // «Перезагрузка»: свежий граф модулей, но те же localStorage и IndexedDB.
    vi.resetModules();
    const store = await import('../repositories/ChecklistStore');
    const staging = await import('./tripStaging');
    st.server.set(TRIP, []); // серверный снимок без отметки

    await store.hydrateChecklist(TRIP);
    expect(store.loadBoughtCached(TRIP).has(KEY)).toBe(true); // WAL побеждает

    await staging.refreshBoughtFromServer(TRIP);
    await staging.flushBoughtPuts(TRIP);

    expect(store.loadBoughtCached(TRIP).has(KEY)).toBe(true);
    expect(st.server.get(TRIP)).toEqual([KEY]); // реплей дослал набор
    expect(localStorage.getItem(WAL_KEY)).toBeNull(); // очищен после Dexie + реплея
  });
});
