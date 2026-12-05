import { describe, it, expect, afterEach, vi } from 'vitest';

import { NetworkMonitor } from './NetworkMonitor';

describe('NetworkMonitor', () => {
  it('isOnline returns boolean', () => {
    const nm = new NetworkMonitor();
    expect(typeof nm.isOnline()).toBe('boolean');
  });

  it('subscribe returns unsubscribe function', () => {
    const nm = new NetworkMonitor();
    const cb = vi.fn();
    const unsub = nm.subscribe(cb);
    expect(typeof unsub).toBe('function');
    unsub();
  });
});

describe('k430: восстановление сети после офлайн-старта', () => {
  afterEach(() => {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    vi.restoreAllMocks();
  });

  it('Capacitor сообщил «онлайн» на старте → подписчики узнают (иначе автосинк молчит)', async () => {
    // Старт с «офлайн»: navigator.onLine = false, поле online = false.
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    // Плагин в той же доле секунды отдаёт «connected: true».
    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      Plugins: { Network: {
        getStatus: () => Promise.resolve({ connected: true }),
        addListener: () => {},
      } },
    };
    const nm = new NetworkMonitor();
    const cb = vi.fn();
    nm.subscribe(cb);
    // getStatus — промис: ждём микрозадачу.
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledWith(true);
    expect(nm.isOnline()).toBe(true);
  });

  it('Capacitor сообщил «офлайн» на старте → подписчика не будим И isOnline=false', async () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = {
      Plugins: { Network: {
        getStatus: () => Promise.resolve({ connected: false }),
        addListener: () => {},
      } },
    };
    const nm = new NetworkMonitor();
    const cb = vi.fn();
    nm.subscribe(cb);
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).not.toHaveBeenCalled();
    expect(nm.isOnline()).toBe(false);
  });
});
