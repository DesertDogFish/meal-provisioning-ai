import { describe, it, expect, vi, beforeEach } from 'vitest';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }));
vi.mock('./client', () => ({ api: apiMock }));

import { getAmountOverrides, putAmountOverride, deleteAmountOverride } from './amountOverrides';

beforeEach(() => {
  apiMock.get.mockReset();
  apiMock.put.mockReset();
  apiMock.del.mockReset();
});

describe('amountOverrides (k1681)', () => {
  it('getAmountOverrides: GET по походу, массив как есть', async () => {
    const rows = [{ ingredientId: 1, amount: 2.5 }];
    apiMock.get.mockResolvedValue(rows);
    await expect(getAmountOverrides(7)).resolves.toEqual(rows);
    expect(apiMock.get).toHaveBeenCalledWith('/trips/7/amount-overrides');
  });

  it('getAmountOverrides: не-массив от сервера → пустой список', async () => {
    apiMock.get.mockResolvedValue(null);
    await expect(getAmountOverrides('t1')).resolves.toEqual([]);
    expect(apiMock.get).toHaveBeenCalledWith('/trips/t1/amount-overrides');
  });

  it('putAmountOverride: PUT с количеством', async () => {
    apiMock.put.mockResolvedValue(undefined);
    await putAmountOverride(7, 42, 1.25);
    expect(apiMock.put).toHaveBeenCalledWith('/trips/7/amount-overrides/42', { amount: 1.25 });
  });

  it('deleteAmountOverride: DELETE строки', async () => {
    apiMock.del.mockResolvedValue(undefined);
    await deleteAmountOverride('t1', 'ing-2');
    expect(apiMock.del).toHaveBeenCalledWith('/trips/t1/amount-overrides/ing-2');
  });
});
