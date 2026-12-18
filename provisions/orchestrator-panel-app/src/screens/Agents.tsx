/* Агенты: live-статус пула из agents_list - таблица «агент · статус · карточка ·
   модель · последний контакт», фильтр по статусу, автообновление по курсору.
   Данные идут через AgentsApi (src/api/agents): мок-бэкенд по умолчанию,
   настоящий транспорт подключается заменой одного аргумента. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RawStyle } from '../components/RawStyle';
import {
  AGENT_STATUSES,
  AGENT_STATUS_LABELS,
  createAgentsApi,
  formatContact,
  type Agent,
  type AgentStatus,
  type AgentsApi,
} from '../api/agents';
import { loading, queryReducer, type ScreenState } from '../api/screenState';
import { StateView } from '../api/StateView';
import type { EventEnvelope } from '../api/types';
import {
  dedupeById,
  realtimeBadge,
  usePanelRealtime,
  type PanelRealtimeHandle,
  type PanelRealtimeSource,
} from '../hooks/useRealtimeChannel';

/** Период автообновления: live-статус меняется минутами, не секундами. */
export const AGENTS_REFRESH_MS = 5000;

/* новые элементы этого среза: у макета владельца их ещё нет */
const AGENTS_CSS = `
.agents-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 10px; }
.agents-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.agents-scroll { max-height: 420px; }
.agents-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
.agents-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
.agents-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; }
.agents-table tbody tr:last-child td { border-bottom: 0; }
.agents-name { font-variant-numeric: tabular-nums; }
.agents-arm { margin-left: 6px; padding: 1px 5px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.agents-model { color: var(--text-muted); }
.agents-table time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.agent-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
.agent-status.is-running { background: var(--accent-soft); color: var(--accent-ink); }
.agent-status.is-idle { background: var(--surface-2); color: var(--text-muted); }
.agent-status.is-stale { background: var(--warning-soft); color: var(--warning-ink); }
.agent-status.is-dead { background: var(--danger-soft); color: var(--danger-ink); }
.agent-status.is-retired { background: var(--surface-2); color: var(--text-dim); }
.agents-filter-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0; }
`;

export interface AgentsProps {
  api?: AgentsApi;
  /** период автообновления, мс; 0 - только ручное обновление */
  refreshMs?: number;
  /** Realtime-канал (mux с фолбэком на поллинг); нет - экран живёт прежним поллингом. */
  realtime?: PanelRealtimeSource;
}

interface AgentsFeed {
  state: ScreenState<Agent[]>;
  cursor: number | null;
  refreshing: boolean;
  channel: PanelRealtimeHandle;
  reload: () => void;
}

/** События пула: live-статус агента или спавн - повод тихо перечитать срез. */
function isAgentEvent(event: EventEnvelope): boolean {
  return event.agent !== null || event.kind.startsWith('agent_') || event.kind.startsWith('spawn_');
}

/** Загрузка пула с фоновым обновлением: тихий повтор не гасит таблицу скелетоном. */
function useAgentsFeed(api: AgentsApi, refreshMs: number, realtime?: PanelRealtimeSource): AgentsFeed {
  const [state, setState] = useState<ScreenState<Agent[]>>(() => loading());
  const [cursor, setCursor] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const cursorRef = useRef<number | null>(null);
  const aliveRef = useRef(true);
  const inFlightRef = useRef(false);

  const load = useCallback(async (silent: boolean): Promise<void> => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (silent) setRefreshing(true);
    else setState((prev) => queryReducer(prev, { type: 'start' }));
    try {
      const page = await api.list(cursorRef.current === null ? {} : { cursor: cursorRef.current });
      if (!aliveRef.current) return;
      cursorRef.current = page.cursor;
      setCursor(page.cursor);
      // Строка агента уникальна по id: повтор в ответе сервера не размножает таблицу.
      const agents = dedupeById(page.agents);
      setState((prev) => queryReducer(prev, agents.length ? { type: 'success', data: agents } : { type: 'empty' }));
    } catch (error) {
      if (!aliveRef.current) return;
      setState((prev) => queryReducer(prev, { type: 'error', error }));
    } finally {
      inFlightRef.current = false;
      if (aliveRef.current) setRefreshing(false);
    }
  }, [api]);

  useEffect(() => {
    aliveRef.current = true;
    void load(false);
    return () => {
      aliveRef.current = false;
    };
  }, [load]);

  const onRealtimeEvents = useCallback((events: EventEnvelope[]) => {
    if (events.some(isAgentEvent)) void load(true);
  }, [load]);

  const channel = usePanelRealtime({
    ...(realtime ?? {}),
    enabled: Boolean(realtime),
    onEvents: onRealtimeEvents,
  });

  // Живой канал заменяет интервал; при обрыве/офлайне прежний поллинг возвращается.
  const channelLive = channel.state === 'connected';
  useEffect(() => {
    if (refreshMs <= 0 || channelLive) return;
    const timer = window.setInterval(() => {
      void load(true);
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [load, refreshMs, channelLive]);

  return { state, cursor, refreshing, channel, reload: () => { void load(false); } };
}

function statusCounts(agents: readonly Agent[]): Record<AgentStatus, number> {
  const counts: Record<AgentStatus, number> = { running: 0, idle: 0, stale: 0, dead: 0, retired: 0 };
  for (const agent of agents) counts[agent.status] += 1;
  return counts;
}

function StatusChip({ status }: { status: AgentStatus }) {
  return <span className={'agent-status is-' + status}>{AGENT_STATUS_LABELS[status]}</span>;
}

function AgentTable({ agents }: { agents: Agent[] }) {
  return (
    <div className="table-scroll agents-scroll">
      <table className="agents-table" aria-label="Агенты">
        <thead>
          <tr>
            <th scope="col">агент</th>
            <th scope="col">статус</th>
            <th scope="col">карточка</th>
            <th scope="col">модель</th>
            <th scope="col">последний контакт</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <tr key={agent.id}>
              <td className="mono agents-name">
                {agent.id}
                {agent.arm === null ? null : <span className="agents-arm">arm {agent.arm}</span>}
              </td>
              <td><StatusChip status={agent.status} /></td>
              <td className="mono">{agent.cardId ?? '—'}</td>
              <td className="agents-model">{agent.model ?? '—'}</td>
              <td>
                <time dateTime={agent.lastContactAt ?? undefined} title={agent.lastContactAt ?? 'контакта не было'}>
                  {formatContact(agent.lastContactAt)}
                </time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Agents({ api, refreshMs = AGENTS_REFRESH_MS, realtime }: AgentsProps = {}) {
  const client = useMemo(() => api ?? createAgentsApi(), [api]);
  const { state, cursor, refreshing, channel, reload } = useAgentsFeed(client, refreshMs, realtime);
  const [status, setStatus] = useState<AgentStatus | 'all'>('all');
  const badge = realtimeBadge(channel.state, channel.source);
  const countLabel = state.status === 'ready' ? state.data.length + ' агентов' : state.status === 'empty' ? '0 агентов' : '…';
  const refreshLabel = refreshMs > 0 ? 'каждые ' + Math.round(refreshMs / 1000) + ' с' : 'вручную';

  return (
    <>
      <RawStyle screenKey="04-metrics" />
      <style>{AGENTS_CSS}</style>
      <section className="surface-panel" aria-label="Агенты">
        <div className="dash">
          <div className="dash-head">
            <div>
              <h1>Агенты</h1>
              <p className="dash-sub">
                live-статус пула · {countLabel} · обновление {refreshLabel}
                {cursor === null ? '' : ' · курсор ' + cursor}
              </p>
            </div>
            <div className="agents-toolbar" style={{ margin: 0 }}>
              <span role="status" aria-live="polite" title={badge.title} style={badge.style}>{badge.label}</span>
              <button className="btn btn-secondary btn-sm" type="button" onClick={reload} disabled={refreshing} aria-busy={refreshing}>
                <i className="i i-refresh" aria-hidden="true" />Обновить
              </button>
            </div>
          </div>

          <StateView
            state={state}
            onRetry={reload}
            skeleton="table"
            empty={{ title: 'Агентов нет', text: 'Пул пуст - агент появится после старта спавна.' }}
          >
            {(data) => {
              const counts = statusCounts(data);
              const visible = status === 'all' ? data : data.filter((agent) => agent.status === status);
              return (
                <>
                  <div className="agents-toolbar">
                    <div className="seg" role="group" aria-label="Фильтр по статусу">
                      <button type="button" className={status === 'all' ? 'is-active' : undefined} aria-pressed={status === 'all'} onClick={() => setStatus('all')}>
                        все <span className="agents-count">{data.length}</span>
                      </button>
                      {AGENT_STATUSES.map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={status === value ? 'is-active' : undefined}
                          aria-pressed={status === value}
                          onClick={() => setStatus(value)}
                        >
                          {AGENT_STATUS_LABELS[value]} <span className="agents-count">{counts[value]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {visible.length ? (
                    <AgentTable agents={visible} />
                  ) : (
                    <div className="agents-filter-empty" role="status">
                      <p className="feed-hint">{status === 'all' ? 'Агентов нет' : 'Нет агентов со статусом «' + AGENT_STATUS_LABELS[status] + '»'}</p>
                      <button className="btn btn-secondary btn-sm" type="button" onClick={() => setStatus('all')}>Сбросить фильтр</button>
                    </div>
                  )}
                </>
              );
            }}
          </StateView>
        </div>
      </section>
    </>
  );
}
