// @vitest-environment happy-dom
/* k5143 · realtime в экранах «Эксперименты» и «Агенты»: mux-канал с фолбэком на
   поллинг, бейдж состояния, дедуп по id и продолжение курсора после переподключения.
   Транспорты - фейки, таймеры - ручной планировщик: тест не ждёт backoff. */
import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SEED_AGENTS, type Agent, type AgentsApi } from '../api/agents';
import {
  SEED_EXPERIMENTS,
  createExperimentsApi,
  createMockExperimentTransport,
  type Experiment,
  type ExperimentsApi,
  type ExperimentsOverview,
} from '../api/experiments';
import type { EventSource, Scheduler } from '../api/realtime';
import type { MuxChannel } from '../api/realtimeClient';
import type { EventEnvelope, JsonValue } from '../api/types';
import { dedupeById, realtimeBadge, usePanelRealtime } from '../hooks/useRealtimeChannel';
import { Agents } from './Agents';
import { Experiments } from './Experiments';

afterEach(cleanup);

function event(id: number, kind: string, extra: Partial<EventEnvelope> = {}): EventEnvelope {
  return {
    id,
    ts: '2026-12-18T06:00:00.000Z',
    kind,
    cardId: null,
    agent: null,
    model: null,
    actor: 'system',
    expId: null,
    arm: null,
    payload: {},
    rulesVersion: 'test',
    ...extra,
  };
}

interface FakeMux extends MuxChannel {
  sent: JsonValue[];
  closed: boolean;
}

function fakeMux(): FakeMux {
  const channel: FakeMux = {
    sent: [],
    closed: false,
    onFrame: null,
    onClose: null,
    send(frame) {
      channel.sent.push(frame);
    },
    close() {
      channel.closed = true;
    },
  };
  return channel;
}

/** Открыватель mux: каждая попытка подписки - новый логический канал. */
function muxOpener() {
  const channels: FakeMux[] = [];
  return {
    channels,
    open: (): MuxChannel => {
      const channel = fakeMux();
      channels.push(channel);
      return channel;
    },
  };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function manualScheduler() {
  const timers = new Map<number, { fn: () => void; ms: number }>();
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

describe('usePanelRealtime: mux и фолбэк', () => {
  it('событие канала доходит подписчику, дубликат - один раз', () => {
    const mux = muxOpener();
    const seen: number[] = [];
    const { unmount } = renderHook(() => usePanelRealtime({
      openMux: mux.open,
      onEvents: (batch) => seen.push(...batch.map((item) => item.id)),
    }));

    act(() => mux.channels[0].onFrame?.({ op: 'subscribed', id: 'events:1' }));
    act(() => {
      mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(1, 'experiment_started') });
      mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(1, 'experiment_started') });
    });

    expect(seen).toEqual([1]);
    unmount();
  });

  it('offline mux включает поллинг с того же курсора', async () => {
    const mux = muxOpener();
    const fetches: { since: number | null; limit: number }[] = [];
    const source: EventSource = {
      async fetch(since, limit) {
        fetches.push({ since, limit });
        return [];
      },
    };
    const { result, unmount } = renderHook(() => usePanelRealtime({
      openMux: mux.open,
      events: source,
      isOnline: () => false,
      scheduler: manualScheduler().scheduler,
      onEvents: () => undefined,
    }));

    act(() => mux.channels[0].onFrame?.({ op: 'subscribed', id: 'events:1' }));
    act(() => mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(2, 'agent_fail') }));
    act(() => mux.channels[0].onClose?.(new Error('socket lost')));
    await act(async () => {
      await flush();
    });

    expect(result.current.source).toBe('polling');
    expect(result.current.state).toBe('connected');
    expect(fetches[0]).toEqual({ since: 2, limit: 200 });
    unmount();
  });

  it('после reconnect курсор продолжает: replay не доставляется повторно', async () => {
    const manual = manualScheduler();
    const mux = muxOpener();
    let fetch = 0;
    const source: EventSource = {
      async fetch() {
        fetch += 1;
        return fetch === 1 ? [event(3, 'agent_fail')] : [];
      },
    };
    const seen: number[] = [];
    const { result, unmount } = renderHook(() => usePanelRealtime({
      openMux: mux.open,
      events: source,
      scheduler: manual.scheduler,
      onEvents: (batch) => seen.push(...batch.map((item) => item.id)),
    }));

    act(() => mux.channels[0].onFrame?.({ op: 'subscribed', id: 'events:1' }));
    act(() => {
      mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(1, 'agent_fail') });
      mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(2, 'agent_fail') });
    });
    act(() => mux.channels[0].onClose?.(new Error('socket lost')));
    await act(async () => {
      await flush();
    });

    // Пока mux переподключается, поллинг добрал событие 3.
    expect(seen).toEqual([1, 2, 3]);
    expect(result.current.cursor()).toBe(3);

    await act(async () => {
      await manual.runNext();
    });
    expect(mux.channels).toHaveLength(2);
    expect(mux.channels[1].sent[0]).toMatchObject({ op: 'subscribe', since: 2 });

    act(() => mux.channels[1].onFrame?.({ op: 'subscribed', id: 'events:2' }));
    act(() => mux.channels[1].onFrame?.({ op: 'event', id: 'events:2', event: event(3, 'agent_fail') }));

    expect(seen).toEqual([1, 2, 3]);
    expect(result.current.cursor()).toBe(3);
    unmount();
  });
});

describe('Agents: realtime обновляет таблицу', () => {
  function agentApi(pages: Agent[][]) {
    let call = 0;
    const calls: number[] = [];
    const api: AgentsApi = {
      async list() {
        calls.push(++call);
        return { agents: pages[Math.min(call - 1, pages.length - 1)], cursor: call };
      },
    };
    return { api, calls };
  }

  it('событие агента тихо перечитывает пул, дубликат не шлёт второй запрос', async () => {
    const mux = muxOpener();
    const { api, calls } = agentApi([[SEED_AGENTS[0]], [{ ...SEED_AGENTS[0], status: 'dead' }]]);
    render(<Agents api={api} refreshMs={0} realtime={{ openMux: mux.open }} />);

    const initial = await screen.findByRole('table', { name: 'Агенты' });
    expect(within(initial).getByText('идёт')).toBeTruthy();

    act(() => mux.channels[0].onFrame?.({ op: 'subscribed', id: 'events:1' }));
    expect(screen.getByText('live')).toBeTruthy();
    act(() => mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(5, 'agent_fail', { agent: 'lead' }) }));

    await waitFor(() => expect(calls).toHaveLength(2));
    const updated = await screen.findByRole('table', { name: 'Агенты' });
    await waitFor(() => expect(within(updated).getByText('упал')).toBeTruthy());

    act(() => mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(5, 'agent_fail', { agent: 'lead' }) }));
    await act(async () => {
      await flush();
    });
    expect(calls).toHaveLength(2);
  });

  it('повтор строки в ответе сервера не размножает таблицу: дедуп по id', async () => {
    const duplicate = { ...SEED_AGENTS[0], status: 'idle' as const };
    const { api } = agentApi([[SEED_AGENTS[0], duplicate]]);
    render(<Agents api={api} refreshMs={0} />);

    const table = await screen.findByRole('table', { name: 'Агенты' });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(table).getByText('ждёт')).toBeTruthy();
  });
});

describe('Experiments: realtime обновляет обзор', () => {
  const NOW = '2026-12-18T10:00:00Z';
  const base = createExperimentsApi(createMockExperimentTransport({ now: () => NOW }));
  const extra: Experiment = {
    ...SEED_EXPERIMENTS[0],
    id: 'exp99',
    ruleId: 'slice.maxFiles',
    status: 'running',
    evaluation: null,
    decision: null,
    decisionReason: null,
    stopReason: null,
  };

  async function experimentsApi(pages: ExperimentsOverview[]) {
    let call = 0;
    const calls: number[] = [];
    const api: ExperimentsApi = {
      ...base,
      async overview() {
        calls.push(++call);
        return pages[Math.min(call - 1, pages.length - 1)];
      },
    };
    return { api, calls };
  }

  it('событие эксперимента обновляет список без скелетона, дубликат не дублирует', async () => {
    const mux = muxOpener();
    const first = await base.overview();
    // Вторая страница: новый эксперимент дважды одной строкой - дедуп по id оставит одну.
    const second = { ...first, experiments: [extra, extra, ...first.experiments] };
    const { api, calls } = await experimentsApi([first, second]);
    render(<Experiments api={api} realtime={{ openMux: mux.open }} />);

    await screen.findByText('agents.maxSessionMinutes');
    expect(screen.queryByRole('article', { name: /Эксперимент exp99/ })).toBeNull();

    act(() => mux.channels[0].onFrame?.({ op: 'subscribed', id: 'events:1' }));
    expect(screen.getByText('live')).toBeTruthy();
    act(() => mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(7, 'experiment_started', { expId: 'exp99' }) }));

    expect(await screen.findByRole('article', { name: 'Эксперимент exp99: slice.maxFiles' })).toBeTruthy();
    expect(screen.getAllByRole('article', { name: /Эксперимент exp99/ })).toHaveLength(1);
    expect(calls).toHaveLength(2);

    act(() => mux.channels[0].onFrame?.({ op: 'event', id: 'events:1', event: event(7, 'experiment_started', { expId: 'exp99' }) }));
    await act(async () => {
      await flush();
    });
    expect(calls).toHaveLength(2);
  });
});

describe('общие helper-ы', () => {
  it('dedupeById оставляет последнюю версию в порядке первого появления', () => {
    expect(dedupeById([
      { id: 'a', value: 1 },
      { id: 'b', value: 2 },
      { id: 'a', value: 3 },
    ])).toEqual([
      { id: 'a', value: 3 },
      { id: 'b', value: 2 },
    ]);
  });

  it('бейдж говорит состояние канала и источник', () => {
    expect(realtimeBadge('connected', 'mux').label).toBe('live');
    expect(realtimeBadge('connected', 'polling').label).toBe('live · поллинг');
    expect(realtimeBadge('offline', 'polling').label).toBe('offline · поллинг');
    expect(realtimeBadge('idle', null).label).toBe('канал выкл');
  });
});
