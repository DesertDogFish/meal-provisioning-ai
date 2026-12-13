import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EXCLUDED_KEY, PRICES_KEY, STAGE_EVENT, SUBST_KEY, loadActualPrices, loadExcluded, loadSubstitutions,
  notify, saveActualPrice, saveRecipeSubstitutions, setExcluded,
} from './tripStagingLocal';

// k2209: ветки кэша цен/исключений/замен и событий этапа (было 75% строк).
describe('tripStagingLocal', () => {
  beforeEach(() => localStorage.clear());

  it('loadActualPrices: пусто и не-объект дают {}', () => {
    expect(loadActualPrices('t1')).toEqual({});
    localStorage.setItem(PRICES_KEY('t1'), JSON.stringify('nope'));
    expect(loadActualPrices('t1')).toEqual({});
  });

  it('loadActualPrices: битый JSON не роняет, отдаёт {}', () => {
    localStorage.setItem(PRICES_KEY('t1'), '{oops');
    expect(loadActualPrices('t1')).toEqual({});
  });

  it('saveActualPrice: пишет, снимает и шлёт событие prices', () => {
    const kinds: string[] = [];
    const handler = (e: Event) => kinds.push((e as CustomEvent).detail.kind);
    window.addEventListener(STAGE_EVENT, handler);
    saveActualPrice('t1', 'i1', { price: 10, total: 20 });
    expect(loadActualPrices('t1')).toEqual({ i1: { price: 10, total: 20 } });
    saveActualPrice('t1', 'i1', null);
    expect(loadActualPrices('t1')).toEqual({});
    window.removeEventListener(STAGE_EVENT, handler);
    expect(kinds).toEqual(['prices', 'prices']);
  });

  it('writeJson: недоступный localStorage (квота) не роняет', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => saveActualPrice('t2', 'i1', { price: 1, total: 1 })).not.toThrow();
    spy.mockRestore();
  });

  it('loadExcluded: только строки; не-массив - пустой набор', () => {
    expect(loadExcluded('t1')).toEqual(new Set());
    localStorage.setItem(EXCLUDED_KEY('t1'), JSON.stringify(['a', 1, 'b']));
    expect(loadExcluded('t1')).toEqual(new Set(['a', 'b']));
    localStorage.setItem(EXCLUDED_KEY('t1'), JSON.stringify({ x: 1 }));
    expect(loadExcluded('t1')).toEqual(new Set());
  });

  it('setExcluded: сохраняет набор и шлёт excluded', () => {
    const kinds: string[] = [];
    const handler = (e: Event) => kinds.push((e as CustomEvent).detail.kind);
    window.addEventListener(STAGE_EVENT, handler);
    setExcluded('t1', new Set(['a', 'b']));
    window.removeEventListener(STAGE_EVENT, handler);
    expect(loadExcluded('t1')).toEqual(new Set(['a', 'b']));
    expect(kinds).toEqual(['excluded']);
  });

  it('loadSubstitutions: массив как есть, не-массив - []', () => {
    const s = { recipeId: 'r1', fromIngredientId: 'a', toIngredientId: 'b', amountPerServing: 1, ratio: 2 };
    localStorage.setItem(SUBST_KEY('t1'), JSON.stringify([s]));
    expect(loadSubstitutions('t1')).toEqual([s]);
    localStorage.setItem(SUBST_KEY('t1'), JSON.stringify('nope'));
    expect(loadSubstitutions('t1')).toEqual([]);
  });

  it('saveRecipeSubstitutions: заменяет замены того же рецепта и шлёт subs', () => {
    const a = { recipeId: 'r1', fromIngredientId: 'a', toIngredientId: 'b', amountPerServing: 1, ratio: 1 };
    const b = { recipeId: 'r2', fromIngredientId: 'c', toIngredientId: 'd', amountPerServing: 1, ratio: 1 };
    saveRecipeSubstitutions('t1', 'r1', [a]);
    saveRecipeSubstitutions('t1', 'r1', [{ ...a, ratio: 3 }]);
    saveRecipeSubstitutions('t1', 'r2', [b]);
    const saved = loadSubstitutions('t1');
    expect(saved.filter((s) => s.recipeId === 'r1')).toHaveLength(1);
    expect(saved.filter((s) => s.recipeId === 'r1')[0].ratio).toBe(3);
    expect(saved.some((s) => s.recipeId === 'r2')).toBe(true);
  });

  it('notify: detail несёт tripId и kind', () => {
    let detail: unknown = null;
    const handler = (e: Event) => { detail = (e as CustomEvent).detail; };
    window.addEventListener(STAGE_EVENT, handler);
    notify('t9', 'qty');
    window.removeEventListener(STAGE_EVENT, handler);
    expect(detail).toEqual({ tripId: 't9', kind: 'qty' });
  });
});
