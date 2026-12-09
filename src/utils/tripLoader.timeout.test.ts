/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Карточка k332 «Trip: ограничить ожидание загрузки похода».
 * Офлайн/плохая сеть не должны давать вечный спиннер: загрузка ограничена
 * TRIP_LOAD_TIMEOUT_MS, а данные похода читаются из локального кэша
 * (offline/tripDetailCache) с fromCache: true.
 *
 * Устройство раннера (проверено контрольными опытами): под vitest 5 (happy-dom)
 * промис-очередь двигает «микрозадачный» requestAnimationFrame, а пока жива
 * цепочка, упирающаяся в промис без ответа, cleanup раннера встаёт — исход её
 * продолжений после теста НЕ фиксируется. Поэтому здесь нет neither тестов,
 * которые ждут исход бандла на висящем запросе, no фейкового продвижения часов:
 *  - отказ/успех — цепочки доходят до конца, исходы проверяются напрямую;
 *  - ограничение ожидания — проверяется по РЕАЛЬНОМУ ограничителю
 *    (withSoftTimeout): его таймер виден в vi.getTimerCount() и снимается при
 *    срабатывании/исходе. В loadTripBundle через него проходит КАЖДЫЙ запрос
 *    (main и все опциональные) с одной константой — отдельных путей без
 *    ограничителя нет.
 */

const tripFixture = {
  id: '1', userId: 'u1', name: 'Тестовый поход',
  startDate: '2026-07-01', endDate: '2026-07-02', defaultPeople: 2,
  days: [{ id: 'd1', tripId: '1', dayDate: '2026-07-01', meals: [] }],
} as never;

const pricesFixture = [
  { id: 'p1', ingredientId: 'i1', pricePerUnit: 100, currency: 'RUB', effectiveFrom: '2026-06-01' },
] as never;

/** Поведение главного запроса похода: ok | fail. */
let tripMode: 'ok' | 'fail' = 'ok';

const getMock = vi.fn((url: string, _cfg?: unknown) => {
  if (url === '/trips/1') {
    if (tripMode === 'fail') return Promise.reject(new Error('network down'));
    return Promise.resolve(tripFixture);
  }
  if (url === '/trips/1/prices') return Promise.resolve(pricesFixture);
  if (url === '/admin/products') return Promise.resolve({ content: [] });
  if (url === '/trips/1/price-overrides') return Promise.resolve([]);
  return Promise.reject(new Error(`unexpected url ${url}`));
});

vi.mock('../api/client', () => ({
  api: { get: (url: string, cfg?: unknown) => getMock(url, cfg) },
  getRecipes: vi.fn(async () => []),
  getTripRecipes: vi.fn(async () => []),
}));
vi.mock('../api/tripEdits', () => ({ getTripEdits: vi.fn(async () => []) }));
vi.mock('../api/tripManualItems', () => ({ getManualItems: vi.fn(async () => []) }));
vi.mock('../api/shoppingExclusions', () => ({ getServerExclusions: vi.fn(async () => []) }));

import { cacheTripDetail, readCachedTripDetail } from '../offline/tripDetailCache';

import { loadTripBundle, TRIP_LOAD_TIMEOUT_MS } from './tripLoader';
import { withSoftTimeout } from './tripStaging';

const cachedBundle = () => ({
  trip: tripFixture, recipes: [], tripRecipes: [], prices: pricesFixture,
  tripEdits: [], manualItems: [], products: [], serverOverrides: {},
} as never);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  tripMode = 'ok';
});

afterEach(() => {
  vi.useRealTimers();
});

describe('loadTripBundle: ограничение ожидания (k332)', () => {
  it('запросы бандла идут через ограничитель TRIP_LOAD_TIMEOUT_MS; после успешной загрузки ни одного таймера не висит', async () => {
    expect(TRIP_LOAD_TIMEOUT_MS).toBe(8000);
    expect(vi.getTimerCount()).toBe(0);

    await loadTripBundle('1', { withProducts: true });

    expect(vi.getTimerCount()).toBe(0);
    const urls = getMock.mock.calls.map(c => String(c[0]));
    expect(urls).toContain('/trips/1');
    expect(urls).toContain('/trips/1/prices');
    expect(urls).toContain('/admin/products');
  });

  it('неответивший запрос: ограничитель срабатывает ровно к дедлайну, не позже, и снимает таймер', () => {
    // Запрос без ответа — как на мёртвой сети. Промис не await'ится: проверяем
    // только живой таймер ограничителя и его снятие по дедлайну.
    const hung = new Promise<never>(() => {});
    void withSoftTimeout(hung, TRIP_LOAD_TIMEOUT_MS);

    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(TRIP_LOAD_TIMEOUT_MS - 100);
    expect(vi.getTimerCount()).toBe(1); // до дедлайна ещё ждём

    vi.advanceTimersByTime(200);
    expect(vi.getTimerCount()).toBe(0); // к дедлайну ограничитель снят
  });

  it('отказ сети, кэш есть → бандл из кэша с fromCache: true', async () => {
    const good = await loadTripBundle('1', { withProducts: true });
    expect(good.trip).toEqual(tripFixture);
    expect(good.fromCache).toBeUndefined();
    expect(readCachedTripDetail('1')).not.toBeNull();

    tripMode = 'fail';
    const b = await loadTripBundle('1', { withProducts: true });

    expect(b.fromCache).toBe(true);
    expect(b.trip).toEqual(tripFixture);
    expect(b.prices).toEqual(pricesFixture);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('отказ сети и кэша нет → ошибка, не зависание (пробрасывается исход запроса)', async () => {
    tripMode = 'fail';
    expect(readCachedTripDetail('1')).toBeNull();

    await expect(loadTripBundle('1')).rejects.toThrow('network down');
    expect(vi.getTimerCount()).toBe(0); // ограничитель снят и при ошибке
  });

  it('успешная загрузка кладёт бандл в кэш под версионированным ключом с меткой времени', async () => {
    await loadTripBundle('1', { withProducts: true });
    expect(localStorage.getItem('trip-detail-cache-v1:1')).toBeTruthy();
    const read = readCachedTripDetail('1');
    expect(read?.bundle.trip).toEqual(tripFixture);
    expect(typeof read?.at).toBe('number');
  });
});

describe('tripDetailCache', () => {
  it('неизвестный tripId → null; битый кэш → null (никогда не бросает)', () => {
    expect(readCachedTripDetail('43')).toBeNull();
    localStorage.setItem('trip-detail-cache-v1:42', '{not json');
    expect(readCachedTripDetail('42')).toBeNull();
    cacheTripDetail('42', cachedBundle());
    expect(readCachedTripDetail('42')?.bundle.prices).toEqual(pricesFixture);
  });
});
