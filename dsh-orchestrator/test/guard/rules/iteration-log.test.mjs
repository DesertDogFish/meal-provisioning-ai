// Номера итераций: один разбор, два контракта счёта (drift и iterations.mjs).
import { describe, it } from 'node:test';
import { expect } from '../../../testlib/expect.mjs';

import { analyzeIterations, parseIterationEntries } from '../../../lib/guard/rules/iteration-log.mjs';

describe('iteration-log: разбор заголовков', () => {
  it('суффикс 13b - отдельная метка, а не второй 13', () => {
    const a = analyzeIterations('## Итерация 13 · a\nx\n\n## Итерация 13b · b\nx\n\n## Итерация 14 · c\nx\n');
    expect(a.entriesCount).toBe(3);
    expect(a.dups).toEqual([]);
    expect(a.dupsLabels).toEqual([]);
    expect(a.unique).toBe(2); 
    expect(a.uniqueLabels).toBe(3); 
    expect(a.last).toBe(14);
  });

  it('настоящий дубль виден обоим контрактам', () => {
    const a = analyzeIterations('## Итерация 5 · a\nx\n\n## Итерация 5 · b\nx\n');
    expect(a.dups.map((d) => d.number)).toEqual([5]);
    expect(a.dupsLabels.map((d) => d.number)).toEqual(['5']);
  });

  it('разрывы и порядок считаются по основной цепочке', () => {
    const a = analyzeIterations('## Итерация 2 · a\n## Итерация 4 · b\n');
    expect(a.gaps).toEqual([3]);
    expect(a.outOfOrder).toBe(false);
    expect(analyzeIterations('## Итерация 4 · a\n## Итерация 2 · b\n').outOfOrder).toBe(true);
  });

  it('пустой файл - пустой разбор, без падения', () => {
    expect(parseIterationEntries('')).toEqual([]);
    expect(analyzeIterations('').last).toBe(0);
  });
});
