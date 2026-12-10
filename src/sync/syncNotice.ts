/**
 * k1651 (P1): уведомление о снятой с очереди правке, которая не лечится повтором.
 *
 * Например, 409 `EXCLUDED_FROM_SHOPPING` (чек по позиции, которую исключили из
 * закупки): сервер отклонил правку, ретрай бессмысленен. Раньше запись висела в
 * очереди с `lastError` вечно, а вместо причины поднималась модалка конкурентной
 * правки. Теперь `SyncManager` снимает такую запись и говорит причину тостом.
 */
type Listener = (message: string) => void;

const listeners = new Set<Listener>();

export function notifySyncDropped(message: string): void {
  for (const listener of [...listeners]) {
    try {
      listener(message);
    } catch {
      // подписчик упал — остальные уведомление всё равно получат
    }
  }
}

export function subscribeSyncDropped(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
