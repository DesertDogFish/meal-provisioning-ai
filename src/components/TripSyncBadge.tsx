import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import { syncManager, type SyncState } from '../sync/SyncManager';
import { syncQueue } from '../sync/SyncQueue';
import type { SyncQueueItem } from '../db/schema';
import { useOffline } from '../hooks/useOffline';

import './TripSyncBadge.css';

/** k704/k943: индикатор очереди + конфликты с выбором «моё / серверное». */
export default function TripSyncBadge() {
  const { online } = useOffline();
  const [sync, setSync] = useState<SyncState>(() => syncManager.getState());
  const [failedItems, setFailedItems] = useState<SyncQueueItem[]>([]);

  const refreshItems = async () => {
    try {
      const items = await syncQueue.getAll();
      setFailedItems(items.filter((i) => i.lastError));
    } catch { /* очередь недоступна — статус остаётся прежним */ }
  };

  useEffect(() => {
    const un = syncManager.subscribe(setSync);
    void syncManager.refreshPending();
    void refreshItems();
    return un;
  }, []);

  useEffect(() => {
    void refreshItems();
  }, [sync.pending, sync.lastFailed, sync.syncing]);

  const pending = sync.pending;
  const failed = failedItems.length;
  let tone = 'ok';
  let label = 'Синхронизировано';
  if (!online) { tone = 'offline'; label = `Офлайн · в очереди ${pending}`; }
  else if (sync.syncing) { tone = 'sync'; label = 'Синхронизируется…'; }
  else if (failed > 0) { tone = 'error'; label = `Ошибка синхронизации · ${failed}`; }
  else if (pending > 0) { tone = 'pending'; label = `Ждут отправки · ${pending}`; }

  const keepMine = () => { void syncManager.forceSync(); };
  const acceptServer = async (item: SyncQueueItem) => {
    // k943: снимаем локальную правку и просим страницу перечитать серверное состояние.
    await syncQueue.remove(item.id);
    await refreshItems();
    window.dispatchEvent(new CustomEvent('trip:rollback', { detail: { itemId: item.id } }));
  };

  return (
    <div className={`trip-sync trip-sync--${tone}`} data-testid="trip-sync-badge" role="status" aria-live="polite">
      <span className="trip-sync__dot" aria-hidden />
      <span className="trip-sync__label">{label}</span>
      {(pending > 0 || failed > 0) && (
        <button type="button" className="trip-sync__retry" onClick={keepMine}
          disabled={sync.syncing || !online} data-testid="trip-sync-retry">
          <RefreshCw size={13} aria-hidden className={sync.syncing ? 'animate-spin' : undefined} />
          Повторить
        </button>
      )}
      {failed > 0 && (
        <ul className="trip-sync__conflicts" aria-label="Конфликты синхронизации" data-testid="trip-sync-conflicts">
          {failedItems.slice(0, 3).map((item) => (
            <li key={item.id} className="trip-sync__conflict" data-testid={`trip-sync-conflict-${item.id}`}>
              <span className="trip-sync__conflict-text">
                <strong>{item.entityType === 'meal' ? 'Приём' : item.entityType === 'manual' ? 'Позиция' : item.entityType}</strong>
                {' '}({item.action}). Локально: {JSON.stringify(item.payload).slice(0, 120)}
                <br />
                <span className="trip-sync__conflict-server">Сервер: {item.lastError}</span>
              </span>
              <span className="trip-sync__conflict-actions">
                <button type="button" onClick={keepMine} disabled={sync.syncing || !online}
                  data-testid={`trip-sync-keep-${item.id}`}>Оставить моё</button>
                <button type="button" onClick={() => void acceptServer(item)}
                  data-testid={`trip-sync-accept-${item.id}`}>Принять серверное</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
