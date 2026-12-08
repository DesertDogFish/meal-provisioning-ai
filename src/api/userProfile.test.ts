/// <reference types="vitest/globals" />
import { describe, it, expect, beforeEach } from 'vitest';

import { mockServer } from './mockServer';

beforeEach(() => {
  localStorage.setItem('accessToken', 'mock-access-token-1');
});

describe('k934 — /users/me (mock-паритет backend)', () => {
  it('PATCH сохраняет имя и возвращает профиль', () => {
    const user = mockServer.handleRequest<{ firstName: string; lastName: string; email: string }>(
      'PATCH', '/users/me', { firstName: 'Пётр', lastName: 'Иванов' },
    );
    expect(user).toMatchObject({ firstName: 'Пётр', lastName: 'Иванов' });
    expect(user.email).toBeTruthy();
  });

  it('PATCH с цифрами в имени — 400', () => {
    expect(() => mockServer.handleRequest('PATCH', '/users/me', { firstName: 'Иван 2' }))
      .toThrowError(expect.objectContaining({ status: 400 }));
  });

  it('POST пароля: неверный текущий — 401, короткий новый — 400, успех — 204/undefined', () => {
    expect(() => mockServer.handleRequest('POST', '/users/me/password', { currentPassword: 'wrong', newPassword: 'newpass123' }))
      .toThrowError(expect.objectContaining({ status: 401 }));
    expect(() => mockServer.handleRequest('POST', '/users/me/password', { currentPassword: 'password123', newPassword: 'short' }))
      .toThrowError(expect.objectContaining({ status: 400 }));
    expect(mockServer.handleRequest('POST', '/users/me/password', { currentPassword: 'password123', newPassword: 'newpass123' })).toBeUndefined();
  });
});
