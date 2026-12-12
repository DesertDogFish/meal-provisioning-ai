import { describe, expect, it } from 'vitest';

import { LOCK_TTL_MS, canAcquire, lockMessage, lockState, parseLock } from './stand-lock.mjs';

const NOW = new Date('2026-12-12T12:00:00Z').getTime();
const lock = (over = {}) => ({ owner: 'coder-1', at: new Date(NOW - 5 * 60000).toISOString(), reason: 'e2e', ...over });

describe('stand-lock: один стенд на E2E/гейты', () => {
  it('нет файла или мусор - замка нет', () => {
    expect(parseLock(null)).toBeNull();
    expect(parseLock('')).toBeNull();
    expect(parseLock('{oops')).toBeNull();
    expect(parseLock(JSON.stringify(lock())).owner).toBe('coder-1');
  });

  it('состояния: свободен, мой, чужой живой, протухший', () => {
    expect(lockState(null, { now: NOW }).state).toBe('free');
    expect(lockState(lock(), { owner: 'coder-1', now: NOW }).state).toBe('mine');
    expect(lockState(lock(), { owner: 'coder-2', now: NOW })).toMatchObject({ state: 'held', ageMin: 5 });
    const stale = lock({ at: new Date(NOW - LOCK_TTL_MS - 60000).toISOString() });
    expect(lockState(stale, { owner: 'coder-2', now: NOW }).state).toBe('stale');
  });

  it('живой чужой замок не берётся, протухший и свой - берутся', () => {
    expect(canAcquire(lock(), { owner: 'coder-2', now: NOW }).ok).toBe(false);
    expect(canAcquire(lock(), { owner: 'coder-1', now: NOW }).ok).toBe(true);
    expect(canAcquire(lock({ at: new Date(NOW - LOCK_TTL_MS - 1000).toISOString() }), { owner: 'coder-2', now: NOW }).ok).toBe(true);
    expect(canAcquire(null, { now: NOW }).ok).toBe(true);
  });

  it('замок без валидной даты считается протухшим, а не вечным', () => {
    expect(lockState({ owner: 'x', at: 'не дата' }, { owner: 'y', now: NOW }).state).toBe('stale');
  });

  it('сообщение: кто держит, сколько ждали и как освободить', () => {
    const msg = lockMessage(lock(), { ageMin: 5, waitedSec: 60 });
    expect(msg).toMatch(/стенд занят: coder-1/);
    expect(msg).toMatch(/5 мин/);
    expect(msg).toMatch(/ждали 60 с/);
    expect(msg).toMatch(/stand-lock\.mjs release --owner coder-1/);
  });
});
