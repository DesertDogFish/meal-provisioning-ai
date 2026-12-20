// Тесты scripts/next-card.mjs: приоритет из store (P0..P3) и из старых данных (high/medium/low)
// ранжируется одинаково - иначе карточка P0 уезжает в конец очереди.
import { describe, expect, it } from 'vitest';

import { normalizePriority, priorityRank } from '../dsh-orchestrator/lib/cli/next-card.mjs';

describe('next-card: нормализация приоритета', () => {
  it('store: P0..P3 остаются как есть, регистр не важен', () => {
    expect(['P0', 'P1', 'P2', 'P3'].map((p) => normalizePriority(p))).toEqual(['P0', 'P1', 'P2', 'P3']);
    expect(normalizePriority('p1')).toBe('P1');
  });

  it('старые данные: high→P0, medium→P1, low→P2', () => {
    expect(normalizePriority('high')).toBe('P0');
    expect(normalizePriority('medium')).toBe('P1');
    expect(normalizePriority('low')).toBe('P2');
  });

  it('пусто и незнакомое - P2, как у store по умолчанию', () => {
    for (const value of [undefined, null, '', 'urgent']) expect(normalizePriority(value)).toBe('P2');
  });
});

describe('next-card: ранг приоритета', () => {
  it('смесь P0..P3 и high/medium/low даёт ожидаемый порядок', () => {
    const mixed = ['low', 'P3', 'medium', 'P0', 'high', 'P2', 'P1'];
    const sorted = [...mixed].sort((a, b) => priorityRank(a) - priorityRank(b));
    expect(sorted.map((p) => priorityRank(p))).toEqual([0, 0, 1, 1, 2, 2, 3]);
    expect(sorted[sorted.length - 1]).toBe('P3');
  });

  it('P0 не уходит в конец: он раньше любого P3', () => {
    expect(priorityRank('P0')).toBeLessThan(priorityRank('P3'));
    expect(priorityRank('high')).toBe(priorityRank('P0'));
  });
});
