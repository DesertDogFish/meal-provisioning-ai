import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { networkMonitor } from '../sync/NetworkMonitor';
import { syncManager, type SyncState } from '../sync/SyncManager';

/**
 * Сетевой статус — плашка из макета (`design-lab/net.css`, `.net`).
 *
 * k1553: раньше это была красная полоса «Вы офлайн — изменения сохраняются
 * локально» на всю ширину, инлайн-стилями и без остальных состояний. В макете
 * состояний четыре, и они показывают ровно то, что происходит с очередью:
 *
 *  - `offline` — сети нет, правки копятся локально;
 *  - `sync`    — идёт отправка очереди;
 *  - `error`   — последний прогон оставил записи в очереди (кроме «нет сети»),
 *                рядом кнопка «Повторить»;
 *  - `online`  — только что вернулись в сеть, гаснет само через 2.2 с.
 *
 * Источники состояния — существующие: `networkMonitor` и `syncManager`.
 */
type NetState = 'offline' | 'sync' | 'error' | 'online';

const TEXT: Record<NetState, string> = {
  offline: 'Нет связи · изменения сохранятся',
  sync: 'Синхронизируем…',
  error: 'Не удалось отправить · повторить',
  online: 'Снова на связи',
};

/** Сколько держим «Снова на связи» после восстановления сети (как в макете). */
const ONLINE_FLASH_MS = 2200;

export default function NetworkStatus() {
  const [online, setOnline] = useState(networkMonitor.isOnline());
  const [sync, setSync] = useState<SyncState>(syncManager.getState());
  const [justReconnected, setJustReconnected] = useState(false);
  const wasOnline = useRef(online);

  useEffect(() => networkMonitor.subscribe(setOnline), []);
  useEffect(() => syncManager.subscribe(setSync), []);

  useEffect(() => {
    const was = wasOnline.current;
    wasOnline.current = online;
    if (online && !was) {
      setJustReconnected(true);
      const timer = setTimeout(() => setJustReconnected(false), ONLINE_FLASH_MS);
      return () => clearTimeout(timer);
    }
    if (!online) setJustReconnected(false);
    return undefined;
  }, [online]);

  let state: NetState | null = null;
  if (!online) state = 'offline';
  else if (sync.syncing) state = 'sync';
  else if (sync.pending > 0 && sync.lastOutcome === 'remaining') state = 'error';
  else if (justReconnected) state = 'online';

  if (state === null) return null;

  // k1707 (срез C): в офлайне и ошибке плашка ведёт на экран синхронизации
  // (кроме кнопки «Повторить» — она остаётся действием над очередью).
  const openSync = state === 'offline' || state === 'error';

  return (
    <div
      className="net is-on"
      data-state={state}
      role="status"
      aria-live="polite"
      data-testid="network-status"
    >
      {openSync ? (
        <Link
          to="/sync"
          data-testid="network-status-sync-link"
          title="Открыть экран синхронизации"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minWidth: 0, color: 'inherit', textDecoration: 'none' }}
        >
          <span className="net-dot" aria-hidden="true" />
          <span className="net-text">{TEXT[state]}</span>
        </Link>
      ) : (
        <>
          <span className="net-dot" aria-hidden="true" />
          <span className="net-text">{TEXT[state]}</span>
        </>
      )}
      <button
        type="button"
        className="net-retry"
        hidden={state !== 'error'}
        onClick={() => { void syncManager.forceSync(); }}
      >
        Повторить
      </button>
    </div>
  );
}
