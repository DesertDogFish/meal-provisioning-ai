import { describe, expect, it } from 'vitest';

import type { SyncState } from '../sync/SyncManager';

import {
  BRAND_STATUS_TITLE,
  deriveBrandStatus,
  deriveNetworkPillState,
  type BrandStatus,
} from './useAppStatus';

/**
 * k2453 (BUG-2/BUG-3): статус точки у знака и плашка сети выводятся из ОДНИХ
 * сигналов (networkMonitor + SyncManager), и офлайн не может выглядеть «всё
 * отправлено». Тесты чистого вывода: без DOM, полный перебор статусов.
 */

const sync = (over: Partial<SyncState> = {}): SyncState => ({
  syncing: false,
  pending: 0,
  lastRunAt: null,
  lastSent: 0,
  lastFailed: 0,
  lastDropped: 0,
  lastOutcome: null,
  stuckCount: 0,
  authWaiting: 0,
  currentItemId: null,
  runTotal: 0,
  runDone: 0,
  nextRunAt: null,
  ...over,
});

describe('deriveBrandStatus — точка у знака', () => {
  it.each([
    ['online', {}, true],
    ['pending', { pending: 2 }, true],
    ['syncing', { syncing: true }, true],
    ['offline', {}, false],
    ['error', { stuckCount: 1 }, true],
    ['auth', { authWaiting: 1 }, true],
  ] as const)('статус %s', (expected, patch, online) => {
    expect(deriveBrandStatus(online, sync(patch))).toBe(expected);
  });

  it('нет сети главнее любого статуса синка: офлайн не выглядит «идёт отправка»/«всё отправлено»', () => {
    for (const patch of [{}, { syncing: true }, { pending: 3 }, { stuckCount: 1 }, { authWaiting: 1 }]) {
      expect(deriveBrandStatus(false, sync(patch))).toBe('offline');
    }
  });

  it('подписи у всех шести статусов разные', () => {
    const titles = Object.values(BRAND_STATUS_TITLE);
    expect(titles).toHaveLength(6);
    expect(new Set(titles).size).toBe(6);
  });
});

describe('deriveNetworkPillState — плашка сети не спорит с точкой', () => {
  const statuses: BrandStatus[] = ['online', 'pending', 'syncing', 'offline', 'error', 'auth'];

  it.each(statuses)('статус %s: «нет связи» в плашке ровно тогда же, когда в точке', (status) => {
    const pill = deriveNetworkPillState(status, sync(), true);
    expect(pill === 'offline').toBe(status === 'offline');
    if (status === 'offline') expect(pill).not.toBe('online');
  });

  it('застрявшие правки видны и красной точкой, и ошибкой в плашке', () => {
    expect(deriveNetworkPillState('error', sync(), false)).toBe('error');
  });

  it('очередь без ошибки не рисует плашку', () => {
    expect(deriveNetworkPillState('pending', sync({ pending: 2 }), false)).toBeNull();
  });

  it('неудачный прогон с остатком в очереди — ошибка, даже если точка ещё «pending»', () => {
    expect(deriveNetworkPillState('pending', sync({ pending: 2, lastOutcome: 'remaining' }), false)).toBe('error');
  });

  it('«снова на связи» гаснет, когда точка перестала быть online', () => {
    expect(deriveNetworkPillState('online', sync(), true)).toBe('online');
    expect(deriveNetworkPillState('offline', sync(), true)).toBe('offline');
  });
});
