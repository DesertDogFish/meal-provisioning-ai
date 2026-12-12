import { describe, expect, it } from 'vitest';

import { aggregateShopping } from './weeklyShopping';

const RECIPES = [
  { id: 'r1', ingredients: [
    { name: 'Картофель', amount: 0.5, unit: 'кг' },
    { name: 'Соль', amount: 5, unit: 'г' },
  ] },
  { id: 'r2', ingredients: [
    { name: 'картофель ', amount: 0.25, unit: 'кг' },
    { name: 'Соль', amount: 10, unit: 'г' },
    { name: 'Яйцо', amount: 2, unit: 'шт' },
  ] },
];

describe('aggregateShopping', () => {
  it('складывает одинаковые название+единица', () => {
    const lines = aggregateShopping(['r1', 'r2'], RECIPES);
    expect(lines.find((l) => l.name === 'Картофель' && l.unit === 'кг')?.amount).toBe(0.75);
    expect(lines.find((l) => l.name === 'Соль' && l.unit === 'г')?.amount).toBe(15);
  });

  it('одно название в разных единицах - отдельные строки', () => {
    const recipes = [{ id: 'r', ingredients: [{ name: 'Молоко', amount: 0.5, unit: 'л' }, { name: 'Молоко', amount: 2, unit: 'шт' }] }];
    expect(aggregateShopping(['r'], recipes)).toHaveLength(2);
  });

  it('порядок - первое появление в меню (и строки слились)', () => {
    const lines = aggregateShopping(['r2', 'r1'], RECIPES);
    expect(lines.map((l) => l.name)).toEqual(['картофель', 'Соль', 'Яйцо']);
    expect(lines[0].amount).toBe(0.75);
  });

  it('null-слоты и неизвестные id пропускаются', () => {
    expect(aggregateShopping([null, 'nope', 'r1'], RECIPES)).toHaveLength(2);
  });

  it('пустое меню - пустой список', () => {
    expect(aggregateShopping([], RECIPES)).toEqual([]);
  });

  it('округление без хвостов плавающей точки', () => {
    const recipes = [{ id: 'r', ingredients: [{ name: 'Масло', amount: 0.1, unit: 'л' }, { name: 'Масло', amount: 0.2, unit: 'л' }] }];
    expect(aggregateShopping(['r'], recipes)[0].amount).toBe(0.3);
  });
});
