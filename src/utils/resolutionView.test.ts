/// <reference types="vitest/globals" />
/**
 * Чистая логика экрана «Разобрать» (src/utils/resolutionView.ts).
 *
 * Тесты держат правила, которые легко сломать рефакторингом карточки:
 * что считается «по вкусу», что попадает в какую вкладку, как считаются
 * граммы и сколько примеров написаний показывать.
 */
import { describe, it, expect } from 'vitest';

import type { ResolutionItem, ResolutionReport } from '../types/resolution';

import {
  autoLinkedItems,
  countResolution,
  createCandidates,
  dishesLabel,
  isActionable,
  isToTaste,
  itemsForTab,
  MAX_VARIANTS,
  outcomeForExactMatch,
  similarCandidates,
  totalGrams,
  totalMeals,
  variantsOf,
} from './resolutionView';

const base: ResolutionItem = {
  nameNorm: 'соль',
  displayName: 'Соль',
  variants: ['Соль'],
  occurrences: [
    { recipeId: 'r1', recipeName: 'Каша', raw: 'Соль', amount: 5, unit: 'г', mealCount: 2 },
    { recipeId: 'r2', recipeName: 'Суп', raw: 'соль', amount: 3, unit: 'г', mealCount: 1 },
  ],
  usageCount: 2,
  status: 'UNRESOLVED',
  suggestedIngredientId: null,
  suggestedIngredientName: null,
  suggestedUnit: null,
  suggestedAmount: null,
  confidence: 0,
  vagueness: 'NONE',
  similar: [],
};

describe('resolutionView — вкладки и статусы', () => {
  it('«по вкусу» — из флага карточки или из vagueness=TO_TASTE', () => {
    expect(isToTaste({ ...base, toTaste: true })).toBe(true);
    expect(isToTaste({ ...base, vagueness: 'TO_TASTE' })).toBe(true);
    // связанное название «по вкусу» не считается: оно уже решено
    expect(isToTaste({ ...base, vagueness: 'TO_TASTE', status: 'RESOLVED' })).toBe(false);
    expect(isToTaste(base)).toBe(false);
  });

  it('связанные и отложенные не требуют работы', () => {
    expect(isActionable(base)).toBe(true);
    expect(isActionable({ ...base, status: 'RESOLVED' })).toBe(false);
    expect(isActionable({ ...base, status: 'DEFERRED' })).toBe(false);
    expect(isActionable({ ...base, status: 'SUGGESTED' })).toBe(true);
    expect(isActionable({ ...base, toTaste: true })).toBe(false);
  });

  it('счётчики вкладок не пересекаются и покрывают все карточки', () => {
    const report: ResolutionReport = {
      summary: { total: 5, resolved: 2, suggested: 1, unresolved: 2, percentResolved: 40 },
      items: [
        { ...base, nameNorm: 'a', status: 'RESOLVED' },
        { ...base, nameNorm: 'b', status: 'RESOLVED' },
        { ...base, nameNorm: 'c', status: 'SUGGESTED' },
        { ...base, nameNorm: 'd', status: 'UNRESOLVED' },
        { ...base, nameNorm: 'e', status: 'DEFERRED' },
      ],
    };
    const c = countResolution(report);
    expect(c).toEqual({ active: 2, toTaste: 0, deferred: 1, resolved: 2, autoLinked: 2 });
    expect(c.active + c.toTaste + c.deferred + c.resolved).toBe(report.items.length);
  });

  it('itemsForTab раскладывает карточки по вкладкам', () => {
    const report: ResolutionReport = {
      summary: { total: 4, resolved: 1, suggested: 0, unresolved: 3, percentResolved: 25 },
      items: [
        { ...base, nameNorm: 'a', status: 'RESOLVED' },
        { ...base, nameNorm: 'b', status: 'UNRESOLVED' },
        { ...base, nameNorm: 'c', status: 'UNRESOLVED', toTaste: true },
        { ...base, nameNorm: 'd', status: 'DEFERRED' },
      ],
    };
    expect(itemsForTab(report, 'active').map((i) => i.nameNorm)).toEqual(['b']);
    expect(itemsForTab(report, 'taste').map((i) => i.nameNorm)).toEqual(['c']);
    expect(itemsForTab(report, 'deferred').map((i) => i.nameNorm)).toEqual(['d']);
    expect(itemsForTab(report, 'all')).toHaveLength(4);
    expect(itemsForTab(null, 'all')).toEqual([]);
  });

  it('autoLinkedItems — только связанные', () => {
    const report: ResolutionReport = {
      summary: { total: 1, resolved: 1, suggested: 0, unresolved: 0, percentResolved: 100 },
      items: [{ ...base, status: 'RESOLVED', suggestedIngredientId: 'p1', confidence: 1 }],
    };
    expect(autoLinkedItems(report)).toHaveLength(1);
    expect(autoLinkedItems(null)).toEqual([]);
  });

  it('outcomeForExactMatch не применяет связанное повторно и не трогает похожее', () => {
    expect(outcomeForExactMatch({ ...base, status: 'RESOLVED', suggestedIngredientId: 'p1' }).action)
      .toBe('AUTO_EXACT');
    expect(outcomeForExactMatch({ ...base, status: 'SUGGESTED', suggestedIngredientId: 'p2' }).action)
      .toBe('VIEW');
    expect(outcomeForExactMatch(base).action).toBe('VIEW');
    expect(outcomeForExactMatch(base).ingredientId).toBeNull();
  });
});

describe('resolutionView — цифры карточки', () => {
  it('totalGrams пересчитывает кг и учитывает повторы приёмов', () => {
    const it1: ResolutionItem = {
      ...base,
      occurrences: [
        { recipeId: 'r1', recipeName: 'A', raw: 'x', amount: 1.5, unit: 'кг', mealCount: 2 }, // 3000
        { recipeId: 'r2', recipeName: 'B', raw: 'x', amount: 200, unit: 'г', mealCount: 1 }, // 200
        { recipeId: 'r3', recipeName: 'C', raw: 'x', amount: 2, unit: 'шт', mealCount: 5 }, // не пересчитать
      ],
    };
    expect(totalGrams(it1)).toBe(3200);
  });

  it('totalGrams не врёт числом: без количества — 0', () => {
    const it1: ResolutionItem = {
      ...base,
      occurrences: [{ recipeId: 'r1', recipeName: 'A', raw: 'соль по вкусу', amount: null, unit: null }],
    };
    expect(totalGrams(it1)).toBe(0);
  });

  it('totalMeals суммирует приёмы, без mealCount считает по одному', () => {
    const it1: ResolutionItem = {
      ...base,
      occurrences: [
        { recipeId: 'r1', recipeName: 'A', raw: 'x', amount: 1, unit: 'г', mealCount: 3 },
        { recipeId: 'r2', recipeName: 'B', raw: 'x', amount: 1, unit: 'г' },
      ],
    };
    expect(totalMeals(it1)).toBe(4);
  });

  it('variantsOf убирает дубли без учёта регистра и режет до 5', () => {
    const it1: ResolutionItem = {
      ...base,
      variants: ['Соль', 'соль', 'СОЛЬ', 'соль поваренная', 'соль морская', 'соль йодированная', 'соль мелкая'],
    };
    const v = variantsOf(it1);
    expect(v).toHaveLength(MAX_VARIANTS);
    // дубль по регистру схлопнулся в один
    expect(v.filter((x) => x.toLowerCase() === 'соль')).toHaveLength(1);
  });

  it('variantsOf берёт написания из occurrences, если variants нет, и схлопывает регистр', () => {
    // в occurrences «Соль» и «соль» — это одно название, показать его дважды = шум
    expect(variantsOf({ ...base, variants: undefined })).toEqual(['Соль']);
    // при равной частоте порядок алфавитный (по-русски) — стабильный, а не «как легло»
    expect(variantsOf({ ...base, variants: [], occurrences: [
      { recipeId: 'r1', recipeName: 'A', raw: 'Соль поваренная', amount: 1, unit: 'г' },
      { recipeId: 'r2', recipeName: 'B', raw: 'соль морская', amount: 1, unit: 'г' },
    ] })).toEqual(['соль морская', 'Соль поваренная']);
  });

  it('dishesLabel — падежи', () => {
    expect(dishesLabel(1)).toBe('в 1 блюде');
    expect(dishesLabel(2)).toBe('в 2 блюдах');
    expect(dishesLabel(21)).toBe('в 21 блюде');
    expect(dishesLabel(11)).toBe('в 11 блюдах');
  });

  it('similarCandidates отбрасывает предложение «создать», createCandidates — оставляет', () => {
    const it1: ResolutionItem = {
      ...base,
      similar: [
        { id: 'p1', name: 'Соль поваренная', unit: 'KG', confidence: 0.8, grams: null },
        { id: null, name: 'соль', unit: null, confidence: 0, grams: null, isNew: true },
      ],
    };
    expect(similarCandidates(it1).map((c) => c.id)).toEqual(['p1']);
    expect(createCandidates(it1)).toHaveLength(1);
  });
});
