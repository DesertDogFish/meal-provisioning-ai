/// <reference types="vitest/globals" />
import { describe, it, expect, vi, afterEach } from 'vitest';

import { requestPersistentStorage } from './storagePersist';

afterEach(() => { vi.unstubAllGlobals(); });

describe('requestPersistentStorage — k1681 п.7', () => {
  it('просит persist, если постоянное хранилище ещё не выдано', async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist } });
    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('не дёргает persist повторно, если уже persisted', async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, persist } });
    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('нет API — false, без исключения', async () => {
    vi.stubGlobal('navigator', {});
    expect(await requestPersistentStorage()).toBe(false);
  });

  it('persist бросил (отказ) — false, без исключения', async () => {
    vi.stubGlobal('navigator', { storage: { persist: async () => { throw new Error('denied'); } } });
    expect(await requestPersistentStorage()).toBe(false);
  });
});
