/* k5038 · хук канала плагина: жизненный цикл сверх k4959 - выключенный канал,
   курсор прошлой сессии, курсор после событий, ручной retry с добором и смена
   транспорта. Логика клиента живёт в realtimeClient.test.ts, здесь - привязка к React. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useRealtimeChannel } from '../hooks/useRealtimeChannel';
import type { ChannelHandlers, ChannelTransport } from './realtimeClient';
import type { EventEnvelope } from './types';

function event(id: number): EventEnvelope {
  return {
    id, ts: '2026-12-18T01:00:00.000Z', kind: 'stage', cardId: 'k5038', agent: null, model: null,
    actor: 'system', expId: null, arm: null, payload: {}, rulesVersion: 'test',
  };
}

interface FakeConnect {
  since: number | null;
  handlers: ChannelHandlers;
  closed: boolean;
}

function fakeTransport() {
  const connects: FakeConnect[] = [];
  const transport: ChannelTransport = {
    connect(since, handlers) {
      const record: FakeConnect = { since, handlers, closed: false };
      connects.push(record);
      return {
        close() {
          record.closed = true;
        },
      };
    },
  };
  return { transport, connects };
}

describe('useRealtimeChannel: жизненный цикл', () => {
  it('выключенный канал не подписывается, включение запускает подписку', () => {
    const { transport, connects } = fakeTransport();
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useRealtimeChannel(transport, () => undefined, { enabled }),
      { initialProps: { enabled: false } },
    );

    expect(connects).toHaveLength(0);
    expect(result.current.state).toBe('idle');

    rerender({ enabled: true });
    expect(connects).toHaveLength(1);
    expect(result.current.state).toBe('connecting');

    act(() => connects[0].handlers.onOpen());
    expect(result.current.state).toBe('connected');
  });

  it('курсор прошлой сессии передаётся подписке', () => {
    const { transport, connects } = fakeTransport();
    renderHook(() => useRealtimeChannel(transport, () => undefined, { initialCursor: 7 }));
    expect(connects[0].since).toBe(7);
  });

  it('смена транспорта отписывает старую подписку, размонтирование - новую', () => {
    const first = fakeTransport();
    const second = fakeTransport();
    const { rerender, unmount } = renderHook(
      ({ transport }: { transport: ChannelTransport }) => useRealtimeChannel(transport, () => undefined),
      { initialProps: { transport: first.transport } },
    );

    expect(first.connects).toHaveLength(1);
    rerender({ transport: second.transport });
    expect(first.connects[0].closed).toBe(true);
    expect(second.connects).toHaveLength(1);

    unmount();
    expect(second.connects[0].closed).toBe(true);
  });
});

describe('useRealtimeChannel: курсор и добор', () => {
  it('курсор двигается только новыми событиями', () => {
    const { transport, connects } = fakeTransport();
    const seen: number[] = [];
    const { result, unmount } = renderHook(
      () => useRealtimeChannel(transport, (events) => seen.push(...events.map((item) => item.id))),
    );

    act(() => connects[0].handlers.onOpen());
    act(() => {
      connects[0].handlers.onEvent(event(1));
      connects[0].handlers.onEvent(event(2));
      connects[0].handlers.onEvent(event(2));
    });

    expect(seen).toEqual([1, 2]);
    expect(result.current.cursor()).toBe(2);
    unmount();
  });

  it('retry после разрыва переподключается с тем же курсором', () => {
    const { transport, connects } = fakeTransport();
    const { result, unmount } = renderHook(() => useRealtimeChannel(transport, () => undefined));

    act(() => connects[0].handlers.onOpen());
    act(() => {
      connects[0].handlers.onEvent(event(1));
      connects[0].handlers.onEvent(event(2));
    });
    act(() => connects[0].handlers.onClose(new Error('lost')));
    expect(result.current.state).toBe('reconnecting');

    act(() => result.current.retry());
    expect(connects).toHaveLength(2);
    expect(connects[0].closed).toBe(true);
    expect(connects[1].since).toBe(2);
    unmount();
  });
});
