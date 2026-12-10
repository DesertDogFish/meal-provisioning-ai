/// <reference types="vitest/globals" />
/**
 * k1681 (mock-паритет): изменение состава/меню/закупки снимает
 * `shoppingApproved` (как backend снимает `shopping_approved_at`).
 *
 * Проверяем точки, доступные моку: правка дня, исключение, правка количества;
 * идемпотентный повтор того же набора/числа утверждение не снимает.
 */
import { describe, it, expect, beforeEach } from 'vitest';

import { mockServer } from './mockServer';

function req<T>(method: string, path: string, body?: unknown): T {
  return mockServer.handleRequest<T>(method, path, body);
}

const OWNER_TOKEN = 'mock-access-token-2';
const TRIP = 'trip1';

/** Утверждения: ставим только выключенные (POST — toggle). */
function ensureApproved() {
  let trip = req<any>('GET', `/trips/${TRIP}`);
  if (!trip.menuApproved) trip = req('POST', `/trips/${TRIP}/menu-approval`, {});
  if (!trip.shoppingApproved) req('POST', `/trips/${TRIP}/shopping-approval`, {});
}

describe('mock: сброс утверждения закупки (k1681)', () => {
  beforeEach(() => {
    localStorage.setItem('accessToken', OWNER_TOKEN);
    // приводим поход в чистое состояние: без исключений/правок количества
    req('PUT', `/trips/${TRIP}/shopping-exclusions`, { items: [] });
    for (const row of req<Array<{ ingredientId: string }>>('GET', `/trips/${TRIP}/amount-overrides`) ?? []) {
      req('DELETE', `/trips/${TRIP}/amount-overrides/${row.ingredientId}`);
    }
    ensureApproved();
  });

  it('правка числа людей по дню снимает утверждение закупки', () => {
    const trip = req<any>('GET', `/trips/${TRIP}`);
    const dayId = trip.days[0].id;
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);

    req('PUT', `/trips/${TRIP}/days/${dayId}`, { peopleOverride: 3 });
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(false);
  });

  it('исключение позиции снимает утверждение; PUT того же набора — нет', () => {
    const shopping = req<any>('GET', `/trips/${TRIP}/summary/shopping`);
    const ingredientId = shopping.items[0].ingredientId;
    const body = { items: [{ ingredientId, dayDate: null }] };

    req('PUT', `/trips/${TRIP}/shopping-exclusions`, body);
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(false);

    ensureApproved();
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);
    req('PUT', `/trips/${TRIP}/shopping-exclusions`, body);
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);
  });

  it('правка количества снимает утверждение; повтор того же числа — нет', () => {
    const shopping = req<any>('GET', `/trips/${TRIP}/summary/shopping`);
    const ingredientId = shopping.items[0].ingredientId;

    req('PUT', `/trips/${TRIP}/amount-overrides/${ingredientId}`, { amount: 0.5 });
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(false);

    ensureApproved();
    req('PUT', `/trips/${TRIP}/amount-overrides/${ingredientId}`, { amount: 0.5 });
    expect(req<any>('GET', `/trips/${TRIP}`).shoppingApproved).toBe(true);
  });
});
