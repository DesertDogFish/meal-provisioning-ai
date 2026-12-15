import 'fake-indexeddb/auto';
/**
 * 3-way слияние «взято» и факта при гидрации (`offline-replay-impl`, шаг 4б).
 *
 * Главный смысл: офлайн-правка побеждает ТОЛЬКО по тем ключам, которые человек
 * менял. Серверное удаление не воскресает, чужая отметка не откатывается, а
 * единицы факта сравниваются через общую базу («300 г» = «0,3 кг»).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * k2851: управляемое окно гонки в refreshBoughtFromServer.
 *
 * Между проверкой isBoughtDirty и записью серверного снимка есть await-ы
 * (подготовка базы слияния). Клик «куплено» ровно в это окно не должен
 * теряться: снимок сервера к моменту записи уже устарел.
 */
const race = vi.hoisted(() => {
  const state: {
    armed: boolean;
    entered: Promise<void>;
    release: Promise<void>;
    enteredResolve: () => void;
    releaseResolve: () => void;
    arm: () => void;
  } = {
    armed: false,
    entered: Promise.resolve(),
    release: Promise.resolve(),
    enteredResolve: () => {},
    releaseResolve: () => {},
    arm() {
      state.armed = true;
      state.entered = new Promise<void>((r) => { state.enteredResolve = r; });
      state.release = new Promise<void>((r) => { state.releaseResolve = r; });
    },
  };
  return state;
});

/**
 * k3616: снимок GET, снятый ДО успешного PUT, не должен затирать отметку.
 * Управляем двумя окнами: PUT держим до снятия снимка, снимок отдаём после PUT.
 */
const getRace = vi.hoisted(() => {
  const state: {
    armed: boolean;
    entered: Promise<void>;
    release: Promise<void>;
    enteredResolve: () => void;
    releaseResolve: () => void;
    arm: () => void;
  } = {
    armed: false,
    entered: Promise.resolve(),
    release: Promise.resolve(),
    enteredResolve: () => {},
    releaseResolve: () => {},
    arm() {
      state.armed = true;
      state.entered = new Promise<void>((r) => { state.enteredResolve = r; });
      state.release = new Promise<void>((r) => { state.releaseResolve = r; });
    },
  };
  return state;
});

const putGate = vi.hoisted(() => {
  const state: { hold: Promise<void> | null; release: () => void; arm: () => void; disarm: () => void } = {
    hold: null,
    release: () => {},
    arm() { state.hold = new Promise<void>((r) => { state.release = r; }); },
    disarm() { state.hold = null; },
  };
  return state;
});

vi.mock('../sync/syncBase', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../sync/syncBase')>();
  return {
    ...orig,
    // Только для теста гонки: при первом вызове после arm() держим
    // rememberBase до тех пор, пока тест не отпустит его.
    rememberBase: vi.fn(async (...args: Parameters<typeof orig.rememberBase>) => {
      if (race.armed) {
        race.armed = false;
        race.enteredResolve();
        await race.release;
      }
      return orig.rememberBase(...args);
    }),
  };
});

const st = vi.hoisted(() => ({
  bought: new Map<string, string[]>(),
  actual: new Map<string, Array<{ ingredientId: string; amount: number; unit: string }>>(),
  putFails: false,
  boughtPuts: [] as string[][],
  actualPuts: [] as Array<Array<{ ingredientId: string; amount: number; unit: string }>>,
}));

vi.mock('../api/client', () => {
  const parse = (path: string, kind: 'bought' | 'actual') => {
    const re = kind === 'bought' ? /^\/trips\/([^/]+)\/checklist-bought$/ : /^\/trips\/([^/]+)\/checklist-actual-qty$/;
    const m = re.exec(path);
    if (!m) throw new Error(`unexpected url ${path}`);
    return m[1];
  };
  const boughtSnapshot = (tripId: string) =>
    (st.bought.get(tripId) ?? []).map((key) => {
      const [ingredientId, neededStamp] = key.split('@');
      return { ingredientId, neededStamp: Number(neededStamp) };
    });
  return {
    api: {
      get: vi.fn(async (path: string) => {
        if (path.includes('checklist-bought')) {
          const snapshot = boughtSnapshot(parse(path, 'bought'));
          if (getRace.armed) {
            getRace.armed = false;
            getRace.enteredResolve();
            await getRace.release;
          }
          return snapshot;
        }
        return (st.actual.get(parse(path, 'actual')) ?? []).map((it) => ({ ...it }));
      }),
      put: vi.fn(async (path: string, body: Record<string, unknown>) => {
        if (st.putFails) throw new Error('offline');
        if (path.includes('checklist-bought')) {
          if (putGate.hold) await putGate.hold;
          const items = (body.items ?? []) as Array<{ ingredientId: string; neededStamp: number }>;
          const keys = items.map((it) => `${it.ingredientId}@${it.neededStamp}`);
          st.boughtPuts.push(keys);
          st.bought.set(parse(path, 'bought'), keys);
          return items;
        }
        const items = (body.items ?? []) as Array<{ ingredientId: string; amount: number; unit: string }>;
        st.actualPuts.push(items.map((it) => ({ ...it })));
        st.actual.set(parse(path, 'actual'), items.map((it) => ({ ...it })));
        return items;
      }),
      post: vi.fn(),
      del: vi.fn(),
    },
  };
});

import { forgetChecklistCache, hydrateChecklist, seedChecklistCache } from '../repositories/ChecklistStore';
import { checklistActualScope, checklistScope, getBase } from '../sync/syncBase';

import {
  flushActualQtyPuts,
  flushBoughtPuts,
  loadActualQty,
  loadBought,
  refreshActualQtyFromServer,
  refreshBoughtFromServer,
  setActualQty,
  setBought,
} from './tripStaging';

const TRIP = 't1';

const seed = async (
  bought: string[],
  actual: Record<string, { amount: number; unit: string }> = {},
): Promise<void> => {
  forgetChecklistCache(TRIP);
  await hydrateChecklist(TRIP);
  seedChecklistCache(TRIP, new Set(bought), actual);
};

beforeEach(async () => {
  forgetChecklistCache(TRIP);
  vi.clearAllMocks();
  st.bought.clear();
  st.actual.clear();
  st.putFails = false;
  st.boughtPuts = [];
  st.actualPuts = [];
});

describe('«взято»: 3-way вместо «наложить весь локальный набор»', () => {
  it('(а) чужая отметка не откатывается, моя сохраняется, чужое удаление не воскресает', async () => {
    await seed(['a@1', 'b@2']);
    st.bought.set(TRIP, ['a@1', 'b@2']);
    await refreshBoughtFromServer(TRIP); // чисто: база = серверный набор
    expect(await getBase(checklistScope(TRIP))).not.toBeNull();

    // офлайн: снял a, поставил c
    st.putFails = true;
    setBought(TRIP, new Set(['b@2', 'c@3']));
    await flushBoughtPuts(TRIP);

    // сервер тем временем: b убрали, d добавили
    st.bought.set(TRIP, ['a@1', 'd@4']);
    st.putFails = false;
    st.boughtPuts = [];

    const result = await refreshBoughtFromServer(TRIP);
    await flushBoughtPuts(TRIP);

    // a удалён мной, b удалён и мной, и сервером, c мой, d чужой живой
    expect([...result].sort()).toEqual(['c@3', 'd@4']);
    expect([...loadBought(TRIP)].sort()).toEqual(['c@3', 'd@4']);
    expect(st.boughtPuts[st.boughtPuts.length - 1]).toEqual(['d@4', 'c@3']);
    expect(await getBase(checklistScope(TRIP))).toBeNull(); // база не пережила успех
  });
});

describe('факт количества: mergeActual + общие единицы', () => {
  it('серверный ключ без локальной правки не удаляется, моя правка побеждает', async () => {
    await seed([], { ing1: { amount: 1, unit: 'кг' }, ing2: { amount: 2, unit: 'шт' } });
    st.actual.set(TRIP, [
      { ingredientId: 'ing1', amount: 1, unit: 'кг' },
      { ingredientId: 'ing2', amount: 2, unit: 'шт' },
    ]);
    await refreshActualQtyFromServer(TRIP); // база факта

    st.putFails = true;
    setActualQty(TRIP, 'ing1', { amount: 2, unit: 'кг' }); // офлайн-правка
    await flushActualQtyPuts(TRIP);

    // сервер: ing2 удалили, ing3 добавили
    st.actual.set(TRIP, [
      { ingredientId: 'ing1', amount: 1, unit: 'кг' },
      { ingredientId: 'ing3', amount: 3, unit: 'кг' },
    ]);
    st.putFails = false;
    st.actualPuts = [];

    const result = await refreshActualQtyFromServer(TRIP);
    await flushActualQtyPuts(TRIP);

    expect(result).toEqual({
      ing1: { amount: 2, unit: 'кг' }, // моя правка жива
      ing3: { amount: 3, unit: 'кг' }, // чужое добавление живо
    });
    expect(result.ing2).toBeUndefined(); // чужое удаление не воскресло
    expect(st.actualPuts[st.actualPuts.length - 1]).toEqual([
      { ingredientId: 'ing1', amount: 2, unit: 'кг' },
      { ingredientId: 'ing3', amount: 3, unit: 'кг' },
    ]);
    expect(await getBase(checklistActualScope(TRIP))).toBeNull();
  });

  it('(е) 0.3 кг и 0.30000000004 кг — одно значение, а не конфликт', async () => {
    await seed([], { ing1: { amount: 0.3, unit: 'кг' } });
    st.actual.set(TRIP, [{ ingredientId: 'ing1', amount: 0.3, unit: 'кг' }]);
    await refreshActualQtyFromServer(TRIP);

    st.putFails = true;
    setActualQty(TRIP, 'ing1', { amount: 0.3, unit: 'кг' });
    await flushActualQtyPuts(TRIP);

    st.actual.set(TRIP, [{ ingredientId: 'ing1', amount: 0.30000000004, unit: 'кг' }]);
    st.putFails = false;
    st.actualPuts = [];

    const result = await refreshActualQtyFromServer(TRIP);
    await flushActualQtyPuts(TRIP);

    // серверное значение не «конфликтовало» с локальным: оно просто серверное
    expect(result.ing1?.amount).toBeCloseTo(0.3, 9);
    expect(loadActualQty(TRIP).ing1?.amount).toBeCloseTo(0.3, 9);
  });

  it('единицы через checkUnits: «300 г» и «0,3 кг» не конфликт', async () => {
    await seed([], { ing1: { amount: 0.3, unit: 'кг' } });
    st.actual.set(TRIP, [{ ingredientId: 'ing1', amount: 0.3, unit: 'кг' }]);
    await refreshActualQtyFromServer(TRIP);
    // локально человек ввёл то же самое в граммах
    await seed([], { ing1: { amount: 300, unit: 'г' } });
    setActualQty(TRIP, 'ing1', { amount: 300, unit: 'г' });
    await flushActualQtyPuts(TRIP);

    st.actualPuts = [];
    await refreshActualQtyFromServer(TRIP);
    await flushActualQtyPuts(TRIP);

    // значение не «изменилось» относительно базы → серверное осталось, без лишнего PUT
    expect(st.actualPuts).toEqual([]);
  });
});

describe('k3616: снимок GET, снятый до PUT, не затирает отметку', () => {
  it('клик до старта refresh, PUT завершился во время GET', async () => {
    await seed([]);
    st.bought.set(TRIP, []);
    await refreshBoughtFromServer(TRIP); // чисто: база зафиксирована

    putGate.arm();
    setBought(TRIP, new Set(['x@1'])); // клик: PUT висит на гейте
    getRace.arm();
    const refreshing = refreshBoughtFromServer(TRIP); // GET снимает [] и висит
    await getRace.entered;

    putGate.release(); // PUT дошёл: сервер = x@1, dirty снят
    putGate.disarm();
    await flushBoughtPuts(TRIP);

    getRace.releaseResolve(); // возвращается устаревший снимок []
    await refreshing;

    expect([...loadBought(TRIP)]).toEqual(['x@1']);
  });
});

describe('k2851: клик «куплено» во время гидрации не затирается', () => {
  it('отметка в окне между проверкой dirty и записью серверного снимка остаётся', async () => {
    await seed([]);
    st.bought.set(TRIP, []);
    await refreshBoughtFromServer(TRIP); // база слияния зафиксирована, состояние чистое

    race.arm();
    const refreshing = refreshBoughtFromServer(TRIP);
    await race.entered;               // refresh прошёл проверку dirty и готовит базу
    setBought(TRIP, new Set(['x@1'])); // клик пользователя ровно в это окно
    race.releaseResolve();
    await refreshing;

    expect([...loadBought(TRIP)]).toEqual(['x@1']);
  });
});
