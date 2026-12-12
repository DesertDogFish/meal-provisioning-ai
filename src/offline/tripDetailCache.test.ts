/// <reference types="vitest/globals" />
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { CACHE_TTL_MS, MAX_CACHED_TRIPS, cacheTripDetail, readCachedTripDetail } from './tripDetailCache';

const bundle = (id: string) => ({ trip: { id }, recipes: [], prices: [], manualItems: [] }) as never;
const KEY = (id: string) => 'trip-detail-cache-v1:' + id;
const cachedIds = () => Array.from({ length: localStorage.length })
  .map((_, i) => localStorage.key(i) ?? '')
  .filter((k) => k.startsWith('trip-detail-cache-v1:'))
  .map((k) => k.slice('trip-detail-cache-v1:'.length));

beforeEach(() => localStorage.clear());

describe('tripDetailCache — k1681 п.7: TTL и вытеснение', () => {
  it('хранит не больше MAX_CACHED_TRIPS копий, вытесняя самые старые', () => {
    // Часы шагают, иначе все записи в одну мс и порядок вытеснения неопределён.
    let clock = 1_700_000_000_000;
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => (clock += 1000));
    for (let i = 0; i < MAX_CACHED_TRIPS + 3; i += 1) cacheTripDetail('t' + i, bundle('t' + i));
    spy.mockRestore();
    const ids = cachedIds();
    expect(ids).toHaveLength(MAX_CACHED_TRIPS);
    expect(ids).not.toContain('t0');
    expect(ids).toContain('t' + (MAX_CACHED_TRIPS + 2));
  });

  it('просроченная копия не читается (TTL)', () => {
    localStorage.setItem(KEY('old'), JSON.stringify({ at: Date.now() - CACHE_TTL_MS - 1000, bundle: bundle('old') }));
    expect(readCachedTripDetail('old')).toBeNull();
  });

  it('ошибка записи (квота) журналируется, но не бросает', () => {
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => cacheTripDetail('q', bundle('q'))).not.toThrow();
    expect(warn).toHaveBeenCalled();
    setItem.mockRestore();
    warn.mockRestore();
  });

  it('свежая копия читается с датой', () => {
    cacheTripDetail('fresh', bundle('fresh'));
    const got = readCachedTripDetail('fresh');
    expect(got?.bundle).toBeTruthy();
    expect(typeof got?.at).toBe('number');
  });
});
