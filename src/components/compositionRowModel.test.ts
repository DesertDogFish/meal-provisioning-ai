import { describe, expect, it } from 'vitest';

import { badgeOf, compositionTotals, effectiveAmountOf, fmtQty, ratioFromAmount } from './compositionRowModel';
import type { DraftRow } from './compositionRowModel';

/**
 * k1687: модель строки состава вынесена из useMealCompositionModal в чистый модуль —
 * здесь проверяется именно правило, без рендера хука. Тест держит поведение при переносе.
 */
const row = (over: Partial<DraftRow> = {}): DraftRow =>
  ({
    ingredientId: 'i1',
    state: 'RECIPE',
    effectiveAmount: 100,
    derivedAmount: 100,
    ratio: 1,
    ...over,
  }) as DraftRow;

describe('effectiveAmountOf: количество с учётом черновика', () => {
  it('без черновика — серверное количество', () => {
    expect(effectiveAmountOf(row())).toBe(100);
  });

  it('EXCLUDED и REMOVED дают 0, а не исходное', () => {
    expect(effectiveAmountOf(row({ draft: { state: 'EXCLUDED' } }))).toBe(0);
    expect(effectiveAmountOf(row({ draft: { state: 'REMOVED' } }))).toBe(0);
  });

  it('RECIPE возвращает количество из рецепта, а не серверное', () => {
    // Защита от регресса: «Сбросить» показывало серверное значение.
    const r = row({ effectiveAmount: 999, derivedAmount: 100, draft: { state: 'RECIPE' } });
    expect(effectiveAmountOf(r)).toBe(100);
  });

  it('SCALED берёт amount черновика', () => {
    expect(effectiveAmountOf(row({ draft: { state: 'SCALED', amount: 250 } }))).toBe(250);
  });

  it('EXTRA берёт extraAmount черновика', () => {
    expect(effectiveAmountOf(row({ draft: { state: 'EXTRA', extraAmount: 40 } }))).toBe(40);
  });
});

describe('badgeOf: бейдж состояния строки', () => {
  it('по умолчанию — «из рецепта»', () => {
    expect(badgeOf(row()).text).toBe('из рецепта');
  });

  it('исключённая строка — «исключено»', () => {
    expect(badgeOf(row({ draft: { state: 'EXCLUDED' } })).text).toBe('исключено');
  });

  it('изменённая строка — один бейдж «изменено», без множителя', () => {
    expect(badgeOf(row({ draft: { state: 'SCALED', amount: 200 } })).text).toBe('изменено');
  });

  it('добавленная строка — «добавлено · фикс. кол-во»', () => {
    expect(badgeOf(row({ draft: { state: 'EXTRA', extraAmount: 5 } })).text).toBe('добавлено · фикс. кол-во');
  });

  it('строка-замена показывает «замена», а не направление', () => {
    // В макете направление не печатается: «заменён → X» читалось наоборот.
    expect(badgeOf(row({ substitutedFrom: 'i0' })).text).toBe('замена');
  });
});

describe('compositionTotals: итог пересчитывается черновиком (k1676 п.6)', () => {
  const kg = (over: Partial<DraftRow> = {}) =>
    row({ unit: 'KG', effectiveAmount: 0.2, derivedAmount: 0.2, kcalPer100g: 350, ...over });

  it('базовая строка: ккал по весу и вес в граммах', () => {
    expect(compositionTotals([kg()])).toEqual({ kcal: 700, weightGrams: 200 });
  });

  it('исключение убирает строку из итога', () => {
    const before = compositionTotals([kg()]);
    const after = compositionTotals([kg({ draft: { state: 'EXCLUDED' } })]);
    expect(before.kcal).toBe(700);
    expect(after).toEqual({ kcal: 0, weightGrams: 0 });
  });

  it('замена (SCALED) меняет итог на новое количество', () => {
    expect(compositionTotals([kg({ draft: { state: 'SCALED', amount: 0.1 } })])).toEqual({ kcal: 350, weightGrams: 100 });
  });

  it('штучное: вес по pieceWeightG, ккал по нему же', () => {
    const pcs = row({ unit: 'PCS', effectiveAmount: 2, pieceWeightG: 30, kcalPer100g: 100 });
    expect(compositionTotals([pcs])).toEqual({ kcal: 60, weightGrams: 60 });
  });

  it('литры: ккал по 1000 г/л, но вес не добавляется', () => {
    const l = row({ unit: 'L', effectiveAmount: 0.5, kcalPer100g: 40 });
    expect(compositionTotals([l])).toEqual({ kcal: 200, weightGrams: 0 });
  });
});

describe('fmtQty: форматирование количества', () => {
  it('пустое значение — прочерк, а не 0', () => {
    expect(fmtQty(null)).toBe('—');
    expect(fmtQty(undefined)).toBe('—');
    expect(fmtQty(NaN)).toBe('—');
  });

  it('0 — это число, а не пусто', () => {
    expect(fmtQty(0)).toBe('0');
  });
});

describe('ratioFromAmount: коэффициент к количеству из рецепта', () => {
  it('считает долю и округляет до 4 знаков', () => {
    expect(ratioFromAmount(100, 250)).toBe(2.5);
    expect(ratioFromAmount(3, 1)).toBe(0.3333);
  });

  it('нулевое или пустое основание — коэффициент 1, а не деление на ноль', () => {
    expect(ratioFromAmount(0, 50)).toBe(1);
    expect(ratioFromAmount(null, 50)).toBe(1);
  });
});