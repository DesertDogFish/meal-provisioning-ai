import { describe, expect, it } from 'vitest';

import {
  EMPTY_SELECTION_HINT, pruneSelection, selectedDishes, selectionLabel, toggleSelection,
} from '../../utils/recipesMarketplace';

/**
 * k1691 (срез 4, шаг 6): состояние выбора — unit без рендера.
 * Правила, на которых стоит корзина: порядок отметки = порядок засылки,
 * переход между категориями выбор не трогает (список id живёт выше экрана),
 * исчезнувшее из каталога блюдо выпадает, пустой выбор подписан.
 */
describe('выбор блюд: toggleSelection', () => {
  it('отметка добавляет id в конец, повторная — снимает', () => {
    let sel = toggleSelection([], 'r1');
    sel = toggleSelection(sel, 'r2');
    expect(sel).toEqual(['r1', 'r2']);
    sel = toggleSelection(sel, 'r1');
    expect(sel).toEqual(['r2']);
  });

  it('порядок первого выбора сохраняется (sortOrder в :batch)', () => {
    const sel = ['r3', 'r1', 'r2'];
    expect(toggleSelection(sel, 'r1')).toEqual(['r3', 'r2']);
    expect(toggleSelection(sel, 'r9')).toEqual(['r3', 'r1', 'r2', 'r9']);
  });

  it('id приводится к строке: число и строка — одно блюдо', () => {
    expect(toggleSelection([], '5')).toEqual(['5']);
    expect(toggleSelection(['5'], '5')).toEqual([]);
  });

  it('вход не мутируется', () => {
    const sel = ['r1'];
    toggleSelection(sel, 'r2');
    expect(sel).toEqual(['r1']);
  });
});

describe('выбор блюд: переход между категориями и чистка', () => {
  it('выбор из двух разных категорий переживает смену экрана (один список id)', () => {
    // r1 — каша, r3 — суп; переход «каши → супы» экран перерисовывает,
    // а список выбора живёт выше и остаётся тем же.
    const sel = toggleSelection(toggleSelection([], 'r1'), 'r3');
    const kashi = [{ id: 'r1' }, { id: 'r2' }];
    const supy = [{ id: 'r3' }];
    expect(selectedDishes([...kashi, ...supy], sel).map((d) => d.id)).toEqual(['r1', 'r3']);
    expect(pruneSelection(sel, [...kashi, ...supy])).toBe(sel);
  });

  it('блюдо, исчезнувшее из каталога, выпадает из выбора', () => {
    expect(pruneSelection(['r1', 'r2'], [{ id: 'r1' }])).toEqual(['r1']);
  });

  it('если всё на месте — возвращается тот же массив (без лишнего рендера)', () => {
    const sel = ['r1'];
    expect(pruneSelection(sel, [{ id: 'r1' }, { id: 'r2' }])).toBe(sel);
  });

  it('selectedDishes отдаёт блюда в порядке отметки, а не в порядке каталога', () => {
    const dishes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(selectedDishes(dishes, ['c', 'a']).map((d) => d.id)).toEqual(['c', 'a']);
  });
});

describe('выбор блюд: подписи', () => {
  it('«Выбрано N» с правильной формой слова', () => {
    expect(selectionLabel(1)).toBe('Выбрано 1 блюдо');
    expect(selectionLabel(2)).toBe('Выбрано 2 блюда');
    expect(selectionLabel(5)).toBe('Выбрано 5 блюд');
  });

  it('пустой выбор подсказывает, что делать', () => {
    expect(EMPTY_SELECTION_HINT).toContain('Выберите');
  });
});
