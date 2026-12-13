/// <reference types="vitest/globals" />
/**
 * k1614: строки мобильного «Разбора» (`resolutionRows.ts`).
 *
 * Держим то, что гейт паритета не видит: тексты подсказок дословно из макета и
 * состав табов (в мобильном макете их два — «ждут» и «решённые»).
 */
import { describe, it, expect } from 'vitest';

import type { ResolutionCounts, ResolutionItem } from '../../../types/resolution';

import { EMPTY_TEXT, MAX_LINK_OPTIONS, MAX_SEARCH_OPTIONS, doneItems, rankProducts, rowHint, rowResult, tabLabels, waitItems } from './resolutionRows';

const base: ResolutionItem = {
  nameNorm: 'масло топлёное',
  displayName: 'Масло топлёное',
  occurrences: [{ recipeId: 'r1', recipeName: 'Каша', raw: 'масло топлёное', amount: 10, unit: 'г' }],
  usageCount: 3,
  status: 'SUGGESTED',
  suggestedIngredientId: null,
  suggestedIngredientName: null,
  suggestedUnit: null,
  suggestedAmount: null,
  confidence: 0.8,
  vagueness: 'NONE',
  similar: [{ id: 12, name: 'Масло сливочное', unit: 'KG', confidence: 0.8, grams: null, isNew: false }],
};

describe('resolutionRows — тексты макета', () => {
  it('подсказка «ждут»: похоже на продукт из similar', () => {
    expect(rowHint(base)).toBe('похоже на «Масло сливочное»');
  });

  it('подсказка «ждут»: кандидатов нет → «нет однозначного совпадения»', () => {
    expect(rowHint({ ...base, similar: [] })).toBe('нет однозначного совпадения');
    // только предложение завести новый продукт (id=null, isNew) — не «похоже на»
    expect(rowHint({ ...base, similar: [{ id: null, name: 'Масло топлёное', unit: null, confidence: 0, grams: null, isNew: true }] }))
      .toBe('нет однозначного совпадения');
  });

  it('k2457: «по вкусу» не состояние — подсказка обычная, количество показывает строка', () => {
    // Кандидат есть → подсказка про совпадение, а не про «по вкусу».
    expect(rowHint({ ...base, vagueness: 'TO_TASTE' })).toBe('похоже на «Масло сливочное»');
    // Пусто → честное «нет совпадения»; отдельного состояния «по вкусу» нет.
    expect(rowHint({ ...base, vagueness: 'TO_TASTE', similar: [] })).toBe('нет однозначного совпадения');
  });

  it('итог решённой строки: с именем продукта и без него', () => {
    expect(rowResult({ ...base, status: 'RESOLVED', suggestedIngredientName: 'Масло сливочное' }))
      .toBe('связано с «Масло сливочное»');
    expect(rowResult({ ...base, status: 'RESOLVED', suggestedIngredientName: null })).toBe('связано');
  });

  it('подписи табов — число в тексте кнопки', () => {
    const counts: ResolutionCounts = {
      active: 90, toTaste: 2, deferred: 1, resolved: 169, autoLinked: 3,
      auto: 3, waiting: 93, rejected: 4, linked: 169,
    };
    expect(tabLabels(counts)).toEqual({ wait: 'Требуют решения · 96', done: 'Решённые · 173' });
  });

  it('пустые состояния — дословно из макета', () => {
    expect(EMPTY_TEXT.wait).toBe('Новых названий нет — всё разобрано.');
    expect(EMPTY_TEXT.done).toBe('Пока ничего не разобрано.');
  });
});

describe('resolutionRows — состав и порядок табов', () => {
  const items: ResolutionItem[] = [
    { ...base, nameNorm: 'a', displayName: 'А', usageCount: 1, status: 'SUGGESTED' },
    { ...base, nameNorm: 'b', displayName: 'Б', usageCount: 21, status: 'SUGGESTED' },
    { ...base, nameNorm: 'c', displayName: 'В', usageCount: 5, status: 'RESOLVED' },
    { ...base, nameNorm: 'd', displayName: 'Г', usageCount: 2, status: 'DEFERRED' },
    { ...base, nameNorm: 'e', displayName: 'Д', usageCount: 4, status: 'UNRESOLVED' },
    { ...base, nameNorm: 'f', displayName: 'Е', usageCount: 9, status: 'SUGGESTED', vagueness: 'TO_TASTE' },
    { ...base, nameNorm: 'g', displayName: 'Ж', usageCount: 7, status: 'REJECTED' },
  ];

  it('«ждут» — всё нерешённое (включая отложенное и «по вкусу»), по убыванию usageCount', () => {
    expect(waitItems(items).map((i) => i.nameNorm)).toEqual(['b', 'f', 'e', 'd', 'a']);
  });

  it('«решённые» — связано и отклонено', () => {
    expect(doneItems(items).map((i) => i.nameNorm)).toEqual(['g', 'c']);
  });

  it('k1697: подсказки и итог для отклонённого и предложенного автоматом', () => {
    expect(rowHint({ ...base, status: 'REJECTED' })).toBe('отклонено админом');
    expect(rowResult({ ...base, status: 'REJECTED' })).toBe('отклонено');
    expect(rowHint({ ...base, status: 'AUTO_LINKED', confidence: 0.97, suggestedIngredientName: 'Масло' }))
      .toBe('предложено: «Масло» · 97%');
  });
});

describe('resolutionRows — кандидаты листа «Связать»', () => {
  const products = [
    { id: 1, name: 'Молоко сухое цельное' },
    { id: 2, name: 'Молоко ультрапастеризованное 2,5% 1 л' },
    { id: 3, name: 'Говядина вырезка' },
    { id: 4, name: 'Соль' },
    { id: 5, name: 'Сахар-песок' },
  ];
  const ids = (list: Array<{ id: number }>): number[] => list.map((p) => p.id);

  it('без запроса — похожие на имя строки, а не первые по алфавиту', () => {
    // «Молоко ультрапастеризованное 2,5% 1 л»: молочные продукты выше «Соль»/«Сахар-песок»
    expect(ids(rankProducts(products, 'Молоко ультрапастеризованное 2,5% 1 л'))).toEqual([2, 1, 3, 4]);
    expect(rankProducts(products, 'Молоко ультрапастеризованное 2,5% 1 л').length).toBe(MAX_LINK_OPTIONS);
  });

  it('поиск — подстрока без учёта регистра и «ё/е», до 20 совпадений', () => {
    expect(ids(rankProducts(products, 'Молоко', 'молок'))).toEqual([1, 2]);
    expect(ids(rankProducts(products, 'Молоко', 'ГОВЯД'))).toEqual([3]);
    // ё→е: «Тушёнка» находится запросом «тушенка»
    expect(ids(rankProducts([{ id: 9, name: 'Тушёнка говяжья' }], 'Тушенка', 'тушенка'))).toEqual([9]);
    // найденных больше макетных 4 — не обрезаем до 4 (иначе «тушенка» теряла 5-ю)
    const many = Array.from({ length: 7 }, (_, i) => ({ id: 100 + i, name: `Тушенка ${i}` }));
    expect(rankProducts(many, 'Тушенка', 'тушенка').length).toBe(7);
    expect(rankProducts(Array.from({ length: 25 }, (_, i) => ({ id: i, name: `Тушенка ${i}` })), 'Тушенка', 'тушенка').length)
      .toBe(MAX_SEARCH_OPTIONS);
  });

  it('ничего не нашли — пустой список (в листе показывается подсказка)', () => {
    expect(rankProducts(products, 'Молоко', 'щщщ')).toEqual([]);
  });

  it('совсем нет похожих — первые N справочника (лист не пустой, как в макете)', () => {
    expect(ids(rankProducts(products, 'Укроп сушёный'))).toEqual([1, 2, 3, 4]);
  });
});

describe('k2447 BUG-3: подсказка не повторяет одинаковое имя', () => {
  it('одинаковое имя - показываем отличие единицей', () => {
    const item: ResolutionItem = {
      ...base,
      displayName: 'Тушенка говяжья 325 г',
      occurrences: [{ ...base.occurrences[0], unit: 'кг' }],
      similar: [{
        id: 44, name: 'Тушенка говяжья 325 г', unit: 'PCS', confidence: 0.9, grams: null, isNew: false,
      }],
    };
    expect(rowHint(item)).toBe('похоже на «Тушенка говяжья 325 г» · шт.');
  });

  it('одинаковое имя и единица - пары нет, честное «нет однозначного совпадения»', () => {
    const item: ResolutionItem = {
      ...base,
      displayName: 'Тушенка говяжья 325 г',
      suggestedUnit: 'PCS',
      occurrences: [{ ...base.occurrences[0], unit: 'PCS' }],
      similar: [{
        id: 44, name: 'Тушенка говяжья 325 г', unit: 'PCS', confidence: 0.9, grams: null, isNew: false,
      }],
    };
    expect(rowHint(item)).toBe('нет однозначного совпадения');
  });
});

describe('k2447 BUG-2: порядок «Решённых»', () => {
  const items: ResolutionItem[] = [
    { ...base, nameNorm: 'a', displayName: 'А', usageCount: 1, status: 'RESOLVED' },
    { ...base, nameNorm: 'b', displayName: 'Б', usageCount: 9, status: 'RESOLVED' },
    { ...base, nameNorm: 'c', displayName: 'В', usageCount: 2, status: 'REJECTED' },
  ];

  it('без recentFirst — по влиянию (usageCount)', () => {
    expect(doneItems(items).map((i) => i.nameNorm)).toEqual(['b', 'c', 'a']);
  });

  it('только что связанное поднимается наверх, остальное — прежним порядком', () => {
    expect(doneItems(items, ['a']).map((i) => i.nameNorm)).toEqual(['a', 'b', 'c']);
  });
});
