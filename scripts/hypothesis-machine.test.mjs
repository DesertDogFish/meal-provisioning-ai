/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import { duplicateNumbers, nextHypothesisId, observationState } from '../dsh-orchestrator/lib/guard/lib/hypothesis-machine.mjs';

describe('hypothesis-machine: next-id (k2163)', () => {
  it('следующий свободный номер - максимум + 1', () => {
    expect(nextHypothesisId(['H1', 'H52', 'H7'])).toBe('H53');
  });

  it('пустой реестр - H1', () => {
    expect(nextHypothesisId([])).toBe('H1');
  });

  it('дубль номера виден', () => {
    expect(duplicateNumbers(['H1', 'H2', 'H1'])).toEqual(['H1']);
    expect(duplicateNumbers(['H1', 'H2'])).toEqual([]);
  });
});

describe('hypothesis-machine: переходы new → observed(n) → verdict (k2163)', () => {
  it('new без наблюдений', () => {
    expect(observationState(0, 'проверяется')).toBe('new');
  });

  it('observed до 3', () => {
    expect(observationState(1, 'проверяется')).toBe('observed');
    expect(observationState(3, 'проверяется')).toBe('observed');
  });

  it('при 4 - только вердикт', () => {
    expect(observationState(4, 'проверяется')).toBe('ready-for-verdict');
  });

  it('пятое наблюдение запрещено', () => {
    expect(observationState(5, 'проверяется')).toBe('over-observed');
  });

  it('с вердиктом наблюдений больше не считаем', () => {
    expect(observationState(5, 'подтверждена')).toBe('verdict');
  });
});
