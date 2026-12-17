import { describe, expect, it } from 'vitest';
import { ToolError } from '../errors';
import {
  applyEvents, createRealtimeClient, toolsEventSource,
  type EventSource, type Scheduler,
} from '../realtime';
import type { EventEnvelope } from '../types';

function event(id: number, kind = 'stage'): EventEnvelope {
  return {
    id, ts: '2026-12-17T20:00:00.000Z', kind, cardId: 'k1', agent: null, model: null,
    actor: 'system', expId: null, arm: null, payload: {}, rulesVersion: 'test',
  };
}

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
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    },
  };
}

function sourceOf(batches: Array<EventEnvelope[] | Error>) {
  const calls: { since: number | null; limit: number }[] = [];
  let index = 0;
  const source: EventSource = {
    async fetch(since, limit) {
      calls.push({ since, limit });
      const batch = batches[Math.min(index, batches.length - 1)];
      index += 1;
      if (batch instanceof Error) throw batch;
      return batch;
    },
  };
  return { source, calls };
}

describe('applyEvents', () => {
  it('sorts by id, drops duplicates and advances the cursor', () => {
    const result = applyEvents([event(3), event(1), event(3), event(2)], null);
    expect(result.applied.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(result.cursor).toBe(3);
    expect(result.duplicates).toBe(1);
  });

  it('skips events at or below the cursor', () => {
    const result = applyEvents([event(2), event(3)], 2);
    expect(result.applied.map((item) => item.id)).toEqual([3]);
    expect(result.cursor).toBe(3);
  });
});

describe('createRealtimeClient', () => {
  it('starts in connecting, applies a batch and goes online', async () => {
    const manual = manualScheduler();
    const seen: number[] = [];
    const { source } = sourceOf([[event(1), event(2)]]);
    const client = createRealtimeClient({
      source, scheduler: manual.scheduler,
      onEvents: (events) => seen.push(...events.map((item) => item.id)),
    });

    expect(client.state()).toBe('idle');
    client.start();
    expect(client.state()).toBe('connecting');
    await manual.runNext();
    expect(seen).toEqual([1, 2]);
    expect(client.cursor()).toBe(2);
    expect(client.state()).toBe('online');
    client.stop();
    expect(client.state()).toBe('idle');
  });

  it('does not apply the same events twice', async () => {
    const manual = manualScheduler();
    const seen: number[] = [];
    const { source } = sourceOf([[event(1), event(2)], [event(1), event(2)]]);
    const client = createRealtimeClient({
      source, scheduler: manual.scheduler, intervalMs: 3000,
      onEvents: (events) => seen.push(...events.map((item) => item.id)),
    });
    client.start();
    await manual.runNext();
    await manual.runNext();
    expect(seen).toEqual([1, 2]);
    expect(manual.pending()[0].ms).toBe(3000);
    client.stop();
  });

  it('backfills immediately while a full page keeps coming', async () => {
    const manual = manualScheduler();
    const seen: number[] = [];
    const { source, calls } = sourceOf([[event(1), event(2)], [event(3)]]);
    const client = createRealtimeClient({
      source, scheduler: manual.scheduler, limit: 2,
      onEvents: (events) => seen.push(...events.map((item) => item.id)),
    });
    client.start();
    await manual.runNext();
    expect(manual.pending()[0].ms).toBe(0);
    await manual.runNext();
    expect(seen).toEqual([1, 2, 3]);
    expect(calls.map((call) => call.since)).toEqual([null, 2]);
    client.stop();
  });

  it('keeps the cursor through a break and resumes with the same since', async () => {
    const manual = manualScheduler();
    const seen: number[] = [];
    const { source, calls } = sourceOf([[event(1)], new ToolError({ code: 'offline', message: 'нет связи' }), [event(2)]]);
    const client = createRealtimeClient({
      source, scheduler: manual.scheduler, intervalMs: 5000,
      onEvents: (events) => seen.push(...events.map((item) => item.id)),
    });
    client.start();
    await manual.runNext();
    expect(client.cursor()).toBe(1);
    await manual.runNext();
    expect(client.state()).toBe('offline');
    expect(client.cursor()).toBe(1);
    await manual.runNext();
    expect(client.state()).toBe('online');
    expect(seen).toEqual([1, 2]);
    expect(calls.map((call) => call.since)).toEqual([null, 1, 1]);
    client.stop();
  });

  it('stop clears the scheduled retry', async () => {
    const manual = manualScheduler();
    const { source } = sourceOf([[]]);
    const client = createRealtimeClient({ source, scheduler: manual.scheduler, onEvents: () => undefined });
    client.start();
    expect(manual.pending()).toHaveLength(1);
    client.stop();
    expect(manual.pending()).toHaveLength(0);
  });
});

describe('toolsEventSource', () => {
  it('passes the cursor, limit and filter to log_tail', async () => {
    const calls: unknown[] = [];
    const source = toolsEventSource(async (args) => {
      calls.push(args);
      return [];
    }, { kind: 'stage' });
    await source.fetch(7, 50);
    await source.fetch(null, 10);
    expect(calls[0]).toEqual({ kind: 'stage', since: 7, limit: 50 });
    expect(calls[1]).toEqual({ kind: 'stage', limit: 10 });
  });
});