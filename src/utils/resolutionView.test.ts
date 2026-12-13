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
  amountLabel,
  amountSummary,
  autoLinkedItems,
  countResolution,
  createCandidates,
  dishCount,
  dishesLabel,
  dishSourcesLabel,
  groupByDish,
  isActionable,
  isToTaste,
  itemsForTab,
  MAX_VARIANTS,
  otherDishNames,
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

  it('связанные и отложенные не требуют работы, «по вкусу» — требует (k2457)', () => {
    expect(isActionable(base)).toBe(true);
    expect(isActionable({ ...base, status: 'RESOLVED' })).toBe(false);
    expect(isActionable({ ...base, status: 'DEFERRED' })).toBe(false);
    expect(isActionable({ ...base, status: 'SUGGESTED' })).toBe(true);
    // k2457: «по вкусу» не состояние: продукт есть, количество 0, связать надо.
    expect(isActionable({ ...base, toTaste: true })).toBe(true);
    expect(isActionable({ ...base, vagueness: 'TO_TASTE' })).toBe(true);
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
    expect(c).toEqual({
      active: 2, toTaste: 0, deferred: 1, resolved: 2, autoLinked: 0,
      auto: 0, waiting: 3, rejected: 0, linked: 2,
    });
    expect(c.active + c.toTaste + c.deferred + c.resolved).toBe(report.items.length);
    expect(c.auto + c.waiting + c.rejected + c.linked).toBe(report.items.length);
  });

  it('itemsForTab раскладывает карточки по вкладкам', () => {
    const report: ResolutionReport = {
      summary: { total: 6, resolved: 1, suggested: 0, unresolved: 3, percentResolved: 16 },
      items: [
        { ...base, nameNorm: 'a', status: 'RESOLVED' },
        { ...base, nameNorm: 'b', status: 'UNRESOLVED' },
        { ...base, nameNorm: 'c', status: 'UNRESOLVED', toTaste: true },
        { ...base, nameNorm: 'd', status: 'DEFERRED' },
        { ...base, nameNorm: 'e', status: 'REJECTED' },
        { ...base, nameNorm: 'f', status: 'AUTO_LINKED' },
      ],
    };
    // AUTO_LINKED тоже требует человека (подтверждение) — он в «активных»;
    // k2457: «по вкусу» (c) тоже активная работа, а не отдельное состояние.
    expect(itemsForTab(report, 'active').map((i) => i.nameNorm)).toEqual(['b', 'c', 'f']);
    expect(itemsForTab(report, 'taste').map((i) => i.nameNorm)).toEqual(['c']);
    expect(itemsForTab(report, 'deferred').map((i) => i.nameNorm)).toEqual(['d']);
    // k1697: четыре рабочих вкладки веба
    expect(itemsForTab(report, 'auto').map((i) => i.nameNorm)).toEqual(['f']);
    expect(itemsForTab(report, 'waiting').map((i) => i.nameNorm)).toEqual(['b', 'c', 'd']);
    expect(itemsForTab(report, 'rejected').map((i) => i.nameNorm)).toEqual(['e']);
    expect(itemsForTab(report, 'linked').map((i) => i.nameNorm)).toEqual(['a']);
    expect(itemsForTab(report, 'all')).toHaveLength(6);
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

describe('k2447 BUG-3: пара с одинаковым именем', () => {
  const stew: ResolutionItem = {
    ...base,
    nameNorm: 'тушенка говяжья',
    displayName: 'Тушенка говяжья 325 г',
    occurrences: [{
      recipeId: 'r9', recipeName: 'Азу по-походному', raw: 'Тушенка говяжья 325 г',
      amount: 0.5, unit: 'кг', mealCount: 1,
    }],
    status: 'SUGGESTED',
    suggestedUnit: 'PCS',
    similar: [{
      id: 'p44', name: 'Тушенка говяжья 325 г', unit: 'PCS', confidence: 0.78, grams: null,
    }],
  };

  it('одинаковое имя и та же единица - один продукт, пара не создаётся', () => {
    const same = {
      ...stew,
      occurrences: [{ ...stew.occurrences[0], unit: 'PCS' }],
    };
    expect(similarCandidates(same)).toEqual([]);
  });

  it('одинаковое имя, но другая единица - пара остаётся (единицу покажет подпись)', () => {
    const kept = similarCandidates(stew);
    expect(kept.map((c) => c.name)).toEqual(['Тушенка говяжья 325 г']);
    expect(kept[0].unit).toBe('PCS');
  });
});

describe('k2457: пачка блюд и количество', () => {
  const inDish = (recipeId: string, recipeName: string, amount: number | null, unit: string | null) => ({
    recipeId, recipeName, raw: 'x', amount, unit,
  });
  const item = (over: Partial<ResolutionItem>): ResolutionItem => ({ ...base, ...over });

  it('блюдо у названия считается по уникальным рецептам, а не по строкам состава', () => {
    const it1 = item({
      occurrences: [
        inDish('r1', 'Каша', 10, 'г'),
        inDish('r1', 'Каша', 5, 'г'),
        inDish('r2', 'Суп', 3, 'г'),
      ],
    });
    expect(dishCount(it1)).toBe(2);
    expect(otherDishNames(it1)).toEqual(['Суп']);
    expect(otherDishNames(item({ occurrences: [inDish('r1', 'Каша', 10, 'г')] }))).toEqual([]);
  });

  it('groupByDish: продукт живёт в карточке первого блюда, блюда по объёму работы', () => {
    const a = item({ nameNorm: 'a', displayName: 'А', usageCount: 1, occurrences: [inDish('r1', 'Каша', 10, 'г')] });
    const b = item({ nameNorm: 'b', displayName: 'Б', usageCount: 5, occurrences: [inDish('r1', 'Каша', 20, 'г'), inDish('r2', 'Суп', 1, 'г')] });
    const c = item({ nameNorm: 'c', displayName: 'В', usageCount: 2, occurrences: [inDish('r2', 'Суп', 2, 'г')] });
    const d = item({ nameNorm: 'd', displayName: 'Г', usageCount: 9, occurrences: [] });
    const groups = groupByDish([a, b, c, d]);
    // Каша и Суп по 2 продукта: первым идёт блюдо с большим числом строк? равны — по имени «Каша»
    expect(groups.map((g) => g.recipeName)).toEqual(['Каша', 'Суп', null]);
    expect(groups[0].items.map((i) => i.nameNorm)).toEqual(['b', 'a']); // по usageCount
    expect(groups[1].items.map((i) => i.nameNorm)).toEqual(['c']);
    expect(groups[2].items.map((i) => i.nameNorm)).toEqual(['d']);
  });

  it('groupByDish: больше продуктов в блюде — блюдо выше', () => {
    const one = item({ nameNorm: 'a', occurrences: [inDish('r1', 'Каша', 1, 'г')] });
    const two = item({ nameNorm: 'b', occurrences: [inDish('r2', 'Суп', 1, 'г')] });
    const three = item({ nameNorm: 'c', occurrences: [inDish('r2', 'Суп', 1, 'г')] });
    expect(groupByDish([one, two, three]).map((g) => g.recipeName)).toEqual(['Суп', 'Каша']);
  });

  it('amountLabel: количество из рецепта, «по вкусу» = 0, а не пропуск', () => {
    const it1 = item({ occurrences: [inDish('r1', 'Каша', 150, 'г')] });
    expect(amountLabel(it1.occurrences[0], it1)).toBe('150 г');
    // без единицы число всё равно показываем
    expect(amountLabel(inDish('r1', 'Каша', 0.5, null), item({}))).toBe('0,5');
    // k2457: «по вкусу» → 0, продукт присутствует
    const taste = item({ vagueness: 'TO_TASTE', occurrences: [inDish('r1', 'Каша', null, null)] });
    expect(amountLabel(taste.occurrences[0], taste)).toBe('0 · по вкусу');
    // без количества и без «по вкусу» — честный 0
    expect(amountLabel(inDish('r1', 'Каша', null, null), item({}))).toBe('0');
  });

  it('amountSummary: разные количества без повторов', () => {
    const it1 = item({
      occurrences: [inDish('r1', 'Каша', 150, 'г'), inDish('r2', 'Суп', 30, 'г')],
    });
    expect(amountSummary(it1)).toBe('150 г · 30 г');
    expect(amountSummary(item({
      occurrences: [inDish('r1', 'Каша', 10, 'г'), inDish('r1', 'Каша', 10, 'г')],
    }))).toBe('10 г');
  });

  it('dishSourcesLabel: «в N блюдах» и имена остальных блюд', () => {
    const it1 = item({
      occurrences: [inDish('r1', 'Каша', 150, 'г'), inDish('r2', 'Суп', 30, 'г')],
    });
    expect(dishSourcesLabel(it1)).toBe('в 2 блюдах: «Суп»');
    expect(dishSourcesLabel(item({ occurrences: [inDish('r1', 'Каша', 1, 'г')] }))).toBe('');
  });
});

