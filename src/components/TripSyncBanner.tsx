import { useEffect, useState } from 'react';

import { networkMonitor } from '../sync/NetworkMonitor';
import { syncManager, type SyncState } from '../sync/SyncManager';
import { flushPendingStageWrites, STAGE_EVENT } from '../utils/tripStaging';

import StatusBanner from './StatusBanners';

/**
 * offline-trip-edits: баннер состояния правок похода.
 *
 * Показывает только то, что важно человеку: «нет сети — N изменений сохранены
 * локально», «отправляем», «не ушло — повторить». Данные берутся у `SyncManager`
 * (единый счётчик очереди) и `NetworkMonitor`; своих копий состояния нет.
 */
export default function TripSyncBanner() {
  const [online, setOnline] = useState(() => networkMonitor.isOnline());
  const [state, setState] = useState<SyncState>(() => syncManager.getState());

  useEffect(() => {
    const unsubOnline = networkMonitor.subscribe(setOnline);
    const unsubState = syncManager.subscribe(setState);
    // k1718: «взято»/факт меняют свой dirty-флаг, минуя общую очередь, —
    // пересчитываем счётчик по событию этапа, иначе число осталось бы старым.
    const onStage = () => { void syncManager.refreshPending(); };
    window.addEventListener(STAGE_EVENT, onStage);
    void syncManager.refreshPending();
    return () => {
      unsubOnline();
      unsubState();
      window.removeEventListener(STAGE_EVENT, onStage);
    };
  }, []);

  // Сеть вернулась — сразу досылаем (не ждём таймера/кнопки). Сначала канал
  // этапа («взято»/факт), потом общую очередь: у факта записи в очереди нет.
  useEffect(() => {
    if (online && state.pending > 0 && !state.syncing) {
      void flushPendingStageWrites().then(() => syncManager.forceSync());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- досылка только на смену сети
  }, [online]);

  const pending = state.pending;
  if (online && pending === 0 && !state.syncing) return null;

  const failed = state.lastFailed > 0;
  const tone = !online ? 'offline' : failed ? 'error' : 'pending';
  const text = !online
    ? `Нет сети. ${pending > 0 ? `${pending} ${pair(pending)} ${pending === 1 ? 'сохранено' : 'сохранены'} локально — уйдут при подключении.` : 'Правки сохраняются на устройстве и уйдут при подключении.'}`
    : state.syncing
      ? 'Отправляем изменения…'
      : failed
        ? `Не удалось отправить ${pending} ${pair(pending)}. Проверьте данные и повторите.`
        : `Не отправлено: ${pending}. Досылаем при подключении.`;

  // k3654: плашка вне потока (StatusBanners) — её появление/исчезновение не
  // сдвигает страницу и не уводит кнопку из-под пальца между mousedown и mouseup.
  return (
    <StatusBanner>
      <div className={`trip-sync-banner trip-sync-banner--${tone}`} role="status" aria-live="polite"
           data-testid="trip-sync-banner">
        <span className="trip-sync-banner__text">{text}</span>
        {(pending > 0 || failed) && (
          <button type="button" className="trip-sync-banner__retry" disabled={state.syncing || !online}
                  onClick={() => { void flushPendingStageWrites().then(() => syncManager.forceSync()); }}>
            Повторить
          </button>
        )}
      </div>
    </StatusBanner>
  );
}

function pair(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return 'изменений';
  if (m10 === 1) return 'изменение';
  if (m10 >= 2 && m10 <= 4) return 'изменения';
  return 'изменений';
}
