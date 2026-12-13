/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import { DONE_ITERATION_RULE_DATE, hasIteration, splitDoneWithoutIteration } from './lib/done-iteration.mjs';

const METRICS = '| 2026-12-13 | k100 | 25 | 3 |';

describe('done-iteration: Done только с итерацией (k2268)', () => {
  it('новая Done-карточка без итерации - красный', () => {
    const { fresh } = splitDoneWithoutIteration([{ id: 'k200', completedAt: '2026-12-13T10:00:00.000Z' }], METRICS);
    expect(fresh.map((c) => c.id)).toEqual(['k200']);
  });

  it('Done-карточка с итерацией - зелёный', () => {
    const { fresh } = splitDoneWithoutIteration([{ id: 'k100', completedAt: '2026-12-13T10:00:00.000Z' }], METRICS);
    expect(fresh).toEqual([]);
  });

  it('старый долг до правила - legacy, не новый', () => {
    const { fresh, legacy } = splitDoneWithoutIteration([{ id: 'k50', completedAt: '2026-12-01T10:00:00.000Z' }], METRICS);
    expect(fresh).toEqual([]);
    expect(legacy.map((c) => c.id)).toEqual(['k50']);
  });

  it('без даты - legacy (не обвиняем по умолчанию)', () => {
    const { fresh, legacy } = splitDoneWithoutIteration([{ id: 'k51' }], METRICS);
    expect(fresh).toEqual([]);
    expect(legacy.map((c) => c.id)).toEqual(['k51']);
  });

  it('граница правила - константа', () => {
    expect(DONE_ITERATION_RULE_DATE).toBe('2026-12-13');
  });

  it('окно 00:00-03:00 МСК - это уже новый день, не legacy', () => {
    // локальные 01:30 13.12 - в UTC это ещё 12.12 (в МСК 22:30Z)
    const at = new Date(2026, 11, 13, 1, 30).toISOString();
    const { fresh, legacy } = splitDoneWithoutIteration([{ id: 'k2116', completedAt: at }], METRICS);
    expect(fresh.map((c) => c.id)).toEqual(['k2116']);
    expect(legacy).toEqual([]);
  });

  it('id сравнивается целиком: k20 не равен k200', () => {
    expect(hasIteration('| 2026-12-13 | k200 |', 'k20')).toBe(false);
    expect(hasIteration('| 2026-12-13 | k20 |', 'k20')).toBe(true);
  });
});
