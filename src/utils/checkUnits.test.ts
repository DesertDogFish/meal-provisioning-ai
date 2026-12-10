import { describe, it, expect } from 'vitest';

import { unitOptions, defaultUnit, convertToBase, isActualLessThanNeeded, neededAsActual, toProductUnit } from './checkUnits';

describe('checkUnits (Fix-6, п.8) — свободные единицы факта', () => {
  // BL-10: «плотность ≈ 1» — весовым продуктам доступен объём и наоборот,
  // штучным/фасовочным объём считается через piece_weight_g (как мл).
  it('опции единиц: KG → г/кг + мл/л; L → мл/л + г/кг; PCS/PACK → + мл/л при весе', () => {
    expect(unitOptions('KG')).toEqual(['г', 'кг', 'мл', 'л']);
    expect(unitOptions('L')).toEqual(['мл', 'л', 'г', 'кг']);
    expect(unitOptions('PCS')).toEqual(['шт']);
    expect(unitOptions('PCS', 25)).toEqual(['шт', 'г', 'кг', 'мл', 'л']);
    expect(unitOptions('PACK', 600)).toEqual(['уп', 'г', 'кг', 'мл', 'л']);
    // без веса штуки объём не предлагаем — пересчитать нечем
    expect(unitOptions('PACK')).toEqual(['уп']);
    expect(unitOptions('PCS', 0)).toEqual(['шт']);
  });

  it('defaultUnit — учётная единица продукта', () => {
    expect(defaultUnit('KG')).toBe('кг');
    expect(defaultUnit('L')).toBe('л');
    expect(defaultUnit('PCS')).toBe('шт');
    expect(defaultUnit('PACK')).toBe('уп');
  });

  it('convertToBase: майонез «2 шт» при учете в PCS → 2; «300 г» для PCS весом 25 г → 12 шт', () => {
    expect(convertToBase({ amount: 2, unit: 'шт' }, 'PCS', 25)).toBe(2);
    expect(convertToBase({ amount: 300, unit: 'г' }, 'PCS', 25)).toBeCloseTo(12);
  });

  it('convertToBase: картошка в кг — «2 кг» → 2, «500 г» → 0.5', () => {
    expect(convertToBase({ amount: 2, unit: 'кг' }, 'KG')).toBe(2);
    expect(convertToBase({ amount: 500, unit: 'г' }, 'KG')).toBeCloseTo(0.5);
  });

  it('convertToBase: несопоставимое (шт без веса для кг) → null', () => {
    expect(convertToBase({ amount: 3, unit: 'шт' }, 'KG', null)).toBeNull();
    expect(convertToBase(null, 'KG')).toBeNull();
  });

  // BL-10: плотность ≈ 1 — объём и вес взаимозаменяемы (1 мл ≈ 1 г, 1 л ≈ 1 кг)
  it('convertToBase: «плотность ≈ 1» — г↔мл, кг↔л', () => {
    expect(convertToBase({ amount: 300, unit: 'г' }, 'L')).toBeCloseTo(0.3);
    expect(convertToBase({ amount: 300, unit: 'мл' }, 'KG')).toBeCloseTo(0.3);
    expect(convertToBase({ amount: 1, unit: 'кг' }, 'L')).toBe(1);
    expect(convertToBase({ amount: 2, unit: 'л' }, 'KG')).toBe(2);
    expect(convertToBase({ amount: 500, unit: 'мл' }, 'L')).toBeCloseTo(0.5);
  });

  it('convertToBase: мл/л → штуки через вес штуки (piece_weight_g как мл)', () => {
    expect(convertToBase({ amount: 100, unit: 'мл' }, 'PCS', 25)).toBeCloseTo(4);
    expect(convertToBase({ amount: 1, unit: 'л' }, 'PACK', 250)).toBeCloseTo(4);
    // без веса штуки объём в штуки не переводится
    expect(convertToBase({ amount: 1, unit: 'л' }, 'PCS', null)).toBeNull();
  });

  it('isActualLessThanNeeded: «взяли 0,5 л» для продукта в кг — сравнимо', () => {
    expect(isActualLessThanNeeded({ amount: 0.5, unit: 'л' }, 0.64, 'KG')).toBe(true);
    expect(isActualLessThanNeeded({ amount: 900, unit: 'мл' }, 0.64, 'KG')).toBe(false);
  });

  it('isActualLessThanNeeded: подсветка «куплено меньше»', () => {
    expect(isActualLessThanNeeded({ amount: 500, unit: 'г' }, 0.64, 'KG')).toBe(true);
    expect(isActualLessThanNeeded({ amount: 700, unit: 'г' }, 0.64, 'KG')).toBe(false);
    expect(isActualLessThanNeeded({ amount: 3, unit: 'шт' }, 5, 'KG', null)).toBeNull();
  });
});

describe('neededAsActual (Fix-7 п.22) — префил «Взяли» ожидаемым количеством', () => {
  it('KG: <1 → граммы, ≥1 → килограммы', () => {
    expect(neededAsActual(0.072, 'KG')).toEqual({ amount: 72, unit: 'г' });
    expect(neededAsActual(1.5, 'KG')).toEqual({ amount: 1.5, unit: 'кг' });
  });

  it('L: <1 → мл, ≥1 → л; PCS → шт; PACK → уп', () => {
    expect(neededAsActual(0.3, 'L')).toEqual({ amount: 300, unit: 'мл' });
    expect(neededAsActual(2, 'L')).toEqual({ amount: 2, unit: 'л' });
    expect(neededAsActual(8, 'PCS')).toEqual({ amount: 8, unit: 'шт' });
    expect(neededAsActual(3, 'PACK')).toEqual({ amount: 3, unit: 'уп' });
  });

  it('0/null/отрицательные → null (нечем предзаполнять)', () => {
    expect(neededAsActual(0, 'KG')).toBeNull();
    expect(neededAsActual(null, 'KG')).toBeNull();
    expect(neededAsActual(-1, 'KG')).toBeNull();
  });

  it('float-мусор округляется до 3 знаков', () => {
    expect(neededAsActual(0.07200000000001, 'KG')!.amount).toBe(72);
    expect(neededAsActual(165.50240000000002, 'KG')!.amount).toBe(165.502);
  });

  it('префил сопоставим с «нужно» — не подсвечивается как «взяли меньше»', () => {
    const prefill = neededAsActual(0.072, 'KG');
    expect(isActualLessThanNeeded(prefill, 0.072, 'KG')).toBe(false);
  });
});

/**
 * k1651 (P1, ревью офлайн-экранов): в ② единицу можно переключить (кг↔г), но
 * сервер и view работают в учётной единице продукта. Иначе «200 г» уходило как
 * 200 кг и «Итог» раздувался до сотен тысяч рублей.
 */
describe('toProductUnit — единицы ② в учётную единицу продукта', () => {
  it('200 г → 0,2 кг', () => {
    expect(toProductUnit(200, 'г', 'KG')).toBe(0.2);
  });

  it('0,08 кг → 0,08 кг; 0,5 кг → 0,5 л (плотность ≈1)', () => {
    expect(toProductUnit(0.08, 'кг', 'KG')).toBe(0.08);
    expect(toProductUnit(0.5, 'кг', 'L')).toBe(0.5);
  });

  it('объём: 250 мл → 0,25 л', () => {
    expect(toProductUnit(250, 'мл', 'L')).toBe(0.25);
  });

  it('несовместимые единицы → null (не сохраняем мусор)', () => {
    expect(toProductUnit(3, 'шт', 'KG')).toBeNull();
  });

  it('округляет до 0,001 без float-хвостов', () => {
    expect(toProductUnit(1, 'г', 'KG')).toBe(0.001);
    expect(toProductUnit(300, 'г', 'KG')).toBe(0.3);
  });
});
