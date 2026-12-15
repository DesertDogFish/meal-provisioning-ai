import 'fake-indexeddb/auto';
/**
 * KB-15: серверная синхронизация отметок «взято» чеклиста похода.
 *
 * Аудит зафиксировал три класса ошибок, которые эти тесты и закрывают:
 *  A) union «всегда» воскрешал отметку, снятую на другом устройстве →
 *     семантика «сервер побеждает» для чистого кэша + dirty-флаг для офлайна;
 *  B) гонки PUT/refresh: два быстрых клика и refresh «до клика» затирали
 *     актуальное состояние → последовательная очередь PUT + снимок seq.
 *
 * Сервер эмулируется здесь: PUT — ПОЛНАЯ замена набора (как backend
 * ChecklistBought.replaceAll), GET — снимок на момент вызова (важно для гонок).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { api } from '../api/client';
import {
  forgetChecklistCache,
  hydrateChecklist,
  hydrateDirtyFlags,
  seedChecklistCache,
} from '../repositories/ChecklistStore';
import { ChecklistRepository } from '../repositories/ChecklistRepository';

const st = vi.hoisted(() => ({
  server: new Map<string, string[]>(),
  putDelays: [] as number[],
  putCalls: [] as string[][],
  concurrent: 0,
  maxConcurrent: 0,
  putFails: false,
  holdFirstGet: false,
  releaseGet: null as null | (() => void),
  getCalls: 0,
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
      get: vi.fn((path: string) => {
        const tripId = parseTrip(path);
        st.getCalls += 1;
        const shot = snapshot(tripId);
        if (st.holdFirstGet && st.getCalls === 1) {
          st.holdFirstGet = false;
          return new Promise(resolve => { st.releaseGet = () => resolve(shot); });
        }
        return Promise.resolve(shot);
      }),
      put: vi.fn(async (path: string, body: { items: Array<{ ingredientId: number | string; neededStamp: number }> }) => {
        const tripId = parseTrip(path);
        const callIndex = st.putCalls.length;
        st.concurrent += 1;
        st.maxConcurrent = Math.max(st.maxConcurrent, st.concurrent);
        try {
          const delay = st.putDelays[callIndex] ?? 0;
          if (delay) await new Promise(r => setTimeout(r, delay));
          if (st.putFails) throw new Error('offline');
          const keys = (body.items ?? []).map(it => `${it.ingredientId}@${it.neededStamp}`);
          st.putCalls.push(keys);
          st.server.set(tripId, keys);
          return body.items;
        } finally {
          st.concurrent -= 1;
        }
      }),
      post: vi.fn(),
      del: vi.fn(),
    },
  };
});

import { loadBought, setBought, refreshBoughtFromServer, flushBoughtPuts } from './tripStaging';

const TRIP = 't1';
/** Кэш в LS, оставшийся от другой сессии/устройства (без dirty-флага). */
const seedCache = async (keys: string[]) => {
  forgetChecklistCache(TRIP);
  await hydrateChecklist(TRIP);
  seedChecklistCache(TRIP, new Set(keys));
};
/** Пометить «не дослано» так, как это переживает перезагрузку (Dexie). */
const markDirtyForTest = async () => {
  await ChecklistRepository.markDirty(TRIP, 'bought', true);
  await hydrateDirtyFlags(TRIP);
};
const isDirtyNow = () => ChecklistRepository.isDirty(TRIP, 'bought');

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  st.server.clear();
  st.putCalls = [];
  st.putDelays = [];
  st.concurrent = 0;
  st.maxConcurrent = 0;
  st.putFails = false;
  st.holdFirstGet = false;
  st.releaseGet = null;
  st.getCalls = 0;
});

describe('KB-15 (A): «сервер побеждает» для чистого кэша', () => {
  it('отметка снята на сервере другим устройством → после refresh её НЕТ локально и PUT не отправляется', async () => {
    await seedCache(['5@2000']);
    st.server.set(TRIP, []);
    expect(loadBought(TRIP).has('5@2000')).toBe(true);

    const result = await refreshBoughtFromServer(TRIP);

    expect([...result]).toEqual([]);
    expect([...loadBought(TRIP)]).toEqual([]);
    expect(st.putCalls).toEqual([]);
  });

  it('LS пуст + отметка есть на сервере → появляется локально, PUT не нужен', async () => {
    st.server.set(TRIP, ['12@5000']);

    await refreshBoughtFromServer(TRIP);

    expect([...loadBought(TRIP)]).toEqual(['12@5000']);
    expect(st.putCalls).toEqual([]);
  });

  it('серверный набор заменяет локальный ПОЛНОСТЬЮ (не union): старая локальная отметка снимается', async () => {
    await seedCache(['5@2000', '6@3000']);
    st.server.set(TRIP, ['6@3000']);

    await refreshBoughtFromServer(TRIP);

    expect([...loadBought(TRIP)]).toEqual(['6@3000']);
  });
});

describe('KB-15 (A): dirty-флаг — union только для несинхронизированных правок', () => {
  it('офлайн-правка (dirty) → union + досылка; после успеха dirty снят', async () => {
    st.putFails = true;
    setBought(TRIP, new Set(['5@2000']));
    await flushBoughtPuts(TRIP);
    expect(await isDirtyNow()).toBe(true);
    expect([...loadBought(TRIP)]).toEqual(['5@2000']);

    st.putFails = false;
    st.server.set(TRIP, ['12@5000']);
    st.putCalls = [];

    const merged = await refreshBoughtFromServer(TRIP);
    await flushBoughtPuts(TRIP);

    expect([...merged].sort()).toEqual(['12@5000', '5@2000']);
    expect([...loadBought(TRIP)].sort()).toEqual(['12@5000', '5@2000']);
    expect([...st.putCalls[st.putCalls.length - 1]!].sort()).toEqual(['12@5000', '5@2000']);
    expect(await isDirtyNow()).toBe(false);
  });

  it('dirty переживает перезагрузку страницы (персистентный флаг, не данные)', async () => {
    await seedCache(['7@700']);
    await markDirtyForTest();
    st.server.set(TRIP, []);

    const result = await refreshBoughtFromServer(TRIP);
    await flushBoughtPuts(TRIP);

    expect([...result]).toEqual(['7@700']);
    expect(st.putCalls[st.putCalls.length - 1]).toEqual(['7@700']);
  });

  it('сервер недоступен (null) → локальные не затираются, dirty сохраняется', async () => {
    st.putFails = true;
    setBought(TRIP, new Set(['7@1000', '9@500']));
    await flushBoughtPuts(TRIP);
    st.putCalls = [];

    vi.mocked(api.get).mockImplementationOnce(() => Promise.reject(new Error('ECONNREFUSED')));
    const result = await refreshBoughtFromServer(TRIP);

    expect([...loadBought(TRIP)].sort()).toEqual(['7@1000', '9@500']);
    expect([...result].sort()).toEqual(['7@1000', '9@500']);
    expect(st.putCalls).toEqual([]);
    expect(await isDirtyNow()).toBe(true);
  });

  it('мягкий таймаут: сервер не ответил → работаем на локальном кэше, экран не висит', async () => {
    await seedCache(['3@300']);
    st.holdFirstGet = true;
    const started = Date.now();

    const result = await refreshBoughtFromServer(TRIP, { timeoutMs: 20 });

    expect(Date.now() - started).toBeLessThan(500);
    expect([...result]).toEqual(['3@300']);
    expect([...loadBought(TRIP)]).toEqual(['3@300']);
    st.releaseGet?.();
  });
});

describe('KB-15 (B): сериализация PUT и снимок refresh', () => {
  it('гонка: два быстрых setBought → на сервере ПОСЛЕДНИЙ набор, PUT-ы не параллельны', async () => {
    st.putDelays = [15, 0];
    setBought(TRIP, new Set(['1@100']));
    setBought(TRIP, new Set(['1@100', '2@200']));

    await flushBoughtPuts(TRIP);

    expect(st.maxConcurrent).toBe(1);
    expect(st.putCalls).toEqual([['1@100'], ['1@100', '2@200']]);
    expect(st.server.get(TRIP)).toEqual(['1@100', '2@200']);
  });

  it('refresh, стартовавший ДО клика, не применяет устаревший снимок', async () => {
    st.server.set(TRIP, []);
    st.holdFirstGet = true;
    const refresh = refreshBoughtFromServer(TRIP);

    setBought(TRIP, new Set(['7@700']));
    await flushBoughtPuts(TRIP);
    st.releaseGet?.();

    const result = await refresh;

    expect([...loadBought(TRIP)]).toEqual(['7@700']);
    expect([...result]).toEqual(['7@700']);
  });

  it('setBought снимает dirty только при успехе ПОСЛЕДНЕЙ отправки', async () => {
    st.putDelays = [10, 0];
    setBought(TRIP, new Set(['1@100']));
    setBought(TRIP, new Set(['1@100', '2@200']));
    expect(await isDirtyNow()).toBe(true);

    await flushBoughtPuts(TRIP);
    expect(await isDirtyNow()).toBe(false);
  });
});

describe('KB-15 (MAJOR A): neededStamp=0 валиден, мусорные штампы не держат dirty', () => {
  it('ключ <id>@0 уходит на сервер вместе с остальными и не держит dirty', async () => {
    setBought(TRIP, new Set(['12@0', '13@2000']));
    await flushBoughtPuts(TRIP);

    expect(st.putCalls[st.putCalls.length - 1]!.sort()).toEqual(['12@0', '13@2000']);
    expect(st.server.get(TRIP)!.sort()).toEqual(['12@0', '13@2000']);
    expect(await isDirtyNow()).toBe(false);
    expect([...loadBought(TRIP)].sort()).toEqual(['12@0', '13@2000']);
  });

  it('отрицательный/дробный штамп не уходит, не валит остальные и вычищается из кэша', async () => {
    setBought(TRIP, new Set(['12@5000', '9@-100', '10@2000.5']));
    await flushBoughtPuts(TRIP);

    expect(st.putCalls).toEqual([['12@5000']]);
    expect(st.server.get(TRIP)).toEqual(['12@5000']);
    expect([...loadBought(TRIP)]).toEqual(['12@5000']);
    expect(await isDirtyNow()).toBe(false);

    const after = await refreshBoughtFromServer(TRIP);
    expect([...after]).toEqual(['12@5000']);
    expect([...loadBought(TRIP)]).toEqual(['12@5000']);
  });
});

describe('KB-15 (R12): только неотправляемые ключи при пустом сервере — dirty не вечный', () => {
  it('кэш из одних битых ключей: PUT пропущен, dirty снят, серверный снимок применяется', async () => {
    st.server.set(TRIP, []);
    setBought(TRIP, new Set(['9@-100']));
    await flushBoughtPuts(TRIP);

    expect(st.putCalls).toEqual([]);
    expect([...loadBought(TRIP)]).toEqual([]);
    expect(await isDirtyNow()).toBe(false);

    const after = await refreshBoughtFromServer(TRIP);
    expect([...after]).toEqual([]);
    expect([...loadBought(TRIP)]).toEqual([]);
    expect(await isDirtyNow()).toBe(false);
    expect(st.putCalls).toEqual([]);
  });

  it('dirty из LS + битый ключ в кэше: refresh снимает флаг за один проход', async () => {
    await seedCache(['9@-100']);
    await markDirtyForTest();
    st.server.set(TRIP, []);

    const result = await refreshBoughtFromServer(TRIP);
    await flushBoughtPuts(TRIP);

    expect([...result]).toEqual([]);
    expect([...loadBought(TRIP)]).toEqual([]);
    expect(await isDirtyNow()).toBe(false);
    st.putCalls = [];

    const again = await refreshBoughtFromServer(TRIP);
    expect([...again]).toEqual([]);
    expect(st.putCalls).toEqual([]);
  });
});

describe('KB-15 (MAJOR B): строковые ingredientId (mock-каталог) синхронизируются', () => {
  it('набор из строковых id уходит на сервер, dirty снимается и отметка переживает refresh', async () => {
    setBought(TRIP, new Set(['ing7@2000']));
    await flushBoughtPuts(TRIP);

    expect(st.putCalls).toEqual([['ing7@2000']]);
    expect(st.server.get(TRIP)).toEqual(['ing7@2000']);
    expect(await isDirtyNow()).toBe(false);

    const after = await refreshBoughtFromServer(TRIP);
    expect([...after]).toEqual(['ing7@2000']);
    expect([...loadBought(TRIP)]).toEqual(['ing7@2000']);
  });

  it('смешанный набор (числовые + строковые) не теряет ничего на втором refresh', async () => {
    setBought(TRIP, new Set(['12@5000', 'ing7@2000']));
    await flushBoughtPuts(TRIP);
    expect(await isDirtyNow()).toBe(false);

    await refreshBoughtFromServer(TRIP);
    const again = await refreshBoughtFromServer(TRIP);

    expect([...again].sort()).toEqual(['12@5000', 'ing7@2000']);
    expect([...loadBought(TRIP)].sort()).toEqual(['12@5000', 'ing7@2000']);
    expect(st.putCalls).toHaveLength(1);
  });
});

describe('KB-15 (R11): мягкий таймаут — свой у каждого вызывающего', () => {
  it('зависший общий GET не блокирует вызов с timeoutMs (печать ждёт не дольше таймаута)', async () => {
    await seedCache(['3@300']);
    st.holdFirstGet = true;
    const first = refreshBoughtFromServer(TRIP);
    const started = Date.now();

    const second = await refreshBoughtFromServer(TRIP, { timeoutMs: 20 });

    expect(Date.now() - started).toBeLessThan(1000);
    expect([...second]).toEqual(['3@300']);
    expect(st.getCalls).toBe(1);

    st.releaseGet?.();
    await expect(first).resolves.toBeDefined();
  });
});
