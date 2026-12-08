/// <reference types="vitest/globals" />
/* eslint-disable @typescript-eslint/no-explicit-any -- mock-ответ без общего DTO */
import { describe, it, expect } from 'vitest';

import { mockServer } from './mockServer';

describe('k694 — mock импорта рецепта по URL', () => {
  it('успешный импорт отдаёт matched/unresolved/warnings', () => {
    const r = mockServer.handleRequest<any>('POST', '/admin/recipes/import', { url: 'https://site/recipe-1' });
    expect(r.status).toBe('queued');
    expect(r.matched.length).toBeGreaterThan(0);
    expect(r.unresolved[0].reason).toContain('не найден');
    expect(r.imageUrl).toBeTruthy();
  });
  it('повторный URL — duplicate', () => {
    mockServer.handleRequest('POST', '/admin/recipes/import', { url: 'https://site/recipe-1' });
    const dup = mockServer.handleRequest<any>('POST', '/admin/recipes/import', { url: 'https://site/recipe-1' });
    expect(dup.status).toBe('duplicate');
    expect(dup.warnings[0]).toContain('уже импортирован');
  });
  it('не-http URL — 400', () => {
    expect(() => mockServer.handleRequest('POST', '/admin/recipes/import', { url: 'ftp://x' }))
      .toThrowError(expect.objectContaining({ status: 400 }));
  });
});
