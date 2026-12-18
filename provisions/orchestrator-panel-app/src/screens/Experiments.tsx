/* S4/S6 · Эксперименты: идущие с CI, решения, бюджет ошибок, запуск/остановка,
   история; в настройках - веса боли, n_stop, kill-критерий с валидацией.
   Данные идут через ExperimentsApi (src/api/experiments): мок-бэкенд по умолчанию,
   настоящий транспорт подключается заменой одного аргумента. */
import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import { RawStyle } from '../components/RawStyle';
import { toolErrorMessage } from '../api/errors';
import { useAsyncQuery } from '../api/hooks';
import { dataOf } from '../api/screenState';
import { StateView } from '../api/StateView';
import {
  DECISION_LABELS,
  EXPERIMENT_DECISIONS,
  EXPERIMENT_LEVERS,
  PAIN_METRICS,
  PAIN_METRIC_LABELS,
  STATUS_LABELS,
  createExperimentsApi,
  errorBudgetExceeded,
  errorBudgetShare,
  experimentProgress,
  formatCi,
  formatDay,
  formatPct,
  hasSettingsErrors,
  leverOf,
  settingsEqual,
  validateExperimentsSettings,
  type ErrorBudget,
  type Experiment,
  type ExperimentDecision,
  type ExperimentHistoryEntry,
  type ExperimentsApi,
  type ExperimentsOverview,
  type ExperimentsSettings,
  type PainMetric,
} from '../api/experiments';
import {
  DECISION_CHIP_LABELS,
  createExperimentsHistoryApi,
  type ExperimentsHistoryApi,
} from '../api/experimentsHistory';
import type { EventEnvelope } from '../api/types';
import {
  dedupeById,
  realtimeBadge,
  usePanelRealtime,
  type PanelRealtimeSource,
} from '../hooks/useRealtimeChannel';

/* новые элементы этого среза: у макета владельца их ещё нет */
const EXPERIMENTS_CSS = `
.exp-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.exp-start { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: end; gap: 12px; margin-top: 12px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
.exp-card-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.exp-stop { display: flex; align-items: end; gap: 8px; margin-top: 8px; }
.exp-stop .field { flex: 1; }
.exp-progress { display: grid; gap: 4px; margin-top: 8px; }
.exp-progress-row { display: flex; justify-content: space-between; gap: 8px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
.exp-progress .exp-bar { margin: 0; }
.exp-history { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 0; }
.exp-history li { display: grid; grid-template-columns: 64px 72px minmax(0, 1fr) auto; gap: 8px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--border); font-size: var(--fs-small); line-height: var(--lh-small); }
.exp-history li:first-child { border-top: 0; }
.exp-history time, .exp-history .exp-history-kind { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
.exp-history .exp-history-kind { text-transform: uppercase; }
.exp-history .exp-history-actor { color: var(--text-muted); font-size: var(--fs-micro); }
.exp-settings { display: block; }
.exp-settings-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.exp-settings-actions .modal-hint { margin-right: auto; }
.exp-field-error { margin-top: 2px; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.exp-save-error { margin-top: 8px; }
.exp-history-card { gap: 10px; }
.exp-history-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; }
.exp-history-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
.exp-history-kpi { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.exp-history-kpi strong { color: var(--success-ink); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; font-variant-numeric: tabular-nums; }
.exp-history-kpi .exp-meta { margin: 0; }
.exp-history-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 2px 0 8px; }
.exp-history-toolbar .field-label { margin: 0; }
.exp-history-toolbar .select-wrap { min-width: 180px; }
.exp-history-count { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
.exp-history-table-wrap { overflow-x: auto; }
.exp-history-table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
.exp-history-table th { padding: 0 8px 6px 0; border-bottom: 1px solid var(--border); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; text-align: left; white-space: nowrap; }
.exp-history-table td { padding: 7px 8px 7px 0; border-bottom: 1px solid var(--border); vertical-align: middle; }
.exp-history-table tbody tr:last-child td { border-bottom: 0; }
.exp-history-table .exp-rule { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
.exp-history-table .exp-num { text-align: right; font-variant-numeric: tabular-nums; }
.exp-history-table .exp-date { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
.exp-history-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
.exp-history-chip.is-adopt { background: var(--success-soft); color: var(--success-ink); }
.exp-history-chip.is-revert { background: var(--danger-soft); color: var(--danger-ink); }
.exp-history-chip.is-extend { background: var(--accent-soft); color: var(--accent-ink); }
@media (max-width: 900px) { .exp-start { grid-template-columns: 1fr; } }
`;

export interface ExperimentsProps {
  api?: ExperimentsApi;
}

/** Экран S4 принимает и API истории решений: блок грузится отдельно от обзора. */
export interface ExperimentsScreenProps extends ExperimentsProps {
  historyApi?: ExperimentsHistoryApi;
  /** Realtime-канал (mux с фолбэком на поллинг); нет - экран живёт ручной перезагрузкой. */
  realtime?: PanelRealtimeSource;
}

/** События петли: эксперимент или его рука - повод тихо перечитать обзор. */
function isExperimentEvent(event: EventEnvelope): boolean {
  return event.expId !== null || event.kind.startsWith('experiment_');
}

function signedPctOf(value: number | null): string {
  return value === null ? 'нет данных' : formatPct(value);
}

function decisionText(experiment: Experiment): string {
  if (experiment.status === 'running') return '';
  if (experiment.status === 'adopted') {
    const evaluation = experiment.evaluation;
    return `${formatPct(evaluation?.effectPct ?? null)} ${formatCi(evaluation?.ciPct)} · решение ${DECISION_LABELS[experiment.decision ?? 'adopt']}`;
  }
  return 'причина: ' + (experiment.decisionReason ?? experiment.stopReason ?? 'нет данных');
}

function StartForm({ busy, onStart, onCancel }: { busy: boolean; onStart: (ruleId: string, note: string) => void; onCancel: () => void }) {
  const [ruleId, setRuleId] = useState(EXPERIMENT_LEVERS[0].key);
  const [note, setNote] = useState('');
  const lever = leverOf(ruleId);

  function submit(event: FormEvent) {
    event.preventDefault();
    onStart(ruleId, note.trim());
  }

  return (
    <form className="exp-start" onSubmit={submit} aria-label="Запустить эксперимент">
      <div className="field">
        <label className="field-label" htmlFor="exp-lever">Рычаг</label>
        <div className="select-wrap">
          <select className="select" id="exp-lever" value={ruleId} onChange={(event) => setRuleId(event.target.value)}>
            {EXPERIMENT_LEVERS.map((item) => (
              <option key={item.key} value={item.key}>{item.no}. {item.key} · {item.metric}</option>
            ))}
          </select>
          <i className="i i-chev-down" aria-hidden="true" />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="exp-note">Заметка</label>
        <input className="input" id="exp-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="что меняем и зачем" />
      </div>
      <div className="exp-card-actions" style={{ marginTop: 0 }}>
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>
          <i className="i i-play" aria-hidden="true" />Запустить
        </button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>Отмена</button>
      </div>
      {lever ? <p className="exp-meta" style={{ gridColumn: '1 / -1' }}>правило: {lever.rule} · варианты: {lever.variants}</p> : null}
    </form>
  );
}

function StopForm({ experiment, busy, onStop, onCancel }: { experiment: Experiment; busy: boolean; onStop: (id: string, reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    onStop(experiment.id, reason.trim());
  }

  return (
    <form className="exp-stop" onSubmit={submit} aria-label={'Остановить ' + experiment.id}>
      <div className="field">
        <label className="field-label" htmlFor={'stop-' + experiment.id}>Причина остановки</label>
        <input
          className="input"
          id={'stop-' + experiment.id}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="почему останавливаем - попадёт в журнал"
        />
      </div>
      <button className="btn btn-danger btn-sm" type="submit" disabled={busy || !reason.trim()}>Остановить эксперимент</button>
      <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>Отмена</button>
    </form>
  );
}

function RunningCard({ experiment, busy, onStop }: { experiment: Experiment; busy: boolean; onStop: (id: string, reason: string) => void }) {
  const [stopOpen, setStopOpen] = useState(false);
  const progress = experimentProgress(experiment);
  const lever = leverOf(experiment.ruleId);

  return (
    <article className="metric-card exp-card" aria-label={'Эксперимент ' + experiment.id + ': ' + experiment.ruleId}>
      <div className="metric-head">
        <h3>{experiment.ruleId}</h3>
        <span className="exp-status is-running">{STATUS_LABELS[experiment.status]}</span>
      </div>
      <p className="exp-meta">{lever?.metric ?? experiment.decisionRule.metric} · n_stop {experiment.decisionRule.nStopCards} карточек / {experiment.decisionRule.nStopEvents} событий</p>
      <div className="exp-arms">
        <span className="exp-arm">A <strong>{experiment.evaluation?.nA ?? 0}</strong></span>
        <span className="exp-arm">B <strong>{experiment.evaluation?.nB ?? 0}</strong></span>
      </div>
      <div className="exp-effect">
        <span className="exp-effect-value">{signedPctOf(experiment.evaluation?.effectPct ?? null)}</span>
        <span className="exp-ci">{formatCi(experiment.evaluation?.ciPct)}</span>
      </div>
      <div className="exp-progress" aria-label={'Прогресс до n_stop: ' + experiment.id}>
        <div className="exp-progress-row"><span>карточки {progress.cards}/{experiment.decisionRule.nStopCards}</span><span>{Math.round(progress.cardsPct)}%</span></div>
        <div className="exp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.cardsPct)} aria-label={'карточек на руку: ' + progress.cards + ' из ' + experiment.decisionRule.nStopCards}>
          <i style={{ width: progress.cardsPct + '%' }} />
        </div>
        <div className="exp-progress-row"><span>события {progress.events}/{experiment.decisionRule.nStopEvents}</span><span>{Math.round(progress.eventsPct)}%</span></div>
        <div className="exp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.eventsPct)} aria-label={'событий на руку: ' + progress.events + ' из ' + experiment.decisionRule.nStopEvents}>
          <i style={{ width: progress.eventsPct + '%' }} />
        </div>
        {progress.reached ? <p className="exp-meta">n_stop достигнут - можно принимать решение</p> : null}
      </div>
      {stopOpen ? (
        <StopForm
          experiment={experiment}
          busy={busy}
          onStop={onStop}
          onCancel={() => setStopOpen(false)}
        />
      ) : (
        <div className="exp-card-actions">
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => setStopOpen(true)}>Остановить</button>
        </div>
      )}
    </article>
  );
}

function ErrorBudgetCard({ budget }: { budget: ErrorBudget }) {
  const share = errorBudgetShare(budget);
  const exceeded = errorBudgetExceeded(budget);
  return (
    <article className="metric-card exp-card">
      <div className="metric-head">
        <h3>Бюджет ошибок</h3>
        <span className="metric-sub">доля красных / окно</span>
      </div>
      <div className="exp-budget">
        <strong>{budget.red}</strong>
        <span>/ {budget.windowCards} · {Math.round(share)}% при пороге {budget.thresholdPct}%</span>
      </div>
      <div
        className="exp-bar"
        role="img"
        aria-label={'Бюджет ошибок: ' + budget.red + ' красных из ' + budget.windowCards + ', порог ' + budget.thresholdPct + '%'}
      >
        <i style={{ width: Math.min(100, share) + '%' }} />
      </div>
      <p className="exp-meta">{exceeded ? 'порог превышен - новые эксперименты не стартуют' : 'в пределах порога'}</p>
    </article>
  );
}

function HistoryList({ entries }: { entries: ExperimentHistoryEntry[] }) {
  return (
    <article className="metric-card" aria-label="История экспериментов">
      <div className="metric-head">
        <h3>История экспериментов</h3>
        <span className="metric-sub">{entries.length} записей</span>
      </div>
      {entries.length ? (
        <ol className="exp-history">
          {entries.map((entry) => (
            <li key={entry.id}>
              <time dateTime={entry.at}>{formatDay(entry.at)}</time>
              <span className="exp-history-kind">{entry.kind}</span>
              <span>{entry.text}</span>
              <span className="exp-history-actor">{entry.actor}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="feed-hint">История пуста</p>
      )}
    </article>
  );
}

/** Блок S4 «История решений»: журнал решений петли отдельным запросом - его ошибка не гасит обзор. */
function DecisionsHistory({ api }: { api?: ExperimentsHistoryApi }) {
  const client = useMemo(() => api ?? createExperimentsHistoryApi(), [api]);
  const { state, reload } = useAsyncQuery(() => client.report(), [client], {
    emptyWhen: (data) => data.records.length === 0,
  });
  const [filter, setFilter] = useState<'all' | ExperimentDecision>('all');
  const summary = dataOf(state)?.summary;

  return (
    <article className="metric-card exp-history-card" aria-label="История решений">
      <div className="exp-history-head">
        <h3>История решений</h3>
        <span className="exp-history-kpi">
          средний эффект принятых <strong>{summary ? formatPct(summary.avgEffect) : '…'}</strong>
          {summary ? <span className="exp-meta">принято {summary.adopted} · откачено {summary.reverted} · продлено {summary.extended}</span> : null}
        </span>
      </div>
      <StateView
        state={state}
        onRetry={reload}
        skeleton="list"
        empty={{ title: 'Решений пока нет', text: 'Журнал заполнится, когда петля примет первое решение по эксперименту.' }}
      >
        {(data) => {
          const shown = filter === 'all' ? data.records : data.records.filter((record) => record.decision === filter);
          return (
            <>
              <div className="exp-history-toolbar">
                <label className="field-label" htmlFor="exp-history-filter">Решение</label>
                <div className="select-wrap">
                  <select
                    className="select"
                    id="exp-history-filter"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value as 'all' | ExperimentDecision)}
                  >
                    <option value="all">Все решения</option>
                    {EXPERIMENT_DECISIONS.map((decision) => (
                      <option key={decision} value={decision}>{DECISION_CHIP_LABELS[decision]}</option>
                    ))}
                  </select>
                  <i className="i i-chev-down" aria-hidden="true" />
                </div>
                <span className="exp-history-count">{shown.length} из {data.records.length}</span>
              </div>
              {shown.length ? (
                <div className="exp-history-table-wrap">
                  <table className="exp-history-table" aria-label="История решений по экспериментам">
                    <thead>
                      <tr>
                        <th scope="col">Правило</th>
                        <th scope="col">Решение</th>
                        <th scope="col">Эффект, CI</th>
                        <th scope="col" className="exp-num">Карточек</th>
                        <th scope="col">Дата</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((record) => (
                        <tr key={record.id}>
                          <td className="exp-rule">{record.ruleId}</td>
                          <td><span className={'exp-history-chip is-' + record.decision}>{DECISION_CHIP_LABELS[record.decision]}</span></td>
                          <td>{formatPct(record.effectPct)} <span className="exp-ci">{formatCi(record.ci)}</span></td>
                          <td className="exp-num">{record.nCards}</td>
                          <td className="exp-date">{record.stoppedAt ? formatDay(record.stoppedAt) : 'идёт'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="exp-history-count">Нет решений с этим фильтром</p>
              )}
            </>
          );
        }}
      </StateView>
    </article>
  );
}

export function Experiments({ api, historyApi, realtime }: ExperimentsScreenProps = {}) {
  const client = useMemo(() => api ?? createExperimentsApi(), [api]);
  const { state, reload } = useAsyncQuery(() => client.overview(), [client], {
    emptyWhen: (data) => data.experiments.length === 0,
  });
  const [startOpen, setStartOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Тихий срез от realtime: не подменяет StateView и не мигает скелетоном.
  const [liveOverview, setLiveOverview] = useState<ExperimentsOverview | null>(null);
  const liveSeq = useRef(0);

  const refreshLive = useCallback(async () => {
    const seq = ++liveSeq.current;
    try {
      const next = await client.overview();
      if (seq === liveSeq.current) setLiveOverview(next);
    } catch {
      // Тихий добор не гасит экран: следующая загрузка покажет ошибку через StateView.
    }
  }, [client]);

  const onRealtimeEvents = useCallback((events: EventEnvelope[]) => {
    if (events.some(isExperimentEvent)) void refreshLive();
  }, [refreshLive]);

  const channel = usePanelRealtime({
    ...(realtime ?? {}),
    enabled: Boolean(realtime),
    onEvents: onRealtimeEvents,
  });
  const badge = realtimeBadge(channel.state, channel.source);

  const overview = liveOverview ?? dataOf(state);
  // Эксперимент уникален по id: повтор в ответе сервера не размножает карточки и решения.
  const experiments = dedupeById(overview?.experiments ?? []);
  const running = experiments.filter((experiment) => experiment.status === 'running');
  const decided = experiments.filter((experiment) => experiment.status !== 'running');
  const runningLabel = state.status === 'ready' ? running.length + ' идут' : state.status === 'empty' ? '0 идут' : '…';

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      // Ручное действие свежее тихого среза: сбрасываем его до новой загрузки.
      liveSeq.current += 1;
      setLiveOverview(null);
      reload();
      return true;
    } catch (error) {
      setActionError(toolErrorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function start(ruleId: string, note: string): Promise<void> {
    const done = await run(() => client.start(note ? { ruleId, note } : { ruleId }));
    if (done) setStartOpen(false);
  }

  async function stop(id: string, reason: string): Promise<void> {
    await run(() => client.stop({ id, reason }));
  }

  return (
    <>
      <RawStyle screenKey="04-metrics" />
      <style>{EXPERIMENTS_CSS}</style>
      <section className="exp-section" aria-label="Эксперименты">
        <div className="exp-head">
          <div>
            <h2>Эксперименты</h2>
            <p className="exp-sub">Идущие, последние решения и бюджет ошибок</p>
          </div>
          <div className="exp-head-actions">
            <span role="status" aria-live="polite" title={badge.title} style={badge.style}>{badge.label}</span>
            <span className="exp-count">{runningLabel}</span>
            <button className="btn btn-primary btn-sm" type="button" aria-expanded={startOpen} onClick={() => setStartOpen((value) => !value)}>
              <i className="i i-play" aria-hidden="true" />Запустить эксперимент
            </button>
            <button className="btn btn-secondary btn-sm" type="button" aria-expanded={historyOpen} onClick={() => setHistoryOpen((value) => !value)}>
              <i className="i i-clock" aria-hidden="true" />Посмотреть историю
            </button>
          </div>
        </div>

        {actionError ? (
          <div className="calib-error" role="alert" style={{ display: 'flex' }}>
            <i className="i i-alert" aria-hidden="true" />
            <div className="calib-error-copy"><strong>Действие не выполнено</strong><p>{actionError}</p></div>
          </div>
        ) : null}

        {startOpen ? (
          <StartForm busy={busy} onStart={start} onCancel={() => setStartOpen(false)} />
        ) : null}

        <StateView
          state={state}
          onRetry={reload}
          skeleton="list"
          empty={{
            title: 'Экспериментов нет',
            text: 'Запустится по боли из журнала - или запусти вручную кнопкой выше.',
          }}
        >
          {(data) => (
            <>
              <div className="exp-grid">
                {running.map((experiment) => (
                  <RunningCard key={experiment.id} experiment={experiment} busy={busy} onStop={stop} />
                ))}
                <ErrorBudgetCard budget={data.errorBudget} />
              </div>
              {decided.length ? (
                <div className="exp-decisions" aria-label="Последние решения по экспериментам">
                  {decided.map((experiment) => (
                    <span className={'exp-decision' + (experiment.status === 'reverted' ? ' is-reverted' : '')} key={experiment.id}>
                      <i className={'i ' + (experiment.status === 'adopted' ? 'i-check' : 'i-x')} aria-hidden="true" />
                      {experiment.ruleId} - {STATUS_LABELS[experiment.status]} {decisionText(experiment)}
                    </span>
                  ))}
                </div>
              ) : null}
              {historyOpen ? <HistoryList entries={data.history} /> : null}
            </>
          )}
        </StateView>

        <DecisionsHistory api={historyApi} />
      </section>
    </>
  );
}

/* ---------- S6: настройки экспериментов ---------- */

function NumberField({ id, label, value, error, unit, min, max, step, onChange }: {
  id: string;
  label: string;
  value: number;
  error?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (raw: string) => void;
}) {
  const input = (
    <input
      className="input"
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      value={Number.isFinite(value) ? value : ''}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? id + '-error' : undefined}
      onChange={(event) => onChange(event.target.value)}
    />
  );
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {unit ? <div className="unit-input">{input}<span>{unit}</span></div> : input}
      {error ? <p className="exp-field-error" id={id + '-error'}>{error}</p> : null}
    </div>
  );
}

function SettingsForm({ initial, client }: { initial: ExperimentsSettings; client: ExperimentsApi }) {
  const [baseline, setBaseline] = useState(initial);
  const [draft, setDraft] = useState<ExperimentsSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const model = draft ?? baseline;
  const errors = validateExperimentsSettings(model);
  const dirty = !settingsEqual(model, baseline);
  const canSave = dirty && !hasSettingsErrors(errors) && !saving;

  function patchNumber(key: Exclude<keyof ExperimentsSettings, 'painWeights'>, raw: string): void {
    const value = raw === '' ? Number.NaN : Number(raw);
    setDraft({ ...model, [key]: value });
    setNotice(null);
  }

  function patchWeight(metric: PainMetric, raw: string): void {
    const value = raw === '' ? Number.NaN : Number(raw);
    setDraft({ ...model, painWeights: { ...model.painWeights, [metric]: value } });
    setNotice(null);
  }

  async function save(): Promise<void> {
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await client.saveSettings(model);
      setBaseline(saved);
      setDraft(null);
      setNotice('Сохранено');
    } catch (error) {
      setSaveError(toolErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function cancel(): void {
    setDraft(null);
    setNotice(null);
    setSaveError(null);
  }

  return (
    <>
      <div className="exp-block-title">Веса боли</div>
      <div className="exp-weights">
        {PAIN_METRICS.map((metric) => (
          <NumberField
            key={metric}
            id={'exp-w-' + metric}
            label={PAIN_METRIC_LABELS[metric]}
            value={model.painWeights[metric]}
            error={errors[`painWeights.${metric}`]}
            min={0}
            step={0.1}
            onChange={(raw) => patchWeight(metric, raw)}
          />
        ))}
      </div>

      <div className="exp-block-title">Параметры</div>
      <div className="exp-fields">
        <NumberField id="exp-concurrent" label="maxConcurrent" value={model.maxConcurrent} error={errors.maxConcurrent} min={1} max={10} onChange={(raw) => patchNumber('maxConcurrent', raw)} />
        <NumberField id="exp-stop-cards" label="nStop карточек" value={model.nStopCards} error={errors.nStopCards} min={1} onChange={(raw) => patchNumber('nStopCards', raw)} />
        <NumberField id="exp-stop-events" label="nStop событий" value={model.nStopEvents} error={errors.nStopEvents} min={1} onChange={(raw) => patchNumber('nStopEvents', raw)} />
        <NumberField id="exp-kill" label="kill-критерий" value={model.killCriterionPct} error={errors.killCriterionPct} unit="%" min={0} max={100} onChange={(raw) => patchNumber('killCriterionPct', raw)} />
        <NumberField id="exp-calibration" label="окно калибровки" value={model.calibrationWindowCards} error={errors.calibrationWindowCards} unit="карточек" min={1} onChange={(raw) => patchNumber('calibrationWindowCards', raw)} />
        <NumberField id="exp-budget" label="порог бюджета ошибок" value={model.errorBudgetThresholdPct} error={errors.errorBudgetThresholdPct} unit="%" min={0} max={100} onChange={(raw) => patchNumber('errorBudgetThresholdPct', raw)} />
      </div>

      {saveError ? (
        <div className="calib-error exp-save-error" role="alert" style={{ display: 'flex' }}>
          <i className="i i-alert" aria-hidden="true" />
          <div className="calib-error-copy"><strong>Не сохранено</strong><p>{saveError}</p></div>
        </div>
      ) : null}

      <div className="exp-settings-actions">
        <span className="modal-hint" role="status">
          {notice ?? (hasSettingsErrors(errors) ? 'Есть ошибки - Save заблокирован' : dirty ? 'Есть несохранённые изменения' : 'Изменений нет')}
        </span>
        {dirty ? <button className="btn btn-secondary" type="button" onClick={cancel}>Отмена</button> : null}
        <button className="btn btn-primary" type="button" onClick={save} disabled={!canSave}>Сохранить</button>
      </div>
    </>
  );
}

export function ExperimentsSettings({ api }: ExperimentsProps = {}) {
  const client = useMemo(() => api ?? createExperimentsApi(), [api]);
  const { state, reload } = useAsyncQuery(() => client.settings(), [client]);

  return (
    <>
      <RawStyle screenKey="06-settings" />
      <style>{EXPERIMENTS_CSS}</style>
      <section className="exp-settings" aria-label="Эксперименты">
        <div className="set-head">
          <h2>Эксперименты</h2>
          <p>Веса боли, параметры запуска и журнал экспериментов.</p>
        </div>
        <StateView
          state={state}
          onRetry={reload}
          skeleton="list"
          empty={{ title: 'Настроек нет', text: 'Сервер вернул пустой ответ - повтори запрос.' }}
        >
          {(initial) => <SettingsForm initial={initial} client={client} />}
        </StateView>
      </section>
    </>
  );
}
