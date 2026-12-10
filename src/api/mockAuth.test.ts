/**
 * k1646: `/auth/me` при неизвестном/протухшем токене — 401, как реальный бэкенд.
 *
 * Дефект ревью k1645: мок отдавал `users[0]` (admin) на любой нераспознанный токен,
 * поэтому после `__pvMockReset()` (сид без саморегистрации) демо-пользователь молча
 * становился админом без предупреждения.
 */

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mockServer } from './mockServer';
import { resetMockStateToSeed } from './mockStateSnapshot';

const callMe = () => mockServer.handleRequest<{ id: string; role: string }>('GET', '/auth/me');

beforeEach(() => {
  resetMockStateToSeed();
  localStorage.clear();
});

describe('AUTH-ME (k1646): неизвестный токен → 401', () => {
  it('без токена — 401, а не users[0]', () => {
    let err: unknown = null;
    try {
      callMe();
    } catch (e) {
      err = e;
    }
    expect(err).toMatchObject({ status: 401, title: 'Unauthorized' });
    expect((err as { detail: string }).detail).toContain('expired');
  });

  it('токен неизвестного пользователя — 401 (после сброса мока такой сессии нет)', () => {
    localStorage.setItem('accessToken', 'mock-access-token-999');
    expect(() => callMe()).toThrowError();
    try {
      callMe();
    } catch (e) {
      expect(e).toMatchObject({ status: 401 });
    }
  });

  it('битый токен — 401', () => {
    localStorage.setItem('accessToken', 'not-a-mock-token');
    try {
      callMe();
      throw new Error('должно было упасть 401');
    } catch (e) {
      expect(e).toMatchObject({ status: 401 });
    }
  });

  it('известный токен — пользователь по id (роль из сида)', () => {
    localStorage.setItem('accessToken', 'mock-access-token-2');
    expect(callMe()).toMatchObject({ id: '2', role: 'USER' });
    localStorage.setItem('accessToken', 'mock-access-token-1');
    expect(callMe()).toMatchObject({ id: '1', role: 'ADMIN' });
  });

  it('саморегистрация больше не даёт админа: токен нового пользователя резолвится в USER', () => {
    resetMockStateToSeed();
    const reg = mockServer.handleRequest<{ id: string; accessToken: string; role: string }>(
      'POST',
      '/auth/register',
      { email: `k1646-${Date.now()}@example.com`, password: 'password123', firstName: 'Новый', lastName: 'Демо' },
    );
    localStorage.setItem('accessToken', reg.accessToken);
    expect(callMe()).toMatchObject({ id: reg.id, role: 'USER' });
  });
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});
