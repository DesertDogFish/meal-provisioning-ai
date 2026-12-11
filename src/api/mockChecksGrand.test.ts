/// <reference types="vitest/globals" />
/**
 * k1679 (10.12.2026): mock-паритет «общей суммы чека» с бэкендом.
 *
 * Контракт: PUT /trips/{id}/checks-grand {amount} → 204 (mock: null), DELETE → 204 (null),
 * сумма видна в GET похода (`checksGrandTotal`), список `/trips` отдаёт её как факт
 * (`progress.facts = checklistTotal`, `totalCost = сумма`), PUT 0 снимает сумму
 * (как DELETE), отрицательная → 400, чужой поход → 404. Персистентность мока между
 * reload проверена в mockPersistence.test.ts (PERSIST-01/05) и e2e/mock-persistence.spec.ts.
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

/** user@provision.app (id 2) — владелец сид-походов trip1/trip2. */
const OWNER_TOKEN = 'mock-access-token-2';
/** admin@provision.app (id 1) — своих походов не имеет. */
const FOREIGN_TOKEN = 'mock-access-token-1';

describe('mock: общая сумма чека (k1679)', () => {
  beforeEach(() => {
    localStorage.setItem('accessToken', OWNER_TOKEN);
    // чистое состояние перед каждым кейсом
    req('DELETE', '/trips/trip1/checks-grand');
  });

  it('PUT сохраняет сумму и GET похода её отдаёт; список считает её фактом', () => {
    expect(req('PUT', '/trips/trip1/checks-grand', { amount: 5000 })).toBeNull();

    const trip = req<any>('GET', '/trips/trip1');
    expect(Number(trip.checksGrandTotal)).toBe(5000);

    const list = req<any[]>('GET', '/trips');
    const progress = list.find(t => t.id === 'trip1')?.progress;
    expect(progress).toBeTruthy();
    expect(progress.totalCost).toBe(5000);
    expect(progress.facts).toBe(progress.checklistTotal);
    expect(progress.stage).toBe('checks');
  });

  it('DELETE снимает сумму: поле null, прогресс снова по позициям', () => {
    req('PUT', '/trips/trip1/checks-grand', { amount: 5000 });
    req('DELETE', '/trips/trip1/checks-grand');

    const trip = req<any>('GET', '/trips/trip1');
    expect(trip.checksGrandTotal).toBeNull();
    const list = req<any[]>('GET', '/trips');
    const progress = list.find(t => t.id === 'trip1')?.progress;
    expect(progress.totalCost).not.toBe(5000);
  });

  it('PUT 0 снимает сумму (как DELETE), отрицательная → 400', () => {
    req('PUT', '/trips/trip1/checks-grand', { amount: 5000 });

    expect(req('PUT', '/trips/trip1/checks-grand', { amount: 0 })).toBeNull();
    const trip = req<{ checksGrandTotal?: number | null }>('GET', '/trips/trip1');
    expect(trip.checksGrandTotal).toBeNull();

    expectStatus('PUT', '/trips/trip1/checks-grand', 400, { amount: -5 });
  });

  it('чужой поход → 404 (owner-only, как бэкенд)', () => {
    localStorage.setItem('accessToken', FOREIGN_TOKEN);
    expectStatus('PUT', '/trips/trip1/checks-grand', 404, { amount: 100 });
    expectStatus('DELETE', '/trips/trip1/checks-grand', 404);
  });
});
