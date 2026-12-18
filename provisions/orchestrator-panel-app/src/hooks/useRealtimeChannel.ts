/* Хук канала плагина: события подписчику, состояние связи и отсутствие дублей.
   Логика подписки - в api/realtimeClient, здесь только привязка к жизненному циклу React. */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  createRealtimeClient,
  type ChannelState,
  type ChannelTransport,
  type RealtimeClient,
} from '../api/realtimeClient';
import type { EventEnvelope } from '../api/types';

export interface UseRealtimeChannelOptions {
  enabled?: boolean;
  /** Курсор прошлой сессии: подписка продолжит с последнего применённого события. */
  initialCursor?: number | null;
  retryBaseMs?: number;
  retryMaxMs?: number;
  /** Проверка связи для офлайн-состояния (по умолчанию navigator.onLine). */
  isOnline?: () => boolean;
}

export interface RealtimeChannelHandle {
  state: ChannelState;
  /** Курсор последнего доставленного события - его же можно отдать новой подписке. */
  cursor: () => number | null;
  /** Переподключиться сейчас (кнопка «Повторить»). */
  retry: () => void;
}

/**
 * Подписка на канал плагина на время жизни компонента: размонтирование отписывает,
 * повторный рендер не пересоздаёт подписку и не доставляет событие дважды.
 * transport и options-функции должны быть стабильными (useMemo/useCallback).
 */
export function useRealtimeChannel(
  transport: ChannelTransport,
  onEvents: (events: EventEnvelope[]) => void,
  options: UseRealtimeChannelOptions = {},
): RealtimeChannelHandle {
  const [state, setState] = useState<ChannelState>('idle');
  const eventsRef = useRef(onEvents);
  eventsRef.current = onEvents;
  // Опции-функции читаются при создании подписки: новый inline-callback не рвёт живой канал.
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const clientRef = useRef<RealtimeClient | null>(null);
  const { enabled = true, initialCursor } = options;

  useEffect(() => {
    if (!enabled) {
      setState('idle');
      return;
    }
    const current = optionsRef.current;
    const client = createRealtimeClient({
      transport,
      onEvents: (events) => eventsRef.current(events),
      onState: (next) => setState(next),
      initialCursor,
      retryBaseMs: current.retryBaseMs,
      retryMaxMs: current.retryMaxMs,
      isOnline: current.isOnline,
    });
    clientRef.current = client;
    client.start();
    return () => {
      client.stop();
      clientRef.current = null;
    };
  }, [transport, enabled, initialCursor]);

  const retry = useCallback(() => clientRef.current?.retry(), []);
  const cursor = useCallback(() => clientRef.current?.cursor() ?? null, []);

  return { state, cursor, retry };
}