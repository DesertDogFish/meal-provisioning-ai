import { useSyncExternalStore } from 'react';

import { isOfflineMode } from '../repositories/RepositoryFactory';
import { networkMonitor } from '../sync/NetworkMonitor';

/**
 * Единственное мнение о сети для UI (k2453, BUG-3).
 *
 * Источник правды — `networkMonitor` (navigator.onLine + платформенный
 * Capacitor-плагин). Раньше хук держал СВОЮ копию online и мог переключить её
 * подсказкой `probeOnline()` мимо монитора: баннер «вы офлайн» говорил одно,
 * а точка статуса и плашка сети — другое. Теперь копии нет: хук подписан на
 * монитор, и все индикаторы/баннеры читают одно и то же значение.
 *
 * k430: стартовое значение — синхронная подсказка монитора (navigator.onLine),
 * а не «всегда онлайн»: на устройстве без сети плашка должна быть с первого
 * кадра, а не после первого запроса в никуда.
 */
const subscribe = (onChange: () => void) => networkMonitor.subscribe(onChange);
const getOnline = () => networkMonitor.isOnline();

export function useOffline() {
  const online = useSyncExternalStore(subscribe, getOnline, getOnline);
  // offlineMode выводится из того же online (isOfflineMode читает монитор),
  // а не хранится второй копией, которая могла разойтись.
  const offlineMode = isOfflineMode();
  return { online, offlineMode };
}
