import { useEffect, useState, useSyncExternalStore } from 'react';

import { networkMonitor } from '../sync/NetworkMonitor';
import { syncManager, type SyncState } from '../sync/SyncManager';

/**
 * Один статус приложения для всех индикаторов (k2453, BUG-2/BUG-3).
 *
 * Зачем: точку у знака «Провиант», плашку сети и офлайн-баннеры раньше считали
 * три разных места по-своему. Точка при этом «всегда зелёная»: синк-состояние
 * обновлялось только на монтировании, а платформенный «офлайн» не будил
 * подписчиков. Здесь ОДНА выводная функция и ОДНИ подписки:
 *   online — networkMonitor (navigator.onLine + Capacitor);
 *   sync   — SyncManager (очередь, прогон, застрявшие, ожидание входа).
 */

/** Статус точки у знака «Провиант» — 6 состояний макета (sync.js:345-366). */
export type BrandStatus = 'online' | 'pending' | 'syncing' | 'offline' | 'error' | 'auth';

export const BRAND_STATUS_TITLE: Record<BrandStatus, string> = {
  online: 'Синхронизация: всё отправлено',
  pending: 'Синхронизация: правки ждут отправки',
  syncing: 'Синхронизация: идёт отправка',
  offline: 'Синхронизация: нет связи',
  error: 'Синхронизация: есть проблемы',
  auth: 'Синхронизация: нужен вход',
};

/** Сигналы синка, которых достаточно для статуса (не весь SyncState). */
export type SyncSignals = Pick<SyncState, 'syncing' | 'pending' | 'stuckCount' | 'authWaiting'>;

/**
 * Статус точки. Нет сети — главнее всего: и «идёт отправка» (она оборвалась),
 * и «всё отправлено» в офлайне врут.
 */
export function deriveBrandStatus(online: boolean, s: SyncSignals): BrandStatus {
  if (!online) return 'offline';
  if (s.syncing) return 'syncing';
  if (s.authWaiting > 0) return 'auth';
  if (s.stuckCount > 0) return 'error';
  if (s.pending > 0) return 'pending';
  return 'online';
}

/** Что показывает плашка сети (4 состояния макета net.css). */
export type NetworkPillState = 'offline' | 'sync' | 'error' | 'online';

/**
 * Плашка сети из ТОГО ЖЕ статуса, что и точка: они не могут разойтись в
 * вопросе «есть ли сеть». Ошибка очереди видна и там, и там; «Снова на связи»
 * не показывается, пока статус офлайн.
 */
export function deriveNetworkPillState(
  status: BrandStatus,
  sync: Pick<SyncState, 'pending' | 'lastOutcome'>,
  justReconnected: boolean,
): NetworkPillState | null {
  if (status === 'offline') return 'offline';
  if (status === 'syncing') return 'sync';
  if (status === 'error' || status === 'auth') return 'error';
  if (sync.pending > 0 && sync.lastOutcome === 'remaining') return 'error';
  if (justReconnected) return 'online';
  return null;
}

const subscribeOnline = (onChange: () => void) => networkMonitor.subscribe(onChange);
const getOnline = () => networkMonitor.isOnline();

/** Состояние сети + синка + выведенный статус. Одна подписка на оба источника. */
export function useAppStatus(): { online: boolean; sync: SyncState; status: BrandStatus } {
  const online = useSyncExternalStore(subscribeOnline, getOnline, getOnline);
  const [sync, setSync] = useState<SyncState>(() => syncManager.getState());
  useEffect(() => syncManager.subscribe(setSync), []);
  return { online, sync, status: deriveBrandStatus(online, sync) };
}
