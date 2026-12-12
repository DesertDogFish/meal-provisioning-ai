/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';

import { mockError } from './mockCatalogHelpers';
import { nextMealId, nextMockId } from './mockState';

/**
 * k2040 (советы #26/#27): моковые id не слипаются, а ошибка мока - настоящий Error.
 * Раньше m-Date.now() давал одинаковые id в батче, а mockError бросал bang-object:
 * нет instanceof Error, нет stack, detail терялся.
 */
describe('mock ids and errors (k2040 #26/#27)', () => {
  it('id блюд уникальны в батче, а не по миллисекунде', () => {
    const ids = Array.from({ length: 200 }, () => nextMealId());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('nextMockId уникален в пределах одной миллисекунды', () => {
    const ids = Array.from({ length: 200 }, () => nextMockId('p'));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toMatch(/^p_\d+_\d+$/);
  });

  it('mockError бросает настоящий Error, detail сохранён в обоих контрактах', () => {
    const err = mockError({ status: 404, title: 'Not found', message: 'Not found', detail: 'Product 5 not found' });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('ApiClientError');
    expect(err.error).toMatchObject({ status: 404, title: 'Not found', detail: 'Product 5 not found' });
    expect(err.status).toBe(404);
    expect(err.detail).toBe('Product 5 not found');
    expect(err.message).toBe('Not found');
    const bare = mockError({ status: 404, title: 'Not found', detail: 'Product 5 not found' });
    expect(bare.message).toBe('Product 5 not found');
  });
});
