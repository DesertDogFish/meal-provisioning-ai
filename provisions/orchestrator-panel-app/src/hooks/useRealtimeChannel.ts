/* Хук канала плагина: события подписчику, состояние связи и отсутствие дублей.
   Логика подписки - в api/realtimeClient, здесь только привязка к жизненному циклу React.
   usePanelRealtime добавляет выбор источника: mux-канал плагина, а при обрыве - поллинг. */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import {
  createMuxTransport,
  createPollingTransport,
  createRealtimeClient,
  type ChannelState,
  type ChannelTransport,
  type MuxChannel,
  type RealtimeClient,
} from '../api/realtimeClient';
import type { EventSource, Scheduler } from '../api/realtime';
import type { EventEnvelope } from '../api/types';

export interface UseRealtimeChannelOptions {
  enabled?: boolean;
  /** Курсор прошлой сессии: подписка продолжит с последнего применённого события. */
  initialCursor?: number | null;
  retryBaseMs?: number;
  retryMaxMs?: number;
  /** Планировщик таймеров переподключения: тесты двигают его вручную. */
  scheduler?: Scheduler;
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
      scheduler: current.scheduler,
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

/* ---------- общий realtime экрана: mux + фолбэк поллинг ---------- */

/** Строки без дублей по id: остаётся последняя версия, порядок - первого появления. */
export function dedupeById<T extends { id: string }>(items: readonly T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of items) byId.set(item.id, item);
  return [...byId.values()];
}

/** Источники realtime для экрана: mux-канал плагина и/или поллинг log_tail. */
export interface PanelRealtimeSource {
  /** Открыть логический канал mux DSH; нет - экран остаётся на поллинге. */
  openMux?: () => MuxChannel;
  /** Источник поллинга log_tail - фолбэк, когда mux-канал недоступен или оборвался. */
  events?: EventSource;
  /** Фильтр событий серверного канала. */
  kinds?: string[];
  /** Интервал поллинга, мс; по умолчанию - как у createPollingTransport (3000). */
  pollIntervalMs?: number;
}

export interface UsePanelRealtimeOptions extends PanelRealtimeSource {
  enabled?: boolean;
  initialCursor?: number | null;
  retryBaseMs?: number;
  retryMaxMs?: number;
  scheduler?: Scheduler;
  isOnline?: () => boolean;
  /** События без дублей: id строго больше доставленного курсора. */
  onEvents: (events: EventEnvelope[]) => void;
}

export type RealtimeSource = 'mux' | 'polling';

export interface PanelRealtimeHandle {
  /** Состояние активного источника: mux, а на время обрыва - поллинга. */
  state: ChannelState;
  /** Откуда идут события сейчас; null - канал выключен. */
  source: RealtimeSource | null;
  /** Курсор последнего доставленного события - общий для mux и поллинга. */
  cursor: () => number | null;
  retry: () => void;
}

/** Пустой транспорт: канал выключен, подписки нет. */
const NO_TRANSPORT: ChannelTransport = { connect: () => ({ close: () => undefined }) };

/**
 * Realtime экрана: mux-канал плагина, а пока он offline/reconnecting - поллинг
 * с тем же общим курсором. Курсор не даёт доставить событие дважды, когда оба
 * источника живы, и продолжает добор после переподключения.
 */
export function usePanelRealtime(options: UsePanelRealtimeOptions): PanelRealtimeHandle {
  const {
    enabled = true,
    openMux,
    events,
    kinds,
    pollIntervalMs,
    initialCursor = null,
    retryBaseMs,
    retryMaxMs,
    scheduler,
    isOnline,
    onEvents,
  } = options;
  const onEventsRef = useRef(onEvents);
  onEventsRef.current = onEvents;
  const cursorRef = useRef<number | null>(initialCursor);
  const kindsKey = kinds?.join('\u0000') ?? '';

  const muxTransport = useMemo(
    () => (openMux ? createMuxTransport({ open: openMux, ...(kinds ? { kinds } : {}) }) : null),
    // kinds сравнивается по содержимому: новый массив с теми же значениями не рвёт подписку.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openMux, kindsKey],
  );

  const pollTransport = useMemo(() => {
    if (!events) return null;
    const inner = createPollingTransport({
      source: events,
      ...(pollIntervalMs === undefined ? {} : { intervalMs: pollIntervalMs }),
    });
    // Попытка стартует с общего курсора: после mux-разрыва добор не повторяет доставленное.
    return {
      connect: (since, handlers) => inner.connect(cursorRef.current ?? since, handlers),
    } satisfies ChannelTransport;
  }, [events, pollIntervalMs]);

  const deliver = useCallback((batch: EventEnvelope[]) => {
    const fresh: EventEnvelope[] = [];
    for (const event of batch) {
      if (cursorRef.current !== null && event.id <= cursorRef.current) continue;
      cursorRef.current = event.id;
      fresh.push(event);
    }
    if (fresh.length) onEventsRef.current(fresh);
  }, []);

  const hasSources = muxTransport !== null || pollTransport !== null;
  const mux = useRealtimeChannel(muxTransport ?? pollTransport ?? NO_TRANSPORT, deliver, {
    enabled: enabled && hasSources,
    initialCursor,
    retryBaseMs,
    retryMaxMs,
    scheduler,
    isOnline,
  });

  const canFallback = muxTransport !== null && pollTransport !== null;
  const fallback = canFallback && (mux.state === 'offline' || mux.state === 'reconnecting');
  const poll = useRealtimeChannel(pollTransport ?? NO_TRANSPORT, deliver, {
    enabled: enabled && pollTransport !== null && (muxTransport === null || fallback),
    initialCursor,
    retryBaseMs,
    retryMaxMs,
    scheduler,
    isOnline,
  });

  const onFallback = muxTransport !== null && fallback && pollTransport !== null;
  const source: RealtimeSource | null = !enabled || !hasSources
    ? null
    : muxTransport === null || onFallback
      ? 'polling'
      : 'mux';

  const retry = useCallback(() => {
    if (onFallback) poll.retry();
    else mux.retry();
  }, [onFallback, poll.retry, mux.retry]);

  const cursor = useCallback(() => cursorRef.current, []);

  return {
    state: onFallback ? poll.state : mux.state,
    source,
    cursor,
    retry,
  };
}

/** Подпись, подсказка и стиль бейджа состояния канала - общие для экранов. */
export interface RealtimeBadge {
  label: string;
  title: string;
  style: CSSProperties;
}

const BADGE_BASE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  height: 20,
  padding: '0 6px',
  borderRadius: 'var(--r-chip)',
  fontSize: 'var(--fs-micro)',
  lineHeight: 'var(--lh-micro)',
  fontWeight: 600,
  whiteSpace: 'nowrap',
};

const BADGE_TONES: Record<'muted' | 'accent' | 'success' | 'warning' | 'danger', CSSProperties> = {
  muted: { background: 'var(--surface-2)', color: 'var(--text-muted)' },
  accent: { background: 'var(--accent-soft)', color: 'var(--accent-ink)' },
  success: { background: 'var(--success-soft)', color: 'var(--success-ink)' },
  warning: { background: 'var(--warning-soft)', color: 'var(--warning-ink)' },
  danger: { background: 'var(--danger-soft)', color: 'var(--danger-ink)' },
};

export function realtimeBadge(state: ChannelState, source: RealtimeSource | null): RealtimeBadge {
  if (source === null) {
    return { label: 'канал выкл', title: 'Realtime-канал не подключён', style: { ...BADGE_BASE, ...BADGE_TONES.muted } };
  }
  const via = source === 'polling' ? 'поллинг' : 'mux';
  switch (state) {
    case 'connected':
      return {
        label: source === 'polling' ? 'live · поллинг' : 'live',
        title: 'Realtime: ' + via + ' подключён',
        style: { ...BADGE_BASE, ...BADGE_TONES.success },
      };
    case 'connecting':
      return {
        label: 'подключение',
        title: 'Realtime: подключаемся (' + via + ')',
        style: { ...BADGE_BASE, ...BADGE_TONES.accent },
      };
    case 'reconnecting':
      return {
        label: source === 'polling' ? 'поллинг' : 'переподключение',
        title: 'Realtime: связь потеряна, переподключаемся (' + via + ')',
        style: { ...BADGE_BASE, ...BADGE_TONES.warning },
      };
    case 'offline':
      return {
        label: source === 'polling' ? 'offline · поллинг' : 'offline',
        title: 'Realtime: нет связи (' + via + ')',
        style: { ...BADGE_BASE, ...BADGE_TONES.danger },
      };
    default:
      return { label: 'канал выкл', title: 'Realtime-канал не запущен', style: { ...BADGE_BASE, ...BADGE_TONES.muted } };
  }
}
