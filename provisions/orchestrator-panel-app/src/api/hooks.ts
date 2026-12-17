/* React-хуки слоя данных: запрос с состояниями S10, оптимистичное действие,
   realtime-подписка и статус связи. Логика - в чистых модулях рядом, здесь только
   привязка к жизненному циклу React. */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { offlineError, type ToolError } from './errors';
import { runOptimistic, type OptimisticAction } from './optimistic';
import { createRealtimeClient, type EventSource, type RealtimeClient, type RealtimeState } from './realtime';
import { loading, queryReducer, type ScreenState } from './screenState';
import type { EventEnvelope } from './types';

/* ---------- загрузка данных ---------- */

export interface AsyncQuery<T> {
  state: ScreenState<T>;
  reload: () => void;
}

function isEmptyData(data: unknown): boolean {
  return Array.isArray(data) && data.length === 0;
}

export interface AsyncQueryOptions<T> {
  enabled?: boolean;
  /** Что считать пустым состоянием; по умолчанию пустой массив. */
  emptyWhen?: (data: T) => boolean;
}

/**
 * Запрос с состояниями loading/empty/error и повтором. deps - как у useEffect:
 * load может быть новой лямбдой каждый рендер, перезапрос идёт по deps.
 */
export function useAsyncQuery<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
  options: AsyncQueryOptions<T> = {},
): AsyncQuery<T> {
  const [state, setState] = useState<ScreenState<T>>(() => loading());
  const [nonce, setNonce] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const emptyWhenRef = useRef(options.emptyWhen ?? isEmptyData);
  emptyWhenRef.current = options.emptyWhen ?? isEmptyData;
  const enabled = options.enabled ?? true;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState((prev) => queryReducer(prev, { type: 'start' }));
    loadRef.current().then(
      (data) => {
        if (cancelled) return;
        setState(queryReducer(loading<T>(), emptyWhenRef.current(data) ? { type: 'empty' } : { type: 'success', data }));
      },
      (error: unknown) => {
        if (cancelled) return;
        setState((prev) => queryReducer(prev, { type: 'error', error }));
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps задаёт вызывающий: load намеренно не в списке
  }, [enabled, nonce, ...deps]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  return { state, reload };
}

/* ---------- оптимистичные действия ---------- */

export interface OptimisticHandle<S> {
  state: S;
  pending: boolean;
  run<R>(action: OptimisticAction<S, R>): Promise<R>;
  reset(next: S): void;
}

export interface OptimisticOptions<S> {
  /** Отказ до старта (офлайн): вернуть ошибку или null. */
  canRun?: () => ToolError | null;
  onError?: (error: unknown, restored: S) => void;
}

export function useOptimistic<S>(initial: S, options: OptimisticOptions<S> = {}): OptimisticHandle<S> {
  const [state, setState] = useState(initial);
  const [pending, setPending] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const run = useCallback(async <R,>(action: OptimisticAction<S, R>): Promise<R> => {
    setPending((value) => value + 1);
    try {
      return await runOptimistic(action, {
        get: () => stateRef.current,
        set: (next) => {
          stateRef.current = next;
          setState(next);
        },
        canRun: () => optionsRef.current.canRun?.() ?? null,
        onError: (error, restored) => optionsRef.current.onError?.(error, restored),
      });
    } finally {
      setPending((value) => value - 1);
    }
  }, []);

  return { state, pending: pending > 0, run, reset: setState };
}

/* ---------- realtime ---------- */

export interface UseRealtimeOptions {
  enabled?: boolean;
  intervalMs?: number;
  limit?: number;
  initialCursor?: number | null;
}

export interface RealtimeHandle {
  state: RealtimeState;
  retry: () => void;
  cursor: () => number | null;
}

/**
 * Подписка на события с курсором. source должен быть стабильным (useMemo):
 * новый объект каждый рендер пересоздаёт подписку.
 */
export function useRealtime(
  source: EventSource,
  onEvents: (events: EventEnvelope[]) => void,
  options: UseRealtimeOptions = {},
): RealtimeHandle {
  const [state, setState] = useState<RealtimeState>('idle');
  const eventsRef = useRef(onEvents);
  eventsRef.current = onEvents;
  const clientRef = useRef<RealtimeClient | null>(null);
  const { enabled = true, intervalMs, limit, initialCursor } = options;

  useEffect(() => {
    if (!enabled) return;
    const client = createRealtimeClient({
      source,
      onEvents: (events) => eventsRef.current(events),
      onState: (next) => setState(next),
      intervalMs,
      limit,
      initialCursor,
    });
    clientRef.current = client;
    client.start();
    return () => {
      client.stop();
      clientRef.current = null;
    };
  }, [source, enabled, intervalMs, limit, initialCursor]);

  return {
    state,
    retry: () => {
      void clientRef.current?.pollOnce();
    },
    cursor: () => clientRef.current?.cursor() ?? null,
  };
}

/* ---------- связь ---------- */

const onlineListeners = new Set<() => void>();

function subscribeOnline(listener: () => void): () => void {
  onlineListeners.add(listener);
  if (typeof window !== 'undefined' && onlineListeners.size === 1) {
    window.addEventListener('online', notifyOnline);
    window.addEventListener('offline', notifyOnline);
  }
  return () => {
    onlineListeners.delete(listener);
    if (typeof window !== 'undefined' && onlineListeners.size === 0) {
      window.removeEventListener('online', notifyOnline);
      window.removeEventListener('offline', notifyOnline);
    }
  };
}

function notifyOnline(): void {
  for (const listener of onlineListeners) listener();
}

function onlineSnapshot(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeOnline, onlineSnapshot, () => true);
}

/** Готовый отказ для useOptimistic({canRun}) - запрет мутаций без связи. */
export function useOfflineGuard(): () => ToolError | null {
  const online = useOnlineStatus();
  return useCallback(() => (online ? null : offlineError()), [online]);
}
