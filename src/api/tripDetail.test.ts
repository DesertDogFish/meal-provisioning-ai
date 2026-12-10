import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from './client';
import * as tripDetail from './tripDetail';
import { deletePriceOverride } from './tripDetail';

afterEach(() => {
  api.setMode('real');
  vi.restoreAllMocks();
});

describe('api/tripDetail (mock parity)', () => {
  it('module exports functions', () => {
    expect(typeof tripDetail.deleteMeal).toBe('function');
    expect(typeof tripDetail.updateDay).toBe('function');
    expect(typeof tripDetail.updatePriceOverride).toBe('function');
    expect(typeof tripDetail.deletePriceOverride).toBe('function');
  });
});

/**
 * k1644 (ревью 10.12.2026, п.3): очистка чека — УДАЛЕНИЕ оверрайда.
 * `PUT /price-overrides/{id} {actualPrice:null}` бэкенд отклоняет (409/400),
 * строка остаётся в БД и после reload чек возвращался. Контракт клиента:
 * DELETE (204), никакого PUT с null.
 */
describe('deletePriceOverride', () => {
  it('шлёт DELETE /trips/:id/price-overrides/:ingredientId и НЕ шлёт PUT null', async () => {
    const del = vi.spyOn(api, 'del').mockResolvedValue(undefined);
    const put = vi.spyOn(api, 'put').mockResolvedValue(undefined);
    await deletePriceOverride('t9', 'i7');
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('/trips/t9/price-overrides/i7');
    expect(put).not.toHaveBeenCalled();
  });
});
