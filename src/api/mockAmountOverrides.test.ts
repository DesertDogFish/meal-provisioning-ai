/// <reference types="vitest/globals" />
/**
 * k1681: mock-паритет «правки количества» с бэкендом.
 * GET /trips/{id}/amount-overrides → [{ingredientId, amount}];
 * PUT {amount} → {ingredientId, amount}; DELETE → 204 (null); amount<0 → 400;
 * чужой поход → 404.
 */
import { describe, it, expect, beforeEach } from 'vitest';

import { mockServer } from './mockServer';

function req<T>(method: string, path: string, body?: unknown): T {
  return mockServer.handleRequest<T>(method, path, body);
}

function expectStatus(method: string, path: string, status: number, body?: unknown) {
  let err: any = null;
  try {
    req(method, path, body);
  } catch (e) {
    err = e;
  }
  expect(err, `${method} ${path} — ожидалась ошибка ${status}`).toBeTruthy();
  expect(err.status, `${method} ${path}`).toBe(status);
  return err;
}

const OWNER_TOKEN = 'mock-access-token-2';
const FOREIGN_TOKEN = 'mock-access-token-1';

describe('mock: правка количества (k1681)', () => {
  beforeEach(() => {
    localStorage.setItem('accessToken', OWNER_TOKEN);
    // чистое состояние: снимаем возможные правки
    const rows = req<Array<{ ingredientId: string }>>('GET', '/trips/trip1/amount-overrides');
    for (const row of rows ?? []) {
      req('DELETE', `/trips/trip1/amount-overrides/${row.ingredientId}`);
    }
  });

  it('PUT сохраняет количество, GET списка его отдаёт; повторный PUT перезаписывает', () => {
    const put = req<{ ingredientId: string; amount: number }>(
      'PUT', '/trips/trip1/amount-overrides/ing1', { amount: 2.5 },
    );
    expect(Number(put.amount)).toBe(2.5);

    let list = req<Array<{ ingredientId: string; amount: number }>>('GET', '/trips/trip1/amount-overrides');
    expect(list).toHaveLength(1);
    expect(String(list[0].ingredientId)).toBe('ing1');

    req('PUT', '/trips/trip1/amount-overrides/ing1', { amount: 4 });
    list = req('GET', '/trips/trip1/amount-overrides');
    expect(list).toHaveLength(1); // upsert, не дубль
    expect(Number(list[0].amount)).toBe(4);
  });

  it('DELETE снимает правку (список пуст)', () => {
    req('PUT', '/trips/trip1/amount-overrides/ing1', { amount: 2 });
    req('DELETE', '/trips/trip1/amount-overrides/ing1');
    expect(req('GET', '/trips/trip1/amount-overrides')).toEqual([]);
  });

  it('отрицательное количество → 400', () => {
    expectStatus('PUT', '/trips/trip1/amount-overrides/ing1', 400, { amount: -1 });
  });

  it('чужой поход → 404 (owner-only)', () => {
    localStorage.setItem('accessToken', FOREIGN_TOKEN);
    expectStatus('GET', '/trips/trip1/amount-overrides', 404);
    expectStatus('PUT', '/trips/trip1/amount-overrides/ing1', 404, { amount: 1 });
    expectStatus('DELETE', '/trips/trip1/amount-overrides/ing1', 404);
  });
});
