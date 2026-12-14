import { describe, expect, it } from 'vitest';

import { moveBetweenDays, moveManualItem, type DragDay } from './menuDrag';

interface Row { id: string; }
const days = (...ids: string[][]): DragDay<Row>[] =>
  ids.map((items, d) => ({ id: 'd' + (d + 1), items: items.map((id) => ({ id })) }));
const ids = (out: DragDay<Row>[] | null) => out?.map((d) => d.items.map((i) => i.id));

describe('k2938 moveBetweenDays', () => {
  it('переносит блюдо из одного дня в другой на место броска', () => {
    expect(ids(moveBetweenDays(days(['a', 'b'], ['c']), 'a', { dayId: 'd2', beforeId: 'c' })))
      .toEqual([['b'], ['a', 'c']]);
  });

  it('в пустой день вставляет первым', () => {
    expect(ids(moveBetweenDays(days(['a'], []), 'a', { dayId: 'd2', beforeId: null })))
      .toEqual([[], ['a']]);
  });

  it('в конец дня ставит последним', () => {
    expect(ids(moveBetweenDays(days(['a'], ['b', 'c']), 'a', { dayId: 'd2', beforeId: null })))
      .toEqual([[], ['b', 'c', 'a']]);
  });

  it('внутри дня меняет порядок вниз и вверх', () => {
    expect(ids(moveBetweenDays(days(['a', 'b', 'c']), 'a', { dayId: 'd1', beforeId: 'c' })))
      .toEqual([['b', 'a', 'c']]);
    expect(ids(moveBetweenDays(days(['a', 'b', 'c']), 'c', { dayId: 'd1', beforeId: 'a' })))
      .toEqual([['c', 'a', 'b']]);
  });

  it('бросок на своё место ничего не меняет (null)', () => {
    expect(moveBetweenDays(days(['a', 'b']), 'a', { dayId: 'd1', beforeId: 'a' })).toBeNull();
    expect(moveBetweenDays(days(['a', 'b']), 'a', { dayId: 'd1', beforeId: 'b' })).toBeNull();
    expect(moveBetweenDays(days(['a', 'b']), 'b', { dayId: 'd1', beforeId: null })).toBeNull();
  });

  it('неизвестный день и неизвестная строка — null, без падения', () => {
    expect(moveBetweenDays(days(['a']), 'a', { dayId: 'nope', beforeId: null })).toBeNull();
    expect(moveBetweenDays(days(['a']), 'nope', { dayId: 'd1', beforeId: null })).toBeNull();
  });

  it('не мутирует исходный массив', () => {
    const source = days(['a', 'b'], ['c']);
    moveBetweenDays(source, 'a', { dayId: 'd2', beforeId: null });
    expect(ids(source)).toEqual([['a', 'b'], ['c']]);
  });
});

interface Manual { id: string; dayId: string | null; }
const manual = (...rows: Array<[string, string | null]>): Manual[] =>
  rows.map(([id, dayId]) => ({ id, dayId }));
const order = (out: Manual[] | null) => out?.map((i) => i.id + '@' + (i.dayId ?? 'trip'));

describe('k2938 moveManualItem', () => {
  it('переносит продукт в другой день перед указанной строкой', () => {
    expect(order(moveManualItem(manual(['p1', 'd1'], ['p2', 'd2']), 'p1', { dayId: 'd2', beforeId: 'p2' })))
      .toEqual(['p1@d2', 'p2@d2']);
  });

  it('в конец дня ставит после последней строки этого дня', () => {
    expect(order(moveManualItem(manual(['p1', 'd1'], ['p2', 'd2'], ['p3', 'd3']), 'p1', { dayId: 'd2', beforeId: null })))
      .toEqual(['p2@d2', 'p1@d2', 'p3@d3']);
  });

  it('тот же день: порядок меняется по месту броска', () => {
    expect(order(moveManualItem(manual(['p1', 'd1'], ['p2', 'd1'], ['p3', 'd1']), 'p1', { dayId: 'd1', beforeId: 'p3' })))
      .toEqual(['p2@d1', 'p1@d1', 'p3@d1']);
  });

  it('бросок на своё место — null', () => {
    expect(moveManualItem(manual(['p1', 'd1'], ['p2', 'd1']), 'p1', { dayId: 'd1', beforeId: 'p1' })).toBeNull();
    expect(moveManualItem(manual(['p1', 'd1'], ['p2', 'd1']), 'p1', { dayId: 'd1', beforeId: 'p2' })).toBeNull();
  });

  it('позицию «на весь поход» не тащим', () => {
    expect(moveManualItem(manual(['p1', null]), 'p1', { dayId: 'd1', beforeId: null })).toBeNull();
  });

  it('не мутирует исходный массив', () => {
    const source = manual(['p1', 'd1'], ['p2', 'd2']);
    moveManualItem(source, 'p1', { dayId: 'd2', beforeId: null });
    expect(order(source)).toEqual(['p1@d1', 'p2@d2']);
  });
});
