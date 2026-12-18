import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useRealtimeChannel } from '../hooks/useRealtimeChannel';
import { ToolError } from './errors';
import type { EventSource, Scheduler } from './realtime';
import {
  createMuxTransport,
  createPollingTransport,
  createRealtimeClient,
  type ChannelHandlers,
  type ChannelState,
  type ChannelTransport,
  type MuxChannel,
} from './realtimeClient';
import type { EventEnvelope, JsonValue } from './types';

function event(id: number, kind = 'stage'): EventEnvelope {
  return {
    id, ts: '2026-12-18T01:00:00.000Z', kind, cardId: 'k4959', agent: null, model: null,
    actor: 'system', expId: null, arm: null, payload: {}, rulesVersion: 'test',
  };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface Timer { fn: () => void; ms: number }

function manualScheduler() {
  const timers = new Map<number, Timer>();
  let nextId = 1;
  const scheduler: Scheduler = {
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (handle) => {
      timers.delete(handle as number);
    },
  };
  return {
    scheduler,
    pending: () => [...timers.values()],
    async runNext() {
      const first = [...timers.entries()][0];
      if (!first) return;
      timers.delete(first[0]);
      first[1].fn();
      await flush();
    },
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

function fakeMuxChannel() {
  const sent: JsonValue[] = [];
  const channel = {
    sent,
    closed: false,
    onFrame: null as ((frame: unknown) => void) | null,
    onClose: null as ((error?: unknown) => void) | null,
    send(frame: JsonValue) {
      sent.push(frame);
    },
    close() {
      channel.closed = true;
    },
  };
  return channel;
}

describe('createRealtimeClient', () => {
  it('goes connecting -> connected and delivers every event once', () => {
    const { transport, connects } = fakeTransport();
    const seen: number[] = [];
    const states: ChannelState[] = [];
    const client = createRealtimeClient({
      transport,
      onEvents: (events) => seen.push(...events.map((item) => item.id)),
      onState: (state) => states.push(state),
    });

    expect(client.state()).toBe('idle');
    client.start();
    expect(client.state()).toBe('connecting');
    connects[0].handlers.onOpen();
    expect(client.state()).toBe('connected');

    connects[0].handlers.onEvent(event(1));
    connects[0].handlers.onEvent(event(2));
    connects[0].handlers.onEvent(event(2));
    connects[0].handlers.onEvent(event(1));

    expect(seen).toEqual([1, 2]);
    expect(client.cursor()).toBe(2);
    expect(states).toEqual(['connecting', 'connected']);
    client.stop();
    expect(client.state()).toBe('idle');
  });

  it('resubscribes with the same cursor after a break and backfills the gap', async () => {
    const manual = manualScheduler();
    const { transport, connects } = fakeTransport();
    const seen: number[] = [];
    const client = createRealtimeClient({
      transport, scheduler: manual.scheduler,
      onEvents: (events) => seen.push(...events.map((item) => item.id)),
    });

    client.start();
    connects[0].handlers.onOpen();
    connects[0].handlers.onEvent(event(1));
    connects[0].handlers.onEvent(event(2));
    connects[0].handlers.onClose(new Error('socket lost'));

    expect(client.state()).toBe('reconnecting');
    expect(client.cursor()).toBe(2);
    expect(manual.pending()[0].ms).toBe(1000);

    await manual.runNext();
    expect(connects[1].since).toBe(2);
    connects[1].handlers.onOpen();
    connects[1].handlers.onEvent(event(3));
    connects[1].handlers.onEvent(event(2));

    expect(seen).toEqual([1, 2, 3]);
    expect(client.state()).toBe('connected');
    client.stop();
  });

  it('reports offline without a network and recovers on the next open', async () => {
    const manual = manualScheduler();
    const { transport, connects } = fakeTransport();
    const client = createRealtimeClient({
      transport, scheduler: manual.scheduler, isOnline: () => false, onEvents: () => undefined,
    });

    client.start();
    connects[0].handlers.onClose(new Error('unreachable'));
    expect(client.state()).toBe('offline');

    await manual.runNext();
    connects[1].handlers.onOpen();
    expect(client.state()).toBe('connected');
    client.stop();
  });

  it('treats an offline tool error as offline even when navigator is optimistic', () => {
    const { transport, connects } = fakeTransport();
    const client = createRealtimeClient({ transport, isOnline: () => true, onEvents: () => undefined });
    client.start();
    connects[0].handlers.onClose(new ToolError({ code: 'offline', message: 'нет связи' }));
    expect(client.state()).toBe('offline');
    client.stop();
  });

  it('grows the retry delay and resets it on a manual retry', async () => {
    const manual = manualScheduler();
    const { transport, connects } = fakeTransport();
    const client = createRealtimeClient({ transport, scheduler: manual.scheduler, onEvents: () => undefined });

    client.start();
    connects[0].handlers.onClose(new Error('one'));
    expect(manual.pending()[0].ms).toBe(1000);
    await manual.runNext();
    connects[1].handlers.onClose(new Error('two'));
    expect(manual.pending()[0].ms).toBe(2000);

    client.retry();
    expect(connects).toHaveLength(3);
    connects[2].handlers.onClose(new Error('three'));
    expect(manual.pending()[0].ms).toBe(1000);
    client.stop();
  });

  it('stop unsubscribes, clears the retry and ignores late events', () => {
    const manual = manualScheduler();
    const { transport, connects } = fakeTransport();
    const seen: number[] = [];
    const client = createRealtimeClient({
      transport, scheduler: manual.scheduler,
      onEvents: (events) => seen.push(...events.map((item) => item.id)),
    });

    client.start();
    connects[0].handlers.onClose(new Error('lost'));
    expect(manual.pending()).toHaveLength(1);
    client.stop();

    expect(connects[0].closed).toBe(true);
    expect(manual.pending()).toHaveLength(0);
    connects[0].handlers.onEvent(event(5));
    expect(seen).toEqual([]);
  });
});

describe('createPollingTransport (фолбэк log_tail)', () => {
  it('pages by cursor and backfills immediately after a full page', async () => {
    const manual = manualScheduler();
    const batches: EventEnvelope[][] = [[event(1), event(2)], [event(3)], []];
    const calls: { since: number | null; limit: number }[] = [];
    let index = 0;
    const source: EventSource = {
      async fetch(since, limit) {
        calls.push({ since, limit });
        const batch = batches[Math.min(index, batches.length - 1)];
        index += 1;
        return batch;
      },
    };
    const transport = createPollingTransport({ source, scheduler: manual.scheduler, intervalMs: 3000, limit: 2 });
    const seen: number[] = [];
    transport.connect(null, {
      onOpen: () => undefined,
      onEvent: (item) => seen.push(item.id),
      onClose: () => undefined,
    });

    await flush();
    expect(calls[0]).toEqual({ since: null, limit: 2 });
    expect(manual.pending()[0].ms).toBe(0);

    await manual.runNext();
    expect(calls[1]).toEqual({ since: 2, limit: 2 });
    expect(seen).toEqual([1, 2, 3]);
    expect(manual.pending()[0].ms).toBe(3000);

    await manual.runNext();
    expect(calls[2]).toEqual({ since: 3, limit: 2 });
    expect(manual.pending()[0].ms).toBe(3000);
  });

  it('closes the attempt on a fetch error so the client can backfill', async () => {
    const manual = manualScheduler();
    let calls = 0;
    const source: EventSource = {
      async fetch() {
        calls += 1;
        if (calls === 1) return [event(1)];
        throw new ToolError({ code: 'offline', message: 'нет связи' });
      },
    };
    const transport = createPollingTransport({ source, scheduler: manual.scheduler, intervalMs: 1000 });
    const closes: unknown[] = [];
    transport.connect(null, {
      onOpen: () => undefined,
      onEvent: () => undefined,
      onClose: (error) => closes.push(error),
    });

    await flush();
    await manual.runNext();
    await flush();
    expect(closes).toHaveLength(1);
    expect(manual.pending()).toHaveLength(0);
  });
});

describe('createMuxTransport (push по каналу плагина)', () => {
  it('subscribes with the cursor, maps frames and unsubscribes', () => {
    const channel = fakeMuxChannel();
    const transport = createMuxTransport({ open: () => channel, channel: 'events', kinds: ['column_enter'] });
    const opened: number[] = [];
    const events: number[] = [];
    const closes: unknown[] = [];
    const attempt = transport.connect(7, {
      onOpen: () => opened.push(1),
      onEvent: (item) => events.push(item.id),
      onClose: (error) => closes.push(error),
    });

    expect(channel.sent[0]).toEqual({
      op: 'subscribe', id: 'events:1', channel: 'events', since: 7, kinds: ['column_enter'],
    });
    channel.onFrame?.({ op: 'subscribed', id: 'events:1' });
    channel.onFrame?.({ op: 'event', id: 'events:1', event: event(9) });
    channel.onFrame?.({ op: 'event', id: 'events:other', event: event(10) });

    expect(opened).toHaveLength(1);
    expect(events).toEqual([9]);

    attempt.close();
    expect(channel.sent[1]).toEqual({ op: 'unsubscribe', id: 'events:1' });
    expect(channel.closed).toBe(true);
    expect(closes).toHaveLength(0);
  });

  it('reports a server error frame as a close', () => {
    const channel = fakeMuxChannel();
    const transport = createMuxTransport({ open: () => channel });
    const closes: unknown[] = [];
    transport.connect(null, {
      onOpen: () => undefined,
      onEvent: () => undefined,
      onClose: (error) => closes.push(error),
    });
    channel.onFrame?.({ op: 'error', id: 'events:1', message: 'нет доступа' });
    expect(closes[0]).toBeInstanceOf(ToolError);
    expect(channel.closed).toBe(true);
  });
});

describe('useRealtimeChannel', () => {
  it('delivers each event once across rerenders and unsubscribes on unmount', () => {
    const { transport, connects } = fakeTransport();
    const first: number[] = [];
    const second: number[] = [];
    const { rerender, unmount } = renderHook(
      ({ onEvents }: { onEvents: (events: EventEnvelope[]) => void }) => useRealtimeChannel(transport, onEvents),
      { initialProps: { onEvents: (events: EventEnvelope[]) => first.push(...events.map((item) => item.id)) } },
    );

    act(() => connects[0].handlers.onOpen());
    act(() => {
      connects[0].handlers.onEvent(event(1));
      connects[0].handlers.onEvent(event(1));
      connects[0].handlers.onEvent(event(2));
    });
    expect(first).toEqual([1, 2]);

    rerender({ onEvents: (events: EventEnvelope[]) => second.push(...events.map((item) => item.id)) });
    expect(connects).toHaveLength(1);
    act(() => connects[0].handlers.onEvent(event(3)));
    expect(second).toEqual([3]);
    expect(first).toEqual([1, 2]);

    unmount();
    expect(connects[0].closed).toBe(true);
  });

  it('exposes connecting, connected and reconnecting states', () => {
    const { transport, connects } = fakeTransport();
    const { result, unmount } = renderHook(() => useRealtimeChannel(transport, () => undefined));

    expect(result.current.state).toBe('connecting');
    act(() => connects[0].handlers.onOpen());
    expect(result.current.state).toBe('connected');

    act(() => connects[0].handlers.onClose(new Error('lost')));
    expect(result.current.state).toBe('reconnecting');
    unmount();
  });

  it('goes offline when the connection cannot be restored', () => {
    const { transport, connects } = fakeTransport();
    const { result, unmount } = renderHook(
      () => useRealtimeChannel(transport, () => undefined, { isOnline: () => false }),
    );

    act(() => connects[0].handlers.onClose(new Error('unreachable')));
    expect(result.current.state).toBe('offline');
    unmount();
  });
});