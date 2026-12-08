import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import { syncManager, type SyncState } from '../sync/SyncManager';
import { syncQueue } from '../sync/SyncQueue';
import { useOffline } from '../hooks/useOffline';

import './TripSyncBadge.css';

/**
 * k704: индикатор очереди на экране похода — офлайн / синхронизируется /
 * ошибка, счётчик и ручной повтор. Без блокирующих модалок.
 */
export default function TripSyncBadge() {
  const { online } = useOffline();
  const [sync, setSync] = useState<SyncState>(() => syncManager.getState());
  const [failed, setFailed] = useState(0);

  useEffect(() => {
    const un = syncManager.subscribe(setSync);
    void syncManager.refreshPending();
    return un;
  }, []);

  useEffect(() => {
    let alive = true;
    void syncQueue.getAll().then((items) => {
      if (alive) setFailed(items.filter((i) => i.lastError).length);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [sync.pending, sync.lastFailed, sync.syncing]);

  const pending = sync.pending;
  let tone = 'ok';
  let label = 'Синхронизировано';
  if (!online) { tone = 'offline'; label = `Офлайн · в очереди ${pending}`; }
  else if (sync.syncing) { tone = 'sync'; label = 'Синхронизируется…'; }
  else if (failed > 0) { tone = 'error'; label = `Ошибка синхронизации · ${failed}`; }
  else if (pending > 0) { tone = 'pending'; label = `Ждут отправки · ${pending}`; }

  return (
    <div className={`trip-sync trip-sync--${tone}`} data-testid="trip-sync-badge" role="status" aria-live="polite">
      <span className="trip-sync__dot" aria-hidden />
      <span className="trip-sync__label">{label}</span>
      {(pending > 0 || failed > 0) && (
        <button
          type="button"
          className="trip-sync__retry"
          onClick={() => void syncManager.forceSync()}
          disabled={sync.syncing || !online}
          data-testid="trip-sync-retry"
        >
          <RefreshCw size={13} aria-hidden className={sync.syncing ? 'animate-spin' : undefined} />
          Повторить
        </button>
      )}
    </div>
  );
}
