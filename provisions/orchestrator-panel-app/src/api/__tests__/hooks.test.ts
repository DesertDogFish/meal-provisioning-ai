import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAsyncQuery, useOfflineGuard, useOnlineStatus, useOptimistic } from '../hooks';

describe('useAsyncQuery', () => {
  it('goes loading -> ready with the loaded value', async () => {
    const load = vi.fn(async () => 42);
    const { result } = renderHook(() => useAsyncQuery(load, []));
    expect(result.current.state.status).toBe('loading');
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(result.current.state).toEqual({ status: 'ready', data: 42 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('turns an empty array into the empty state', async () => {
    const { result } = renderHook(() => useAsyncQuery(async () => [], []));
    await waitFor(() => expect(result.current.state.status).toBe('empty'));
  });

  it('keeps the error and retries on reload', async () => {
    let attempt = 0;
    const load = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('boom');
      return 'ok';
    });
    const { result } = renderHook(() => useAsyncQuery(load, []));
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(result.current.state).toEqual({ status: 'ready', data: 'ok' });
  });
});

describe('useOptimistic', () => {
  it('patches, reconciles and rolls back on error', async () => {
    const { result } = renderHook(() => useOptimistic(0));

    await act(async () => {
      await result.current.run({
        id: 'inc',
        patch: (value) => value + 1,
        run: async () => 5,
        reconcile: (value, server) => value + server,
      });
    });
    expect(result.current.state).toBe(6);

    await act(async () => {
      await expect(result.current.run({
        id: 'fail',
        patch: (value) => value + 100,
        run: async () => { throw new Error('no'); },
      })).rejects.toThrow('no');
    });
    expect(result.current.state).toBe(6);
    expect(result.current.pending).toBe(false);
  });
});

describe('связь', () => {
  it('useOnlineStatus follows the browser events', () => {
    const { result } = renderHook(() => useOnlineStatus());
    expect(result.current).toBe(true);
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current).toBe(false);
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current).toBe(true);
  });

  it('useOfflineGuard refuses mutations without connection', () => {
    const { result } = renderHook(() => useOfflineGuard());
    expect(result.current()).toBeNull();
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current()).toMatchObject({ code: 'offline' });
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
      window.dispatchEvent(new Event('online'));
    });
  });
});
