/* Агенты: live-статус пула из agents_list - таблица «агент · статус · карточка ·
   модель · последний контакт · действия», фильтр по статусу, автообновление по курсору.
   Данные идут через AgentsApi (src/api/agents): мок-бэкенд по умолчанию,
   настоящий транспорт подключается заменой одного аргумента. Действия над агентом
   (пинг и вывод из пула) идут оптимистично: строка меняется сразу, ответ инструмента
   сверяется, при ошибке строка возвращается к прежнему снимку с причиной. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RawStyle } from '../components/RawStyle';
import {
  AGENT_STATUSES,
  AGENT_STATUS_LABELS,
  createAgentsApi,
  formatContact,
  type Agent,
  type AgentActions,
  type AgentStatus,
  type AgentsApi,
} from '../api/agents';
import { toToolError, toolErrorMessage, type ToolError } from '../api/errors';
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
.agents-actions { display: flex; align-items: center; gap: 6px; }
.agents-actions .btn { white-space: nowrap; }
.agents-pending { margin-left: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.agents-action-error { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 10px; padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--r-card); background: var(--danger-soft); color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
.agents-modal { width: 440px; max-width: calc(100vw - 32px); }
.agents-retire-reason { min-height: 76px; resize: vertical; }
.agents-retire-error { margin: 6px 0 0; color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
.agents-modal-actions { display: flex; justify-content: flex-end; gap: 8px; }
`;

export interface AgentsProps {
  api?: AgentsApi;
  /** период автообновления, мс; 0 - только ручное обновление */
  refreshMs?: number;
  /** Realtime-канал (mux с фолбэком на поллинг); нет - экран живёт прежним поллингом. */
  realtime?: PanelRealtimeSource;
}

/** Действие строки: занятость кнопки и её оптимистичное состояние. */
type AgentAction = 'ping' | 'retire';

/** Строка агента в снимке экрана: замена по id, остальные строки не трогаются. */
function replaceAgent(state: ScreenState<Agent[]>, next: Agent): ScreenState<Agent[]> {
  if (state.status !== 'ready') return state;
  return { ...state, data: state.data.map((agent) => (agent.id === next.id ? next : agent)) };
}

interface AgentsFeed {
  state: ScreenState<Agent[]>;
  cursor: number | null;
  refreshing: boolean;
  channel: PanelRealtimeHandle;
  reload: () => void;
  /** занятость строки: кнопка действия и пометка «пинг…» */
  pending: Record<string, AgentAction>;
  /** причина отказа пинга; ошибку ретайра показывает его модалка */
  actionError: string | null;
  dismissActionError: () => void;
  ping: (agent: Agent) => Promise<void>;
  retire: (agent: Agent, reason: string) => Promise<ToolError | null>;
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
  const [pending, setPending] = useState<Record<string, AgentAction>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const cursorRef = useRef<number | null>(null);
  const aliveRef = useRef(true);
  const inFlightRef = useRef(false);
  // Зеркало pending: защищает от двойного клика до перерисовки и от ответа поллинга в полёте.
  const pendingRef = useRef<Record<string, AgentAction>>({});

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
      // Ответ поллинга не затирает оптимистичное действие, которое ещё в полёте.
      if (Object.keys(pendingRef.current).length) return;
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

  const setPendingFor = useCallback((id: string, action: AgentAction | null) => {
    const next = { ...pendingRef.current };
    if (action) next[id] = action;
    else delete next[id];
    pendingRef.current = next;
    setPending(next);
  }, []);

  const applyAgent = useCallback((agent: Agent) => {
    setState((prev) => replaceAgent(prev, agent));
  }, []);

  /** Патч строки -> ответ инструмента -> откат снимка строки при ошибке. */
  const runAgentAction = useCallback(
    async (agent: Agent, action: AgentAction, run: () => Promise<Agent>): Promise<ToolError | null> => {
      if (pendingRef.current[agent.id]) return null;
      setActionError(null);
      setPendingFor(agent.id, action);
      // Ретайр сразу показывает терминальный статус; пинг оставляет статус и помечается «пинг…».
      applyAgent(action === 'retire' ? { ...agent, status: 'retired', cardId: null } : agent);
      try {
        applyAgent(await run());
        return null;
      } catch (error) {
        applyAgent(agent);
        return toToolError(error);
      } finally {
        setPendingFor(agent.id, null);
      }
    },
    [applyAgent, setPendingFor],
  );

  const ping = useCallback(
    async (agent: Agent) => {
      const actions = api.actions;
      if (!actions) return;
      const failure = await runAgentAction(agent, 'ping', () => actions.pingAgent(agent.id));
      if (failure) setActionError(toolErrorMessage(failure));
    },
    [api, runAgentAction],
  );

  const retire = useCallback(
    (agent: Agent, reason: string): Promise<ToolError | null> => {
      const actions = api.actions;
      if (!actions) return Promise.resolve(null);
      return runAgentAction(agent, 'retire', () => actions.retireAgent(agent.id, reason));
    },
    [api, runAgentAction],
  );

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
  // Пока действие в полёте, поллинг стоит: иначе ответ затрёт оптимистичную строку.
  const channelLive = channel.state === 'connected';
  const pendingCount = Object.keys(pending).length;
  useEffect(() => {
    if (refreshMs <= 0 || channelLive || pendingCount > 0) return;
    const timer = window.setInterval(() => {
      void load(true);
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [load, refreshMs, channelLive, pendingCount]);

  return {
    state,
    cursor,
    refreshing,
    channel,
    reload: () => { void load(false); },
    pending,
    actionError,
    dismissActionError: () => setActionError(null),
    ping,
    retire,
  };
}

function statusCounts(agents: readonly Agent[]): Record<AgentStatus, number> {
  const counts: Record<AgentStatus, number> = { running: 0, idle: 0, stale: 0, dead: 0, retired: 0 };
  for (const agent of agents) counts[agent.status] += 1;
  return counts;
}

function AgentStatusCell({ agent, pending }: { agent: Agent; pending?: AgentAction }) {
  return (
    <>
      <span className={'agent-status is-' + agent.status}>{AGENT_STATUS_LABELS[agent.status]}</span>
      {pending === 'ping' ? <span className="agents-pending" aria-live="polite">пинг…</span> : null}
    </>
  );
}

interface AgentTableProps {
  agents: Agent[];
  pending: Record<string, AgentAction>;
  /** Порт действий: без него таблица остаётся только для чтения. */
  actions?: AgentActions;
  onPing: (agent: Agent) => void;
  onRetire: (agent: Agent) => void;
}

function AgentTable({ agents, pending, actions, onPing, onRetire }: AgentTableProps) {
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
            {actions ? <th scope="col">действия</th> : null}
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <tr key={agent.id}>
              <td className="mono agents-name">
                {agent.id}
                {agent.arm === null ? null : <span className="agents-arm">arm {agent.arm}</span>}
              </td>
              <td><AgentStatusCell agent={agent} pending={pending[agent.id]} /></td>
              <td className="mono">{agent.cardId ?? '—'}</td>
              <td className="agents-model">{agent.model ?? '—'}</td>
              <td>
                <time dateTime={agent.lastContactAt ?? undefined} title={agent.lastContactAt ?? 'контакта не было'}>
                  {formatContact(agent.lastContactAt)}
                </time>
              </td>
              {actions ? (
                <td className="agents-actions">
                  {agent.status === 'retired' ? null : (
                    <>
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={() => onPing(agent)}
                        disabled={Boolean(pending[agent.id])}
                        aria-busy={pending[agent.id] === 'ping'}
                      >
                        {pending[agent.id] === 'ping' ? 'Пинг…' : 'Пинг'}
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={() => onRetire(agent)}
                        disabled={Boolean(pending[agent.id])}
                      >
                        Ретайр
                      </button>
                    </>
                  )}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface RetireDialogProps {
  agent: Agent;
  onClose: () => void;
  /** null - инструмент принял вывод; иначе причина отказа остаётся в модалке. */
  onSubmit: (reason: string) => Promise<ToolError | null>;
}

/** Подтверждение вывода: причина обязательна, ошибка инструмента не закрывает модалку. */
function RetireDialog({ agent, onClose, onSubmit }: RetireDialogProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function submit() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Причина обязательна: без неё агент не выводится');
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onSubmit(trimmed);
    setBusy(false);
    if (failure) setError(toolErrorMessage(failure));
    else onClose();
  }

  return (
    <>
      <div className="modal-backdrop" aria-hidden="true" onClick={() => { if (!busy) onClose(); }} />
      <div className="modal agents-modal" role="alertdialog" aria-modal="true" aria-labelledby="agents-retire-title">
        <div className="modal-head">
          <h1 className="modal-title" id="agents-retire-title">Вывести агента</h1>
        </div>
        <div className="modal-body">
          <p>
            Агент <span className="mono">{agent.id}</span> получит статус «выведен»: строка останется в пуле, а действия станут
            недоступны.
          </p>
          <div>
            <label className="field-label" htmlFor="agents-retire-reason">Причина</label>
            <textarea
              className="input agents-retire-reason"
              id="agents-retire-reason"
              value={reason}
              placeholder="Например: слот освобождён, модель больше не в пуле"
              onChange={(event) => {
                setReason(event.target.value);
                if (error) setError(null);
              }}
              disabled={busy}
              autoFocus
            />
          </div>
          {error ? <p className="agents-retire-error" role="alert">{error}</p> : null}
        </div>
        <div className="modal-foot">
          <div className="agents-modal-actions">
            <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
              Отмена
            </button>
            <button className="btn btn-danger" type="button" onClick={() => { void submit(); }} disabled={busy} aria-busy={busy}>
              {busy ? 'Ретайр…' : 'Ретайр'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export function Agents({ api, refreshMs = AGENTS_REFRESH_MS, realtime }: AgentsProps = {}) {
  const client = useMemo(() => api ?? createAgentsApi(), [api]);
  const { state, cursor, refreshing, channel, reload, pending, actionError, dismissActionError, ping, retire } = useAgentsFeed(
    client,
    refreshMs,
    realtime,
  );
  const [status, setStatus] = useState<AgentStatus | 'all'>('all');
  const [retireTarget, setRetireTarget] = useState<Agent | null>(null);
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
                  {actionError ? (
                    <div className="agents-action-error" role="alert">
                      <span>{actionError}</span>
                      <button className="btn btn-secondary btn-sm" type="button" onClick={dismissActionError}>
                        Понятно
                      </button>
                    </div>
                  ) : null}
                  {visible.length ? (
                    <AgentTable
                      agents={visible}
                      pending={pending}
                      actions={client.actions}
                      onPing={(agent) => { void ping(agent); }}
                      onRetire={setRetireTarget}
                    />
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
      {retireTarget ? (
        <RetireDialog agent={retireTarget} onClose={() => setRetireTarget(null)} onSubmit={(reason) => retire(retireTarget, reason)} />
      ) : null}
    </>
  );
}
