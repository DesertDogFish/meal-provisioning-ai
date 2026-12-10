/// <reference types="vitest/globals" />
import { describe, it, expect, afterEach } from 'vitest';

import { mockServer } from './mockServer';

/**
 * k862: mock `/summary/shopping` отдаёт estimated/estimatedTotal/avgUnitPrice
 * с той же семантикой, что backend k706.
 */
const summary = () => mockServer.handleRequest<{
  items: Array<{ ingredientId: string; ingredientName: string; hasPlannedPrice: boolean; overridden: boolean; avgUnitPrice: number | null; estimated: boolean }>;
  totalPlannedCost: number;
  estimated: boolean;
  estimatedTotal: number;
}>('GET', '/trips/trip1/summary/shopping', null);

afterEach(() => {
  // сброс override, чтобы кейсы не влияли друг на друга
  mockServer.handleRequest('DELETE', '/trips/trip1/price-overrides/3', null);
  mockServer.handleRequest('DELETE', '/trips/trip2/price-overrides/3', null);
});

describe('mock summary/shopping — k706/k862 estimated', () => {
  it('форма ответа: summary и позиции содержат поля оценки', () => {
    const data = summary();
    expect(data).toHaveProperty('estimated');
    expect(data).toHaveProperty('estimatedTotal');
    expect(data.estimatedTotal).toBeGreaterThanOrEqual(data.totalPlannedCost);
    for (const item of data.items) {
      expect(item).toHaveProperty('avgUnitPrice');
      expect(item).toHaveProperty('estimated');
    }
  });

  it('есть непосчитанная цена → estimated=true, estimatedTotal больше плана', () => {
    const data = summary();
    const salt = data.items.find((i) => i.ingredientName === 'Соль');
    expect(salt).toBeDefined();
    expect(salt!.hasPlannedPrice).toBe(false);
    expect(salt!.estimated).toBe(true);
    expect(salt!.avgUnitPrice).toBe(30);
    expect(data.estimated).toBe(true);
    expect(data.estimatedTotal).toBeGreaterThan(data.totalPlannedCost);
  });

  it('override точнее средней: все цены введены → estimated=false', () => {
    mockServer.handleRequest('PUT', '/trips/trip1/price-overrides/3', { actualPrice: 25 });
    const data = summary();
    expect(data.estimated).toBe(false);
    expect(data.estimatedTotal).toBe(data.totalPlannedCost);
    expect(data.items.every((i) => !i.estimated || i.overridden)).toBe(true);
  });

  it('k1644 п.4: введённый чек прошлого похода корректирует среднюю цену продукта', () => {
    // Соль (id 3) в trip1 оценивалась каталожной историей в 30 ₽;
    // в другом походе пользователь ввёл чек 40 ₽ → средняя цена продукта стала 40.
    mockServer.handleRequest('PUT', '/trips/trip2/price-overrides/3', { actualPrice: 40 });
    const data = summary();
    const salt = data.items.find((i) => i.ingredientName === 'Соль');
    expect(salt!.avgUnitPrice).toBe(40);
    expect(salt!.estimated).toBe(true);
    // а в самом trip2 эта позиция уже точная — медиана факт не переписывает
    const other = mockServer.handleRequest<{ items: Array<{ ingredientName: string; estimated: boolean; avgUnitPrice: number | null }> }>(
      'GET', '/trips/trip2/summary/shopping', null);
    const saltThere = other.items.find((i) => i.ingredientName === 'Соль');
    if (saltThere) {
      expect(saltThere.estimated).toBe(false);
      expect(saltThere.avgUnitPrice).toBeNull();
    }
  });
});
