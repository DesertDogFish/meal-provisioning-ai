import { useState, useEffect } from 'react';

import { networkMonitor, probeOnline } from '../sync/NetworkMonitor';
import { isOfflineMode } from '../repositories/RepositoryFactory';

/**
 * k430: стартовое значение — синхронная подсказка networkMonitor (navigator.onLine),
 * а не «всегда онлайн»: на устройстве без сети плашка «вы офлайн» должна быть
 * с первого кадра, а не после первого запроса в никуда.
 *
 * Вдобавок один раз асинхронно уточняем статус (Capacitor/нативная обёртка),
 * если navigator.onLine говорит «онлайн», а платформа — «нет».
 */
export function useOffline() {
  const [online, setOnline] = useState(networkMonitor.isOnline());
  const [offlineMode, setOfflineMode] = useState(isOfflineMode());

  useEffect(() => {
    const unsub = networkMonitor.subscribe((o) => {
      setOnline(o);
      setOfflineMode(isOfflineMode());
    });
    let cancelled = false;
    // Без сети — плашка «вы офлайн» сразу; «сеть есть» ждём от networkMonitor
    // (probeOnline по умолчанию возвращает «допустимо», а не «точно онлайн»).
    void probeOnline().then((o) => {
      if (!cancelled && o === false) setOnline(false);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  return { online, offlineMode };
}
