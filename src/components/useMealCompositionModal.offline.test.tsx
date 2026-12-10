import 'fake-indexeddb/auto';
/**
 * k388 (05.12.2026): модалка состава без сети.
 *
 * Что проверяется на уровне хука (мокалка отрисовки не нужна — состояние
 * читаем из возврата `useMealCompositionModal`, как это делает вью):
 *  1. сервер не отвечает по таймауту → модалка НЕ висит в «Загрузка…», показывает
 *     запомненный снимок и честную пометку «нет связи»;
 *  2. сохранение правки без сети → тот же PUT-диф уходит в очередь синка, ввод
 *     не теряется (черновики сброшены, снимок показывает 0.8), статус «в очереди»;
 *  3. ошибка сервера (500) — это НЕ офлайн: в очередь ничего не пишется.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getMealComposition: vi.fn(),
  getTripRecipes: vi.fn(async () => []),
  putMealComposition: vi.fn(),
  humanize: (n: number, u: string) => `${n} ${u}`,
  packHint: () => null,
  humanizeWeight: (g: number) => `${g} г`,
}));

vi.mock('./ToastProvider', () => ({ useToast: () => ({ showError: vi.fn() }) }));
vi.mock('./Modal', () => ({ default: ({ children }: { children: unknown }) => children }));
vi.mock('./ConfirmDialog', () => ({
  useConfirm: () => ({ confirm: async () => true, dialog: null }),
}));
vi.mock('./RecipeSearchSelect', () => ({ default: () => null }));
vi.mock('./ProductAddRow', () => ({ default: ({ children }: { children: unknown }) => children }));
vi.mock('./CustomSelect', () => ({ default: () => null }));
vi.mock('./ProblemDetailAlert', () => ({ ProblemDetailAlert: () => null }));
vi.mock('./AmountInput', () => ({ default: () => null }));
vi.mock('./AddMealModal', () => ({ parseAmount: (s: string) => Number(String(s).replace(',', '.')) }));
vi.mock('./Button', () => ({
  Button: ({ children }: { children: unknown }) => children,
}));

import { api, getMealComposition, putMealComposition } from '../api/client';
import { db } from '../db/indexedDb';
import { syncQueue } from '../sync/SyncQueue';
import { compositionRoutePath } from '../sync/compositionOffline';
import { compositionScope, getBase, rememberBase } from '../sync/syncBase';
import { cacheTripDetail } from '../offline/tripDetailCache';
import type { CompositionItem, CompositionResponse } from '../api/client';

import { useMealCompositionModal } from './useMealCompositionModal';
import {
  composeCompositionResponse,
  loadCompositionSnapshot,
  rememberComposition,
  planCostOf,
} from './mealCompositionOffline';

const TRIP = 't1';
const MEAL = 'm1';

const COMPOSITION: CompositionResponse = {
  mealId: MEAL,
  dayDate: '2026-12-05',
  mealType: 'LUNCH',
  people: 4,
  baseServings: 2,
  recipeId: 'rec1',
  recipeName: 'Каша гречневая',
  items: [
    {
      ingredientId: '1', name: 'Гречка', unit: 'KG', packSize: null, pieceWeightG: null,
      kcalPer100g: 350, baseAmountPerServing: 0.2, derivedAmount: 0.4,
      effectiveAmount: 0.4, state: 'RECIPE', ratio: null, substitutedFrom: null, kcalTotal: 1400,
    },
  ],
  substitutions: [],
  totals: { kcal: 1400, weightGrams: 400, plannedCost: 100 },
};

const props = { tripId: TRIP, mealId: MEAL, isAdmin: true, onClose: () => {}, onSaved: () => {} };

describe('k388 — модалка состава без сети', () => {
  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.compositionCache.clear();
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue([] as never);
    // модалка отлеживает продукты и категории (не наш путь) — пустые списки
    vi.mocked(api.get).mockImplementation((async (path: string) => {
      if (path === '/product-categories') return [];
      return [];
    }) as never);
  });

  it('сервер не отвечает: показывает запомненный снимок вместо «Загрузка…» и помечает офлайн', async () => {
    await rememberComposition(TRIP, MEAL, COMPOSITION);
    // сервер молчит (fetch пойдёт по таймауту — подменяем сам вызов)
    let rejectLoad: (e: unknown) => void = () => {};
    vi.mocked(getMealComposition).mockImplementation(() => new Promise((_res, rej) => { rejectLoad = rej; }) as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    act(() => rejectLoad(new TypeError('Failed to fetch')));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.server?.items[0].name).toBe('Гречка');
    expect(result.current.offlineNotice?.text).toContain('Нет связи');
    expect(result.current.loadError).toBeNull();
  });

  it('ни снимка, ни сети: честная причина, а не пустая модалка', async () => {
    let rejectLoad: (e: unknown) => void = () => {};
    vi.mocked(getMealComposition).mockImplementation(() => new Promise((_res, rej) => { rejectLoad = rej; }) as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    act(() => rejectLoad(new TypeError('Failed to fetch')));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.server).toBeNull();
    expect(result.current.loadError).toContain('Нет связи');
  });

  it('сохранение без сети → тот же PUT-диф в очереди, ввод не потерян', async () => {
    vi.mocked(getMealComposition).mockResolvedValue(JSON.parse(JSON.stringify(COMPOSITION)) as never);
    vi.mocked(putMealComposition).mockRejectedValue(new TypeError('Failed to fetch'));

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    await waitFor(() => expect(result.current.server?.items.length).toBe(1));

    act(() => result.current.onQuantityChange(result.current.server!.items[0], '0.8'));
    expect(result.current.isDirty).toBe(true);

    await act(async () => { await result.current.save(); });

    const queued = (await syncQueue.getAll()).filter((i) => i.entityId === `${TRIP}/${MEAL}`);
    expect(queued).toHaveLength(1);
    expect(queued[0].payload).toEqual({
      items: [{ ingredientId: '1', state: 'SCALED', ratio: 2 }],
      substitutions: [],
    });
    // ввод перенесён в снимок: черновики сброшены, строка — 0.8 кг
    expect(result.current.isDirty).toBe(false);
    expect(result.current.queued).toBe(true);
    expect(result.current.server?.items[0].effectiveAmount).toBeCloseTo(0.8, 6);
    expect(result.current.saveProblem).toBeNull();
    // снимок запомнен в Dexie — следующий вход офлайн покажет его же
    expect((await loadCompositionSnapshot(TRIP, MEAL))?.items[0].effectiveAmount).toBeCloseTo(0.8, 6);
  });

  it('ошибка сервера (500) — не офлайн: показывем проблему, в очередь не пишем', async () => {
    vi.mocked(getMealComposition).mockResolvedValue(JSON.parse(JSON.stringify(COMPOSITION)) as never);
    vi.mocked(putMealComposition).mockRejectedValue(Object.assign(new Error('boom'), { status: 500, detail: 'boom' }));

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    await waitFor(() => expect(result.current.server?.items.length).toBe(1));
    act(() => result.current.onQuantityChange(result.current.server!.items[0], '0.8'));

    await act(async () => { await result.current.save(); });

    expect(result.current.saveProblem?.status).toBe(500);
    expect(await syncQueue.getAll()).toHaveLength(0);
    expect(result.current.isDirty).toBe(true); // правка осталась в модуле
  });

  it('адрес записи состава собирается без «%2F» (составной id не кодируется целиком)', async () => {
    expect(compositionRoutePath('t1', 'm 1')).toBe('/trips/t1/meals/m%201/composition');
  });
});

/**
 * k581 (05.12.2026): план-стоимость офлайн-снимка.
 *
 * k388 оставил план «последним серверным»: правка количества офлайн показывала
 * старое число без пометки. Прайсов похода в Dexie-снимке НЕТ (в снимке — только
 * ответ composition), поэтому: прайсы есть (локальный кэш бандла похода) —
 * пересчитываем по формуле сервера; нет — честная пометка «план с сервера».
 */
describe('k581 — план-стоимость: пересчёт по прайсам или честная пометка', () => {
  const PRICES = [
    { id: 'p1', ingredientId: '1', pricePerUnit: 250, currency: 'RUB', effectiveFrom: '2026-01-01' },
  ] as never;

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.compositionCache.clear();
    localStorage.removeItem('trip-detail-cache-v1:' + TRIP);
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation((async () => []) as never);
  });

  it('формула: количество × цена похода на дату дня приёма; без цены строки — covered=false', () => {
    const rows = [
      { ingredientId: '1', effectiveAmount: 0.4 },
      { ingredientId: '2', effectiveAmount: 0.5 },
    ] as never;
    const onlyOne = planCostOf(rows, PRICES, '2026-12-05');
    expect(onlyOne).toEqual({ plannedCost: 100, covered: false });
    const all = planCostOf([{ ingredientId: '1', effectiveAmount: 0.8 }] as never, PRICES, '2026-12-05');
    expect(all).toEqual({ plannedCost: 200, covered: true });
    // прайса «будущего» на дату дня ещё нет — цена не берётся
    expect(planCostOf([{ ingredientId: '1', effectiveAmount: 1 }] as never, PRICES, '2025-12-31').covered).toBe(false);
    // прайсов нет вовсе
    expect(planCostOf(rows, [], '2026-12-05').covered).toBe(false);
  });

  it('офлайн-правка без прайсов: план — серверный, но помечен «может быть устаревшим»', async () => {
    await rememberComposition(TRIP, MEAL, COMPOSITION);
    let rejectLoad: (e: unknown) => void = () => {};
    vi.mocked(getMealComposition).mockImplementation(() => new Promise((_res, rej) => { rejectLoad = rej; }) as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    act(() => rejectLoad(new TypeError('Failed to fetch')));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.onQuantityChange(result.current.server!.items[0], '0.8'));
    expect(result.current.liveTotals?.plannedCost).toBe(100); // серверное, не выдумано
    expect(result.current.liveTotals?.planUnknown).toBe(true);
    expect(result.current.planStale).toBe(true); // пометка у «план»
  });

  it('прайсы похода есть: план пересчитывается локально (0,8 кг × 250 ₽ = 200 ₽ ≠ 100 ₽ сервера)', async () => {
    cacheTripDetail(TRIP, { prices: PRICES } as never);
    await rememberComposition(TRIP, MEAL, COMPOSITION);
    let rejectLoad: (e: unknown) => void = () => {};
    vi.mocked(getMealComposition).mockImplementation(() => new Promise((_res, rej) => { rejectLoad = rej; }) as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    act(() => rejectLoad(new TypeError('Failed to fetch')));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.onQuantityChange(result.current.server!.items[0], '0.8'));
    // план пересчитан по прайсам похода (0,8 кг × 250 ₽), а не серверное 100
    expect(result.current.liveTotals?.plannedCost).toBe(200);
    expect(result.current.liveTotals?.planUnknown).toBe(false);
    // снимок из памяти (offlineNotice), но устаревшим план не помечен: он пересчитан
    expect(result.current.offlineNotice).not.toBeNull();
    expect(result.current.planStale).toBe(false);
  });

  it('онлайн: сервер ответил — план серверный, пересчёт по прайсам даёт то же число и пометки нет', async () => {
    cacheTripDetail(TRIP, { prices: PRICES } as never);
    vi.mocked(getMealComposition).mockResolvedValue(JSON.parse(JSON.stringify(COMPOSITION)) as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    await waitFor(() => expect(result.current.server?.items.length).toBe(1));

    expect(result.current.planStale).toBe(false);
    expect(result.current.liveTotals?.plannedCost).toBe(100); // 0,4 кг × 250 ₽ — как на сервере
    expect(result.current.server?.planUnknown).toBeUndefined();
  });
});

/**
 * k1651 (шаг 5, 11.12.2026): UI показывает то же, что уедет.
 *
 * Раньше `composeCompositionResponse` накладывал ВЕСЬ локальный снимок на
 * серверный ответ: позиция, удалённая на сервере, «воскресала» в UI, а правки
 * соседних ключей показывались не так, как их отправит реплей. Теперь — то же
 * слияние по ключам (`mergeComposition`), что и в реплее, а база фиксируется на
 * чистом ответе сервера.
 */
describe('k1651 — UI показывает то же, что уедет', () => {
  const row = (ingredientId: string, name: string, amount: number): CompositionItem => ({
    ingredientId, name, unit: 'KG', packSize: null, pieceWeightG: null,
    kcalPer100g: 100, baseAmountPerServing: amount, derivedAmount: amount,
    effectiveAmount: amount, state: 'RECIPE', ratio: null, substitutedFrom: null,
    kcalTotal: amount * 1000,
  });
  const BASE: CompositionResponse = {
    ...COMPOSITION,
    items: [row('1', 'Гречка', 0.4), row('2', 'Соль', 0.01)],
  };

  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.compositionCache.clear();
    await db.syncBase.clear();
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation((async () => []) as never);
  });

  it('слияние по ключам: серверное удаление не воскресает, моя правка и чужая добавка живы', async () => {
    await rememberBase(compositionScope(TRIP, MEAL), BASE);
    await rememberComposition(TRIP, MEAL, BASE);
    await syncQueue.enqueue({
      entityType: 'composition',
      entityId: `${TRIP}/${MEAL}`,
      action: 'update',
      payload: {
        items: [
          { ingredientId: '1', state: 'SCALED', ratio: 2 },
          { ingredientId: '2', state: 'RECIPE' },
        ],
        substitutions: [],
      },
    });
    // сервер сейчас: соль удалена, перец добавлен, гречка всё ещё 0,4
    const server: CompositionResponse = {
      ...COMPOSITION,
      items: [row('1', 'Гречка', 0.4), row('3', 'Перец', 5)],
    };

    const { response, merged } = await composeCompositionResponse(TRIP, MEAL, server);

    expect(merged).toBe(true);
    expect(response.items.map((i) => i.name)).toEqual(['Гречка', 'Перец']);
    expect(response.items[0].effectiveAmount).toBeCloseTo(0.8, 6); // моя правка ratio 2
    expect(response.items.some((i) => i.name === 'Соль')).toBe(false); // серверное удаление
  });

  it('чистый ответ сервера становится базой слияния для будущей правки', async () => {
    vi.mocked(getMealComposition).mockResolvedValue(JSON.parse(JSON.stringify(BASE)) as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    await waitFor(() => expect(result.current.server?.items.length).toBe(2));

    const base = await getBase(compositionScope(TRIP, MEAL));
    expect(base?.data).toMatchObject({ mealId: MEAL });
  });

  it('снимок грузился офлайн: после возврата сети сохранение идёт в очередь, прямого PUT нет', async () => {
    await rememberComposition(TRIP, MEAL, BASE);
    let rejectLoad: (e: unknown) => void = () => {};
    vi.mocked(getMealComposition).mockImplementation(() => new Promise((_res, rej) => { rejectLoad = rej; }) as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    act(() => rejectLoad(new TypeError('Failed to fetch')));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.offlineNotice).not.toBeNull();

    // сеть вернулась: прямой PUT теперь прошёл бы, но тело построено от устаревшего снимка
    vi.mocked(putMealComposition).mockResolvedValue(JSON.parse(JSON.stringify(BASE)) as never);
    act(() => result.current.onQuantityChange(result.current.server!.items[0], '0.8'));
    await act(async () => { await result.current.save(); });

    expect(putMealComposition).not.toHaveBeenCalled();
    expect(result.current.queued).toBe(true);
    const mine = (await syncQueue.getAll()).filter((i) => i.entityId === `${TRIP}/${MEAL}`);
    expect(mine).toHaveLength(1);
    // база зафиксирована первой правкой: снимок ДО правки
    expect(await getBase(compositionScope(TRIP, MEAL))).not.toBeNull();
  });

  it('есть недосланные правки: онлайн-сохранение тоже в очередь, тело — из слитого UI', async () => {
    await rememberBase(compositionScope(TRIP, MEAL), BASE);
    await syncQueue.enqueue({
      entityType: 'composition',
      entityId: `${TRIP}/${MEAL}`,
      action: 'update',
      payload: {
        items: [
          { ingredientId: '1', state: 'SCALED', ratio: 2 },
          { ingredientId: '2', state: 'RECIPE' },
        ],
        substitutions: [],
      },
    });
    // сервер: соль удалена, перец добавлен
    vi.mocked(getMealComposition).mockResolvedValue({
      ...COMPOSITION,
      items: [row('1', 'Гречка', 0.4), row('3', 'Перец', 5)],
    } as never);
    vi.mocked(putMealComposition).mockResolvedValue({} as never);

    const { result } = renderHook(() => useMealCompositionModal(props as never));
    await waitFor(() => expect(result.current.server?.items.length).toBe(2));
    // UI уже слитый: соли нет, перец есть
    expect(result.current.server!.items.map((i) => i.name)).toEqual(['Гречка', 'Перец']);

    act(() => result.current.onQuantityChange(result.current.server!.items[0], '0.9'));
    await act(async () => { await result.current.save(); });

    expect(putMealComposition).not.toHaveBeenCalled();
    const all = await syncQueue.getAll();
    const mine = all.filter((i) => i.entityId === `${TRIP}/${MEAL}`);
    const last = mine[mine.length - 1]!;
    const body = last.payload as { items: Array<{ ingredientId: string; state: string }> };
    // что вижу = что уедет: соль (2) не вернулась, перец (3) сохранён, гречка (1) моя
    expect(body.items.map((i) => i.ingredientId)).toEqual(['1', '3']);
    expect(body.items[0].state).toBe('SCALED');
  });
});
