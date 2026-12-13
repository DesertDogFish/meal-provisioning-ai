import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }));

import { api } from '../api/client';
import { saveActualPrice } from '../utils/tripStagingLocal';

import {
  affectedResetNamesFor, buildBaseFromRows, buildPutBody, createRowActions, deriveRows, liveTotalsOf, resolveFreeRowsFor,
  type ExtraRow,
} from './mealCompositionModel';
import type { DraftRow, RowDraft } from './compositionRowModel';

const row = (over: Partial<DraftRow> = {}): DraftRow => ({
  ingredientId: '1', name: 'Мука', unit: 'KG', packSize: null, pieceWeightG: null, kcalPer100g: null,
  baseAmountPerServing: null, derivedAmount: null, effectiveAmount: 1, state: 'RECIPE', ratio: null,
  substitutedFrom: null, kcalTotal: 0, ...over,
} as DraftRow);

const server = (items: unknown[], substitutions: unknown[] = []) => ({
  mealId: 'm1', dayDate: '2026-12-13', mealType: 'LUNCH', people: 1, baseServings: 1,
  recipeId: '', recipeName: '', items, substitutions, totals: { kcal: 0, weightGrams: 0, plannedCost: 42 },
} as never);

describe('buildPutBody', () => {
  it('черновики по состояниям: REMOVED пропущен, остальные дают свои items', () => {
    const body = buildPutBody({
      rows: [
        row({ ingredientId: '1', draft: { state: 'REMOVED' } as RowDraft }),
        row({ ingredientId: '2', draft: { state: 'EXCLUDED' } as RowDraft }),
        row({ ingredientId: '3', draft: { state: 'EXTRA', extraAmount: 5 } as RowDraft }),
        row({ ingredientId: '4', draft: { state: 'RECIPE' } as RowDraft }),
        row({ ingredientId: '5', draft: { state: 'SCALED', amount: 2 } as RowDraft, derivedAmount: 1 }),
      ],
      server: null, removedSubs: [], substitutes: [], idMap: new Map(),
    });
    expect(body.items).toEqual([
      { ingredientId: '2', state: 'EXCLUDED' },
      { ingredientId: '3', state: 'EXTRA', amount: 5 },
      { ingredientId: '4', state: 'RECIPE' },
      { ingredientId: '5', state: 'SCALED', ratio: 2 },
    ]);
  });

  it('без черновика берётся состояние строки; idMap переназначает id', () => {
    const body = buildPutBody({
      rows: [
        row({ ingredientId: '1', state: 'SCALED', ratio: 3 }),
        row({ ingredientId: '2', state: 'EXTRA', effectiveAmount: 7 }),
        row({ ingredientId: '3', state: 'EXCLUDED' }),
        row({ ingredientId: '4' }),
      ],
      server: null, removedSubs: [], substitutes: [], idMap: new Map([['2', '99']]),
    });
    expect(body.items).toEqual([
      { ingredientId: '1', state: 'SCALED', ratio: 3 },
      { ingredientId: '99', state: 'EXTRA', amount: 7 },
      { ingredientId: '3', state: 'EXCLUDED' },
      { ingredientId: '4', state: 'RECIPE' },
    ]);
  });

  it('замены: снятые и перекрытые серверные отброшены, черновые добавлены', () => {
    const body = buildPutBody({
      rows: [],
      server: server([], [
        { fromIngredientId: 1, toIngredientId: 10, ratio: 2 },
        { fromIngredientId: 2, toIngredientId: 20 },
        { fromIngredientId: 3, toIngredientId: 30 },
      ]) as never,
      removedSubs: ['1'],
      substitutes: [{ fromIngredientId: '2', toIngredientId: '21', ratio: 0.5 }],
      idMap: new Map(),
    });
    expect(body.substitutions).toEqual([
      { fromIngredientId: '3', toIngredientId: '30', ratio: undefined },
      { fromIngredientId: '2', toIngredientId: '21', ratio: 0.5 },
    ]);
  });
});

describe('buildBaseFromRows', () =>
  it('отбрасывает REMOVED-черновики и держит mealId', () => {
    const res = buildBaseFromRows('m7', [
      row({ ingredientId: '1' }),
      row({ ingredientId: '2', draft: { state: 'REMOVED' } as RowDraft }),
    ]);
    expect(res.mealId).toBe('m7');
    expect(res.items.map((i) => i.ingredientId)).toEqual(['1']);
    expect(res.totals).toEqual({ kcal: 0, weightGrams: 0, plannedCost: 0 });
  }));

describe('deriveRows', () => {
  it('убирает заменённые исходники и REMOVED-черновики, добавляет лишние без дублей', () => {
    const rows = deriveRows({
      server: server([
        { ingredientId: 1, name: 'A', state: 'RECIPE', effectiveAmount: 1, unit: 'KG' },
        { ingredientId: 2, name: 'B', state: 'RECIPE', effectiveAmount: 1, unit: 'KG' },
        { ingredientId: 3, name: 'C', state: 'RECIPE', effectiveAmount: 1, unit: 'KG' },
      ], [{ fromIngredientId: 1, toIngredientId: 9 }]) as never,
      drafts: { '2': { state: 'REMOVED' } as RowDraft, '3': { state: 'SCALED', amount: 2 } as RowDraft },
      extraRows: [
        { ingredientId: 'x', name: 'X', unit: 'PCS', amount: 2 },
        { ingredientId: '3', name: 'C дубль', unit: 'KG', amount: 1 },
      ],
      substitutes: [],
      removedSubs: [],
    });
    expect(rows.map((r) => String(r.ingredientId))).toEqual(['3', 'x']);
    expect(rows[0].draft?.state).toBe('SCALED');
    expect(rows[1].draft).toEqual({ state: 'EXTRA', extraAmount: 2, unit: 'PCS' });
  });

  it('снятая замена возвращает исходную строку в список', () => {
    const rows = deriveRows({
      server: server([{ ingredientId: 1, name: 'A', state: 'RECIPE', effectiveAmount: 1, unit: 'KG' }], [{ fromIngredientId: 1, toIngredientId: 9 }]) as never,
      drafts: {}, extraRows: [], substitutes: [], removedSubs: ['1'],
    });
    expect(rows.map((r) => String(r.ingredientId))).toEqual(['1']);
  });
});

describe('liveTotalsOf', () => {
  it('без сервера - null', () => {
    expect(liveTotalsOf({ server: null, rows: [], prices: [] })).toBeNull();
  });

  it('без прайсов план серверный и помечен как неизвестный', () => {
    const t = liveTotalsOf({ server: server([]) as never, rows: [], prices: [] });
    expect(t).toEqual({ kcal: 0, weightGrams: 0, planUnknown: true, plannedCost: 42 });
  });
});

describe('affectedResetNamesFor', () => {
  beforeEach(() => localStorage.clear());

  it('без затронутых id - пусто', () => {
    expect(affectedResetNamesFor({ drafts: {}, substitutes: [], tripId: 't1', server: null, extraRows: [] })).toEqual([]);
  });

  it('id без сохранённых отметок/цен не попадает в список', () => {
    expect(affectedResetNamesFor({
      drafts: { '1': { state: 'EXCLUDED' } as RowDraft }, substitutes: [], tripId: 't1',
      server: server([{ ingredientId: 1, name: 'Мука' }]) as never, extraRows: [],
    })).toEqual([]);
  });

  it('затронутый id с ценой называется по серверу, затем по лишним, затем #id', () => {
    saveActualPrice('t1', '1', { price: 10, total: 10 });
    saveActualPrice('t1', '2', { price: 10, total: 10 });
    saveActualPrice('t1', '3', { price: 10, total: 10 });
    const names = affectedResetNamesFor({
      drafts: { '1': { state: 'SCALED' } as RowDraft, '2': { state: 'EXTRA' } as RowDraft, '3': { state: 'REMOVED' } as RowDraft },
      substitutes: [{ fromIngredientId: '4' }],
      tripId: 't1',
      server: server([{ ingredientId: 1, name: 'Мука' }]) as never,
      extraRows: [{ ingredientId: '2', name: 'Сахар' }],
    });
    expect(names.sort()).toEqual(['#3', 'Мука', 'Сахар'].sort());
  });
});

describe('resolveFreeRowsFor', () => {
  const get = vi.mocked(api.get);
  const post = vi.mocked(api.post);
  beforeEach(() => { get.mockReset(); post.mockReset(); });
  const free = (over: Partial<ExtraRow> = {}): ExtraRow => ({ ingredientId: 'free-1', name: 'Новинка', unit: 'KG', amount: 1, ...over });

  it('нет свободных строк - пустая карта, без запросов', async () => {
    const map = await resolveFreeRowsFor({ extraRows: [{ ingredientId: '5', name: 'A', unit: 'KG' }], isAdmin: false, categories: [], setSaveProblem: vi.fn() });
    expect(map?.size).toBe(0);
    expect(get).not.toHaveBeenCalled();
  });

  it('не админ - null и проблема 400', async () => {
    const setSaveProblem = vi.fn();
    const map = await resolveFreeRowsFor({ extraRows: [free()], isAdmin: false, categories: [], setSaveProblem });
    expect(map).toBeNull();
    expect(setSaveProblem.mock.calls[0][0]).toMatchObject({ status: 400 });
  });

  it('дубль с той же единицей - id из справочника', async () => {
    get.mockResolvedValue({ duplicate: true, existingId: 77, sameUnit: true });
    const map = await resolveFreeRowsFor({ extraRows: [free()], isAdmin: true, categories: [], setSaveProblem: vi.fn() });
    expect(map?.get('free-1')).toBe('77');
    expect(post).not.toHaveBeenCalled();
  });

  it('дубль с другой единицей - null и проблема 409', async () => {
    get.mockResolvedValue({ duplicate: true, existingId: 77, sameUnit: false });
    const setSaveProblem = vi.fn();
    const map = await resolveFreeRowsFor({ extraRows: [free()], isAdmin: true, categories: [], setSaveProblem });
    expect(map).toBeNull();
    expect(setSaveProblem.mock.calls[0][0]).toMatchObject({ status: 409 });
  });

  it('нет категории - null и проблема 400', async () => {
    get.mockResolvedValue({ duplicate: false });
    const setSaveProblem = vi.fn();
    const map = await resolveFreeRowsFor({ extraRows: [free()], isAdmin: true, categories: [], setSaveProblem });
    expect(map).toBeNull();
    expect(setSaveProblem.mock.calls[0][0]).toMatchObject({ status: 400 });
  });

  it('созданный продукт попадает в карту', async () => {
    get.mockResolvedValue({ duplicate: false });
    post.mockResolvedValue({ id: 88 });
    const map = await resolveFreeRowsFor({ extraRows: [free({ categoryId: '3' })], isAdmin: true, categories: [], setSaveProblem: vi.fn() });
    expect(map?.get('free-1')).toBe('88');
  });

  it('ошибка api - null и проблема со статусом из ошибки', async () => {
    get.mockRejectedValue({ status: 503, detail: 'нет сервера' });
    const setSaveProblem = vi.fn();
    const map = await resolveFreeRowsFor({ extraRows: [free()], isAdmin: true, categories: [{ id: '1', name: 'К' }], setSaveProblem });
    expect(map).toBeNull();
    expect(setSaveProblem.mock.calls[0][0]).toMatchObject({ status: 503 });
  });
});

describe('createRowActions', () => {
  const setup = (extra: ExtraRow[] = []) => {
    let drafts: Record<string, RowDraft> = {};
    let extraRows = extra;
    const actions = createRowActions({
      drafts: {}, extraRows,
      setDrafts: (v) => { drafts = typeof v === 'function' ? v(drafts) : v; },
      setExtraRows: (v) => { extraRows = typeof v === 'function' ? v(extraRows) : v; },
      parseAmount: (raw) => (raw === '' ? null : Number(raw)),
    });
    return { actions, drafts: () => drafts, extras: () => extraRows };
  };

  it('setDraft: сливает с существующим и удаляет по null', () => {
    const { actions, drafts } = setup();
    actions.setDraft('1', { state: 'SCALED', amount: 2 });
    actions.setDraft('1', { amount: 3 });
    expect(drafts()['1']).toMatchObject({ state: 'SCALED', amount: 3 });
    actions.setDraft('1', null);
    expect(drafts()['1']).toBeUndefined();
  });

  it('onQuantityChange: пусто/отрицательное - без изменений', () => {
    const { actions, drafts } = setup();
    actions.onQuantityChange(row(), '');
    actions.onQuantityChange(row(), '-1');
    expect(drafts()).toEqual({});
  });

  it('onQuantityChange: 0 - исключение, иначе масштаб', () => {
    const { actions, drafts } = setup();
    actions.onQuantityChange(row({ unit: 'PCS' }), '0');
    expect(drafts()['1']).toMatchObject({ state: 'EXCLUDED' });
    actions.onQuantityChange(row({ unit: 'PCS' }), '4');
    expect(drafts()['1']).toMatchObject({ state: 'SCALED', amount: 4, unit: 'PCS' });
  });

  it('onQuantityChange: EXTRA правит серверную лишнюю строку или черновик', () => {
    const { actions, extras, drafts } = setup([{ ingredientId: '1', name: 'X', unit: 'KG', amount: 1 }]);
    actions.onQuantityChange(row({ state: 'EXTRA' }), '5');
    expect(extras()[0].amount).toBe(5);
    actions.onQuantityChange(row({ ingredientId: '2', state: 'EXTRA' }), '7');
    expect(drafts()['2']).toMatchObject({ state: 'EXTRA', extraAmount: 7 });
  });

  it('toggleExclude: исключает и возвращает в рецепт явным RECIPE', () => {
    const { actions, drafts } = setup();
    actions.toggleExclude(row());
    expect(drafts()['1']).toMatchObject({ state: 'EXCLUDED' });
    actions.toggleExclude(row({ state: 'EXCLUDED' }));
    expect(drafts()['1']).toMatchObject({ state: 'RECIPE' });
  });

  it('resetRow: рецептную строку сбрасывает в null, прочую - в RECIPE', () => {
    const { actions, drafts } = setup();
    actions.setDraft('1', { state: 'SCALED', amount: 3 });
    actions.resetRow(row({ ingredientId: '1', state: 'RECIPE' }));
    expect(drafts()['1']).toBeUndefined();
    actions.resetRow(row({ ingredientId: '2', state: 'EXCLUDED' }));
    expect(drafts()['2']).toMatchObject({ state: 'RECIPE' });
  });

  it('removeExtra: черновую строку убирает из черновиков, серверную помечает REMOVED', () => {
    const { actions, drafts, extras } = setup([{ ingredientId: '1', name: 'X', unit: 'KG', amount: 1 }]);
    actions.removeExtra(row({ ingredientId: '1' }));
    expect(extras()).toEqual([]);
    expect(drafts()['1']).toBeUndefined();
    actions.removeExtra(row({ ingredientId: '2' }));
    expect(drafts()['2']).toMatchObject({ state: 'REMOVED' });
  });
});
