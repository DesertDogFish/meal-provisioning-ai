import { describe, expect, it } from 'vitest';
import {
  canMutate, dataOf, empty, errorState, isStale, loading, mutationBanReason,
  offlineState, queryReducer, ready,
} from '../screenState';

describe('screenState', () => {
  it('loading -> ready -> error keeps the last snapshot', () => {
    let state = loading<number>();
    expect(state.status).toBe('loading');
    expect(dataOf(state)).toBeUndefined();

    state = queryReducer(state, { type: 'success', data: 7 });
    expect(state.status).toBe('ready');
    expect(dataOf(state)).toBe(7);

    state = queryReducer(state, { type: 'error', error: new Error('boom') });
    expect(state.status).toBe('error');
    expect(dataOf(state)).toBe(7);
    expect(isStale(state)).toBe(true);
  });

  it('empty state has no data and is not stale', () => {
    const state = empty<number>('событий нет');
    expect(state.status).toBe('empty');
    expect(dataOf(state)).toBeUndefined();
    expect(isStale(state)).toBe(false);
  });

  it('offline keeps the snapshot and the cursor time', () => {
    const state = offlineState({ lastData: 3, since: '2026-12-17T20:00:00.000Z' });
    expect(state.status).toBe('offline');
    expect(dataOf(state)).toBe(3);
    if (state.status === 'offline') expect(state.since).toBe('2026-12-17T20:00:00.000Z');
    expect(isStale(state)).toBe(true);
  });

  it('mutations are banned without connection or data', () => {
    expect(canMutate(ready(1), true)).toBe(true);
    expect(canMutate(empty(), true)).toBe(true);
    expect(canMutate(ready(1), false)).toBe(false);
    expect(canMutate(offlineState({ lastData: 1 }), true)).toBe(false);
    expect(canMutate(loading(), true)).toBe(false);
    expect(canMutate(errorState(new Error('x')), true)).toBe(false);
    expect(mutationBanReason(offlineState(), true)).toBe('Нет связи с плагином');
    expect(mutationBanReason(loading(), true)).toBe('Данные ещё загружаются');
    expect(mutationBanReason(ready(1), true)).toBeNull();
  });

  it('error state carries the typed tool error', () => {
    const state = errorState(new Error('boom'));
    expect(state.status).toBe('error');
    if (state.status === 'error') expect(state.error.message).toBe('boom');
  });
});