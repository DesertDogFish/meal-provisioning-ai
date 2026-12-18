/* D4 · S4 Метрики: KPI-ряд, графики, калибровка, эксперименты.
   Данные - мок панели (бэкенда нет): считаются из строк итераций, чтобы KPI,
   таблица и графики не расходились между собой. */
import { useMemo, useState, type CSSProperties } from 'react';
import { RawStyle } from '../components/RawStyle';
import { usePanel } from '../components/panelStore';
import { INITIAL_CARDS } from '../components/panelData';
import { useAsyncQuery } from '../api/hooks';
import { StateView } from '../api/StateView';
import {
  EMPTY_FILTERS,
  METRICS_FILTER_ALL,
  createMetricsApi,
  facetValues,
  filterIterationRows,
  sortIterationRows,
  type IterationFilters,
  type IterationRow as LiveIterationRow,
  type IterationSortKey,
  type MetricsApi,
  type MetricsReport,
  type SortDirection,
} from '../api/metrics';

export type PeriodDays = 7 | 30 | 90;

/** Дата отсчёта мока: периоды 7/30/90 считаются от неё, а не от системных часов. */
export const METRICS_TODAY = '2026-12-18';

export interface IterationRow {
  id: string;
  /** yyyy-mm-dd */
  date: string;
  c: number;
  estimateMin: number;
  factMin: number;
  codeMin: number;
  reviewMin: number;
  startLagMin: number;
  model: string;
}

export interface Experiment {
  id: string;
  lever: string;
  status: 'running' | 'accepted' | 'reverted';
  armA: number;
  armB: number;
  effectPct: number;
  ciLow: number;
  ciHigh: number;
  since: string;
  meta: string;
  budget?: { red: number; threshold: number; windowCards: number };
}

export interface CalibrationRow {
  model: string;
  /** k для C1..C5 по индексам 0..4 */
  ks: number[];
  trust: number;
}

export interface MetricsData {
  iterations: IterationRow[];
  experiments: Experiment[];
  calibration: CalibrationRow[];
}

function shiftDays(iso: string, days: number): string {
  const date = new Date(iso + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Число или null: пустой список не притворяется нулём. */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function filterByPeriod(rows: readonly IterationRow[], days: PeriodDays, today = METRICS_TODAY): IterationRow[] {
  const cutoff = Date.parse(today + 'T23:59:59Z') - days * 86_400_000;
  return rows.filter((row) => Date.parse(row.date + 'T00:00:00Z') >= cutoff);
}

/** Средняя абсолютная ошибка прогноза в процентах (MAPE). */
export function forecastErrorPct(rows: readonly IterationRow[]): number | null {
  if (!rows.length) return null;
  const sum = rows.reduce((acc, row) => acc + (Math.abs(row.factMin - row.estimateMin) / row.estimateMin) * 100, 0);
  return Math.round(sum / rows.length);
}

/** k - минут на единицу сложности: медиана факт / C. */
export function calibrationK(rows: readonly IterationRow[]): number | null {
  const k = median(rows.map((row) => row.factMin / row.c));
  return k === null ? null : Math.round(k * 10) / 10;
}

/** Flow efficiency - доля активной работы в общем времени цикла. */
export function flowEfficiency(rows: readonly IterationRow[]): number | null {
  const fact = rows.reduce((acc, row) => acc + row.factMin, 0);
  if (!fact) return null;
  const work = rows.reduce((acc, row) => acc + row.codeMin + row.reviewMin, 0);
  return Math.round((work / fact) * 100);
}

export function throughputPerDay(rows: readonly IterationRow[], days: number): number | null {
  if (!rows.length) return null;
  return Math.round((rows.length / days) * 10) / 10;
}

const CARD_IDS = INITIAL_CARDS.filter((card) => card.columnId === 'done' || card.columnId === 'archive').map((card) => card.id);
const MODELS = ['Flash 4.1', 'Savant 1.4'];

/** Демо-итерации: реальные карточки доски, чтобы клик по строке открывал drawer. */
export const DEFAULT_ITERATIONS: IterationRow[] = CARD_IDS.map((id, index) => {
  const card = INITIAL_CARDS.find((item) => item.id === id);
  const c = Number(card?.size?.slice(1) ?? 2);
  const estimateMin = card?.estimate ?? c * 8;
  const factMin = Math.round(estimateMin * (0.82 + ((index * 7) % 9) / 20));
  return {
    id,
    date: shiftDays(METRICS_TODAY, -index * 4),
    c,
    estimateMin,
    factMin,
    codeMin: Math.round(factMin * 0.62),
    reviewMin: Math.max(1, Math.round(factMin * 0.12)),
    startLagMin: Math.max(2, 7 - Math.floor(index / 4)),
    model: MODELS[index % MODELS.length],
  };
});

export const DEFAULT_CALIBRATION: CalibrationRow[] = [
  { model: 'Flash 4.1', ks: [8.4, 9.6, 10.8, 11.7, 12.4], trust: 78 },
  { model: 'Savant 1.4', ks: [7.9, 9.1, 10.2, 11, 11.8], trust: 64 },
];

export const DEFAULT_EXPERIMENTS: Experiment[] = [
  {
    id: 'exp17', lever: 'maxSessionMinutes', status: 'running', armA: 6, armB: 7,
    effectPct: -24, ciLow: -41, ciHigh: -6, since: '12.12', meta: 'вместо 30 мин · с 12.12',
    budget: { red: 4, threshold: 3, windowCards: 20 },
  },
  {
    id: 'exp18', lever: 'tickIntervalSec', status: 'running', armA: 5, armB: 6,
    effectPct: -8, ciLow: -19, ciHigh: 4, since: '15.12', meta: 'вместо 15 с · с 15.12',
  },
  {
    id: 'exp15', lever: 'maxContextTokens', status: 'accepted', armA: 0, armB: 0,
    effectPct: -11, ciLow: -18, ciHigh: -2, since: '14.12', meta: 'принят 14.12',
  },
  {
    id: 'exp12', lever: 'reviewWipLimit', status: 'reverted', armA: 0, armB: 0,
    effectPct: 6, ciLow: -3, ciHigh: 15, since: '12.12', meta: 'откачен 12.12',
  },
];

export const DEFAULT_METRICS: MetricsData = {
  iterations: DEFAULT_ITERATIONS,
  experiments: DEFAULT_EXPERIMENTS,
  calibration: DEFAULT_CALIBRATION,
};

export interface MetricsProps {
  data?: MetricsData;
  today?: string;
  /** стартовое состояние ошибки блока калибровки: остальные блоки живут */
  calibrationError?: boolean;
}

function pct(value: number | null, suffix = '%'): string {
  return value === null ? '—' : value + suffix;
}

function num(value: number | null): string {
  return value === null ? '—' : String(value);
}

function signed(value: number, suffix = '%'): string {
  return (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value) + suffix;
}

function deltaClass(value: number, goodWhenNegative = false): string {
  if (value === 0) return 'kpi-delta is-flat';
  const good = goodWhenNegative ? value < 0 : value > 0;
  return 'kpi-delta ' + (good ? 'is-good' : 'is-bad');
}

interface SeriesPoint {
  x: number;
  y: number;
  value: number;
  label: string;
  n: number;
}

function seriesPoints(values: readonly number[], labels: readonly string[]): SeriesPoint[] {
  const max = Math.max(...values, 1);
  return values.map((value, index) => ({
    x: values.length === 1 ? 50 : (index / (values.length - 1)) * 100,
    y: (value / max) * 100,
    value,
    label: labels[index] ?? String(index + 1),
    n: 1,
  }));
}

function polyline(points: readonly SeriesPoint[]): string {
  return points.map((point) => point.x.toFixed(2) + ',' + (100 - point.y).toFixed(2)).join(' ');
}

function areaPath(points: readonly SeriesPoint[]): string {
  if (!points.length) return '';
  return 'M' + points.map((point) => point.x.toFixed(2) + ',' + (100 - point.y).toFixed(2)).join(' L') + ' L100,100 L0,100 Z';
}

function EmptyBlock({ text = 'нет данных: нужен замер' }: { text?: string }) {
  return <p className="feed-hint" role="status">{text}</p>;
}

function MetricHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="metric-head">
      <h3>{title}</h3>
      {sub ? <span className="metric-sub">{sub}</span> : null}
    </div>
  );
}

function LineChart({ points, ariaLabel }: { points: SeriesPoint[]; ariaLabel: string }) {
  const [hover, setHover] = useState<SeriesPoint | null>(null);
  const max = Math.max(...points.map((point) => point.value), 1);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="plot" role="img" aria-label={ariaLabel}>
      {ticks.map((tick) => (
        <span key={'y' + tick} className="y-label" style={{ bottom: tick * 100 + '%' }}>{Math.round(max * tick)}</span>
      ))}
      {ticks.map((tick) => (
        <i key={'g' + tick} className="plot-grid" style={{ bottom: tick * 100 + '%' }} />
      ))}
      <i className="plot-target" style={{ bottom: '75%' }} aria-hidden="true" />
      <svg className="plot-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="area" d={areaPath(points)} />
        <polyline className="line" points={polyline(points)} />
      </svg>
      {points.map((point) => (
        <button
          key={point.label + point.x}
          type="button"
          aria-label={point.label + ': ' + point.value + ' мин, n=' + point.n}
          onMouseEnter={() => setHover(point)}
          onMouseLeave={() => setHover(null)}
          onFocus={() => setHover(point)}
          onBlur={() => setHover(null)}
          style={{
            position: 'absolute', left: point.x + '%', bottom: point.y + '%', width: 16, height: 16,
            transform: 'translate(-50%, 50%)', borderRadius: '50%', border: 'none',
            background: 'transparent', cursor: 'pointer', padding: 0,
          }}
        />
      ))}
      {hover ? (
        <div
          role="tooltip"
          style={{
            position: 'absolute', left: hover.x + '%', bottom: 'calc(' + hover.y + '% + 14px)',
            transform: 'translateX(-50%)', zIndex: 3, padding: '4px 8px',
            border: '1px solid var(--border)', borderRadius: 'var(--r-chip)',
            background: 'var(--surface)', color: 'var(--text)', whiteSpace: 'nowrap',
            fontSize: 'var(--fs-micro)', lineHeight: 'var(--lh-micro)', pointerEvents: 'none',
          }}
        >
          {hover.label} · {hover.value} мин · n={hover.n}
        </div>
      ) : null}
    </div>
  );
}

function BarChart({ rows }: { rows: { c: number; errorPct: number }[] }) {
  const max = Math.max(...rows.map((row) => row.errorPct), 10);
  const ticks = [0, 0.333, 0.667, 1];
  return (
    <>
      <div className="plot" role="img" aria-label={'Ошибка прогноза по C: ' + rows.map((row) => 'C' + row.c + ' ' + row.errorPct + '%').join(', ')}>
        {ticks.map((tick) => (
          <span key={'y' + tick} className="y-label" style={{ bottom: tick * 100 + '%' }}>{Math.round(max * tick)}</span>
        ))}
        {ticks.map((tick) => (
          <i key={'g' + tick} className="plot-grid" style={{ bottom: tick * 100 + '%' }} />
        ))}
        <div className="bars">
          {rows.map((row) => {
            const height = (row.errorPct / max) * 100;
            return (
              <div className="bar-col" key={row.c}>
                <span className="bar-val" style={{ '--h': height + '%', bottom: 'calc(' + height + '% + 3px)' } as CSSProperties}>{row.errorPct}%</span>
                <div className="bar" style={{ '--h': height + '%' } as CSSProperties} />
              </div>
            );
          })}
        </div>
      </div>
      <div className="bar-x" aria-hidden="true">
        {rows.map((row) => <span key={row.c}>C{row.c}</span>)}
      </div>
    </>
  );
}

function SparkRow({ label, value, points, tone }: { label: string; value: number; points: SeriesPoint[]; tone?: 'lag' }) {
  return (
    <div className="spark-row">
      <div className="spark-side">
        <span className="spark-label"><span className={'spark-dot' + (tone === 'lag' ? ' is-lag' : '')} />{label}</span>
        <span className="spark-value">{value} <span className="unit">мин</span></span>
      </div>
      <svg className="spark" viewBox="0 0 100 36" preserveAspectRatio="none" role="img" aria-label={label + ': ' + value + ' минут'}>
        <polyline className={'spark-line' + (tone === 'lag' ? ' is-lag' : ' is-work')} points={polyline(points)} />
      </svg>
    </div>
  );
}

/* ---------- живой отчёт metrics-report (k5213) ---------- */

/* новые элементы этого среза: у макета владельца их ещё нет */
const LIVE_METRICS_CSS = `
.live-metrics { display: flex; flex-direction: column; gap: 10px; }
.live-kpi { grid-template-columns: repeat(4, minmax(0, 1fr)); }
@media (max-width: 900px) { .live-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.live-metrics .metric-head { flex-wrap: wrap; }
.live-metrics .metric-head .btn { margin-left: auto; }
.live-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.live-filter { display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
.live-filter select { min-height: 26px; padding: 2px 6px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
.live-filter select:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.live-spark-row { display: flex; align-items: center; gap: 10px; }
.live-spark { flex: 1; max-width: 460px; height: 30px; }
.live-spark-max { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
.live-sort { display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.live-sort:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
.live-sort .is-sorted { color: var(--accent-ink); }
.live-table-scroll { max-height: 320px; }
.live-table tr.is-empty td { color: var(--text-muted); }
.live-chip-empty { display: inline-flex; align-items: center; height: 18px; margin-left: 6px; padding: 0 5px; border-radius: var(--r-chip); background: var(--warning-soft); color: var(--warning-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
.live-note { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
`;

/** Точки sparkline: значения по порядку, шкала от нуля, поля 2px сверху и снизу. */
export function sparklinePoints(values: readonly number[], width = 100, height = 28): string {
  if (!values.length) return '';
  const max = Math.max(...values, 1);
  const y = (value: number): number => height - 2 - (value / max) * (height - 4);
  if (values.length === 1) return '0,' + y(values[0]).toFixed(2) + ' ' + width + ',' + y(values[0]).toFixed(2);
  const step = width / (values.length - 1);
  return values.map((value, index) => (index * step).toFixed(2) + ',' + y(value).toFixed(2)).join(' ');
}

function DurationSparkline({ rows }: { rows: readonly LiveIterationRow[] }) {
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.cardId.localeCompare(b.cardId));
  const values = ordered.map((row) => row.durationMin).filter((value): value is number => value !== null);
  if (!values.length) return <p className="feed-hint" role="status">нет замеров длительности для графика</p>;
  return (
    <div className="live-spark-row">
      <svg
        className="spark live-spark"
        viewBox="0 0 100 28"
        preserveAspectRatio="none"
        role="img"
        aria-label={'Длительность итераций: ' + values.join(', ') + ' мин'}
      >
        <polyline className="spark-line is-work" points={sparklinePoints(values)} />
      </svg>
      <span className="live-spark-max">макс {Math.max(...values)} мин</span>
    </div>
  );
}

const LIVE_COLUMNS: { key: IterationSortKey; label: string; numeric?: boolean }[] = [
  { key: 'cardId', label: 'карточка' },
  { key: 'date', label: 'дата' },
  { key: 'durationMin', label: 'мин', numeric: true },
  { key: 'files', label: 'файлов', numeric: true },
  { key: 'lines', label: 'строк', numeric: true },
  { key: 'gates', label: 'гейтов', numeric: true },
  { key: 'model', label: 'модель' },
  { key: 'kind', label: 'тип' },
];

function formatLiveValue(value: string | number | null): string {
  if (value === null) return '—';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(1);
  return value;
}

interface LiveSort {
  key: IterationSortKey;
  dir: SortDirection;
}

function LiveIterationsTable({ rows, sort, onSort }: { rows: readonly LiveIterationRow[]; sort: LiveSort; onSort: (key: IterationSortKey) => void }) {
  return (
    <div className="table-scroll live-table-scroll">
      <table className="iter-table live-table" aria-label="Итерации metrics-report">
        <thead>
          <tr>
            {LIVE_COLUMNS.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={column.numeric ? 'ta-r' : undefined}
                aria-sort={sort.key === column.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              >
                <button type="button" className="live-sort" onClick={() => onSort(column.key)}>
                  {column.label}
                  <span className={sort.key === column.key ? 'is-sorted' : undefined} aria-hidden="true">
                    {sort.key === column.key ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.cardId} className={row.empty ? 'is-empty' : undefined}>
              <td className="mono">
                {row.cardId}
                {row.empty ? <span className="live-chip-empty" title="нулевой объём: в средние не идёт">пусто</span> : null}
              </td>
              <td>{row.date}</td>
              <td className="ta-r">{formatLiveValue(row.durationMin)}</td>
              <td className="ta-r">{formatLiveValue(row.files)}</td>
              <td className="ta-r">{formatLiveValue(row.lines)}</td>
              <td className="ta-r">{formatLiveValue(row.gates)}</td>
              <td className="model">{formatLiveValue(row.model)}</td>
              <td>{formatLiveValue(row.kind)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LiveFilters({ report, filters, onChange }: { report: MetricsReport; filters: IterationFilters; onChange: (next: IterationFilters) => void }) {
  const kinds = facetValues(report.rows, 'kind');
  const models = facetValues(report.rows, 'model');
  const active = filters.kind !== METRICS_FILTER_ALL || filters.model !== METRICS_FILTER_ALL;
  return (
    <div className="live-filters" role="group" aria-label="Фильтры отчёта">
      <label className="live-filter">
        тип
        <select aria-label="Фильтр по типу" value={filters.kind} onChange={(event) => onChange({ ...filters, kind: event.target.value })}>
          <option value={METRICS_FILTER_ALL}>все · {report.rows.length}</option>
          {kinds.map((facet) => <option key={facet.value} value={facet.value}>{facet.value} · {facet.count}</option>)}
        </select>
      </label>
      <label className="live-filter">
        модель
        <select aria-label="Фильтр по модели" value={filters.model} onChange={(event) => onChange({ ...filters, model: event.target.value })}>
          <option value={METRICS_FILTER_ALL}>все · {report.rows.length}</option>
          {models.map((facet) => <option key={facet.value} value={facet.value}>{facet.value} · {facet.count}</option>)}
        </select>
      </label>
      {active ? <button className="btn btn-secondary btn-sm" type="button" onClick={() => onChange(EMPTY_FILTERS)}>Сбросить</button> : null}
    </div>
  );
}

function MetricsReportBody({ report, filters, onFilters, sort, onSort }: {
  report: MetricsReport;
  filters: IterationFilters;
  onFilters: (next: IterationFilters) => void;
  sort: LiveSort;
  onSort: (key: IterationSortKey) => void;
}) {
  const visible = useMemo(
    () => sortIterationRows(filterIterationRows(report.rows, filters), sort.key, sort.dir),
    [report.rows, filters, sort],
  );
  const { summary } = report;
  const medianText = summary.medianMin === null ? '—' : formatLiveValue(summary.medianMin);
  const kText = summary.k === null ? '—' : summary.k.toFixed(1);
  return (
    <>
      <div className="kpi-grid live-kpi" role="group" aria-label="Сводка живого отчёта">
        <article className="kpi">
          <span className="kpi-label">итераций</span>
          <span className="kpi-value">{summary.iterations}</span>
          <span className="kpi-foot">в снимке отчёта</span>
        </article>
        <article className="kpi">
          <span className="kpi-label">медиана</span>
          <span className="kpi-value">{medianText} <span className="unit">мин</span></span>
          <span className="kpi-foot">на итерацию</span>
        </article>
        <article className="kpi">
          <span className="kpi-label">k</span>
          <span className="kpi-value">{kText}</span>
          <span className="kpi-foot">мин на C · калибровка</span>
        </article>
        <article className="kpi">
          <span className="kpi-label">пустых</span>
          <span className="kpi-value">{summary.emptyCount}</span>
          <span className="kpi-foot">нулевой объём</span>
        </article>
      </div>
      <LiveFilters report={report} filters={filters} onChange={onFilters} />
      <DurationSparkline rows={visible} />
      <p className="live-note">Показано {visible.length} из {report.rows.length} итераций · пустые помечены и в медиану не идут</p>
      {visible.length ? <LiveIterationsTable rows={visible} sort={sort} onSort={onSort} /> : <p className="feed-hint" role="status">под фильтр ничего не попало</p>}
    </>
  );
}

export interface MetricsLiveProps {
  api?: MetricsApi;
}

export function MetricsLive({ api }: MetricsLiveProps = {}) {
  const client = useMemo<MetricsApi>(() => api ?? createMetricsApi(), [api]);
  const { state, reload } = useAsyncQuery<MetricsReport>(
    () => client.report(),
    [client],
    { emptyWhen: (report) => report.rows.length === 0 },
  );
  const [filters, setFilters] = useState<IterationFilters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<LiveSort>({ key: 'date', dir: 'desc' });
  const onSort = (key: IterationSortKey) => setSort((prev) => (
    prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }
  ));
  return (
    <section className="metric-card live-metrics" aria-label="Живой отчёт metrics-report">
      <style>{LIVE_METRICS_CSS}</style>
      <div className="metric-head">
        <h3>Живой отчёт metrics-report</h3>
        <span className="metric-sub">tasks/metrics-log.md · мок-транспорт</span>
        <button className="btn btn-secondary btn-sm" type="button" onClick={reload} disabled={state.status === 'loading'}>
          <i className="i i-refresh" aria-hidden="true" />Обновить
        </button>
      </div>
      <StateView
        state={state}
        onRetry={reload}
        skeleton="table"
        empty={{ title: 'Итераций нет', text: 'metrics-report не нашёл ни одной строки в tasks/metrics-log.md.' }}
      >
        {(report) => <MetricsReportBody report={report} filters={filters} onFilters={setFilters} sort={sort} onSort={onSort} />}
      </StateView>
    </section>
  );
}

export function Metrics({ data = DEFAULT_METRICS, today = METRICS_TODAY, calibrationError = false }: MetricsProps) {
  const { openCard } = usePanel();
  const [period, setPeriod] = useState<PeriodDays>(7);
  const [calibFailed, setCalibFailed] = useState(calibrationError);

  const rows = useMemo(() => filterByPeriod(data.iterations, period, today), [data.iterations, period, today]);
  const byDateAsc = useMemo(() => [...rows].sort((a, b) => a.date.localeCompare(b.date)), [rows]);
  const recent = useMemo(() => [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20), [rows]);

  const tCode = median(rows.map((row) => row.codeMin));
  const tReview = median(rows.map((row) => row.reviewMin));
  const errorPct = forecastErrorPct(rows);
  const k = calibrationK(rows);
  const efficiency = flowEfficiency(rows);
  const throughput = throughputPerDay(rows, period);

  const cyclePoints = seriesPoints(byDateAsc.map((row) => row.factMin), byDateAsc.map((row) => row.date.slice(5)));
  const lagPoints = seriesPoints(byDateAsc.map((row) => row.startLagMin), byDateAsc.map((row) => row.date.slice(5)));
  const workPoints = seriesPoints(byDateAsc.map((row) => row.codeMin + row.reviewMin), byDateAsc.map((row) => row.date.slice(5)));
  const errorByC = [1, 2, 3, 4, 5].map((c) => {
    const list = rows.filter((row) => row.c === c);
    return { c, errorPct: list.length ? Math.round(list.reduce((acc, row) => acc + Math.abs(row.factMin - row.estimateMin) / row.estimateMin * 100, 0) / list.length) : 0 };
  }).filter((row) => row.errorPct > 0);

  const running = data.experiments.filter((exp) => exp.status === 'running');
  const decisions = data.experiments.filter((exp) => exp.status !== 'running');
  const budgetExp = running.find((exp) => exp.budget);
  const calibrationTrust = data.calibration.length
    ? Math.round(data.calibration.reduce((acc, row) => acc + row.trust, 0) / data.calibration.length)
    : null;

  return (
    <>
      <RawStyle screenKey="04-metrics" />
      <section className="surface-panel" aria-label="Метрики проекта">
        <div className="dash">
          <div className="dash-head">
            <div>
              <h1>Метрики</h1>
              <p className="dash-sub">meal-provisioning · последние 20 итераций · мок-данные панели</p>
            </div>
            <div className="seg" role="group" aria-label="Период метрик">
              {([7, 30, 90] as PeriodDays[]).map((days) => (
                <button
                  key={days}
                  type="button"
                  className={period === days ? 'is-active' : undefined}
                  aria-pressed={period === days}
                  onClick={() => setPeriod(days)}
                >
                  {days} дней
                </button>
              ))}
            </div>
          </div>

          <div className="kpi-grid" aria-label="Ключевые метрики">
            <article className="kpi">
              <span className="kpi-label">t_code, медиана</span>
              <span className="kpi-value">{num(tCode)} <span className="unit">мин</span></span>
              <span className="kpi-foot">по {rows.length} итерациям</span>
            </article>
            <article className="kpi">
              <span className="kpi-label">t_review, медиана</span>
              <span className="kpi-value">{num(tReview)} <span className="unit">мин</span></span>
              <span className="kpi-foot">по {rows.length} итерациям</span>
            </article>
            <article className="kpi">
              <span className="kpi-label">Ошибка прогноза</span>
              <span className="kpi-value">{pct(errorPct)}</span>
              <span className="kpi-foot">MAPE по {rows.length} итерациям</span>
            </article>
            <article className="kpi">
              <span className="kpi-label">k, калибровка</span>
              <span className="kpi-value">{k === null ? '—' : k.toFixed(1)}</span>
              <span className="kpi-foot">глобальный · мин на C</span>
            </article>
            <article className="kpi">
              <span className="kpi-label">Flow efficiency</span>
              <span className="kpi-value">{pct(efficiency)}</span>
              <span className="kpi-foot">работа / цикл-тайм</span>
            </article>
            <article className="kpi">
              <span className="kpi-label">Throughput</span>
              <span className="kpi-value">{throughput === null ? '—' : throughput}<span className="unit">/день</span></span>
              <span className="kpi-foot">за {period} дней</span>
            </article>
          </div>

          <MetricsLive />

          <div className="charts-row">
            <article className="metric-card">
              <MetricHead title="Цикл-тайм по итерациям" sub="мин · цель 30" />
              {rows.length ? (
                <>
                  <LineChart points={cyclePoints} ariaLabel={'Цикл-тайм по итерациям: ' + cyclePoints.map((point) => point.value).join(', ') + ' минут'} />
                  <div className="x-labels" aria-hidden="true">
                    {cyclePoints.map((point) => <span key={point.label + point.x}>{point.label}</span>)}
                  </div>
                </>
              ) : (
                <EmptyBlock />
              )}
            </article>

            <article className="metric-card">
              <MetricHead title="Ошибка по C" sub="ошибка, %" />
              {errorByC.length ? <BarChart rows={errorByC} /> : <EmptyBlock />}
            </article>
          </div>

          <div className="bottom-row">
            <article className="metric-card table-card">
              <MetricHead title="Последние 20 итераций" sub={recent.length + ' из 20 · ' + new Set(recent.map((row) => row.model)).size + ' модели'} />
              {recent.length ? (
                <div className="table-scroll">
                  <table className="iter-table">
                    <thead>
                      <tr>
                        <th scope="col">id</th>
                        <th scope="col">C</th>
                        <th scope="col" className="ta-r">оценка</th>
                        <th scope="col" className="ta-r">факт</th>
                        <th scope="col" className="ta-r">Δ%</th>
                        <th scope="col">модель</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((row) => {
                        const delta = Math.round(((row.factMin - row.estimateMin) / row.estimateMin) * 100);
                        return (
                          <tr key={row.id}>
                            <td className="mono">
                              <a
                                className="iter-id"
                                href="/board"
                                onClick={(event) => { event.preventDefault(); openCard(row.id); }}
                              >
                                {row.id}
                              </a>
                            </td>
                            <td>C{row.c}</td>
                            <td className="ta-r">{row.estimateMin}</td>
                            <td className="ta-r">{row.factMin}</td>
                            <td className={'ta-r ' + (delta > 0 ? 'delta-bad' : delta < 0 ? 'delta-good' : 'delta-flat')}>{signed(delta)}</td>
                            <td className="model">{row.model}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyBlock text="нет итераций за период" />
              )}
            </article>

            <div className="bottom-side">
              <article className="metric-card">
                <MetricHead title="start_lag vs работа" sub="медиана, мин" />
                {rows.length ? (
                  <>
                    <SparkRow label="start_lag" value={Math.round(median(rows.map((row) => row.startLagMin)) ?? 0)} points={lagPoints} tone="lag" />
                    <SparkRow label="работа" value={Math.round(median(rows.map((row) => row.codeMin + row.reviewMin)) ?? 0)} points={workPoints} />
                  </>
                ) : (
                  <EmptyBlock />
                )}
              </article>

              <article className="metric-card">
                <MetricHead title="Калибровка" sub="k по модели × C" />
                {calibFailed ? (
                  <div className="calib-error" role="alert" style={{ display: 'flex' }}>
                    <i className="i i-alert" aria-hidden="true" />
                    <div className="calib-error-copy">
                      <strong>Калибровка недоступна</strong>
                      <p>Сервис метрик не ответил. Остальные блоки продолжают работать.</p>
                    </div>
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => setCalibFailed(false)}>
                      <i className="i i-refresh" aria-hidden="true" />Повторить
                    </button>
                  </div>
                ) : data.calibration.length ? (
                  <>
                    <table className="calib-table">
                      <thead>
                        <tr>
                          <th scope="col">модель</th>
                          {[1, 2, 3, 4, 5].map((c) => <th key={c} scope="col">C{c}</th>)}
                          <th scope="col">доверие</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.calibration.map((row) => (
                          <tr key={row.model}>
                            <td className="model">{row.model}</td>
                            {row.ks.map((value, index) => <td key={index}>{value.toFixed(1)}</td>)}
                            <td>
                              <span className="trust">
                                <span className="trust-bar"><i style={{ width: row.trust + '%' }} /></span>
                                {row.trust}%
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="calib-foot">глобальный k — {k === null ? '—' : k.toFixed(1)} · доверие {calibrationTrust}%</div>
                  </>
                ) : (
                  <EmptyBlock />
                )}
              </article>
            </div>
          </div>

          <section className="exp-section" aria-label="Эксперименты">
            <div className="exp-head">
              <div>
                <h2>Эксперименты</h2>
                <p className="exp-sub">Идущие, последние решения и бюджет ошибок</p>
              </div>
              <span className="exp-count">{running.length} идут</span>
            </div>

            {running.length ? (
              <div className="exp-grid">
                {running.map((exp) => (
                  <article className="metric-card exp-card" key={exp.id}>
                    <div className="metric-head">
                      <h3>{exp.lever}</h3>
                      <span className="exp-status is-running">идёт</span>
                    </div>
                    <div className="exp-arms">
                      <span className="exp-arm">A <strong>{exp.armA}</strong></span>
                      <span className="exp-arm">B <strong>{exp.armB}</strong></span>
                    </div>
                    <div className="exp-effect">
                      <span className="exp-effect-value">{signed(exp.effectPct)}</span>
                      <span className="exp-ci">CI [{signed(exp.ciLow)}, {signed(exp.ciHigh)}]</span>
                    </div>
                    <p className="exp-meta">{exp.meta}</p>
                  </article>
                ))}
                {budgetExp?.budget ? (
                  <article className="metric-card exp-card">
                    <div className="metric-head">
                      <h3>Бюджет ошибок</h3>
                      <span className="metric-sub">красные / окно</span>
                    </div>
                    <div className="exp-budget">
                      <strong>{budgetExp.budget.red}</strong>
                      <span>/ {budgetExp.budget.threshold} · за {budgetExp.budget.windowCards} карточек</span>
                    </div>
                    <div
                      className="exp-bar"
                      role="img"
                      aria-label={'Бюджет ошибок превышен: ' + budgetExp.budget.red + ' красных событий при пороге ' + budgetExp.budget.threshold}
                    >
                      <i style={{ width: Math.min(100, (budgetExp.budget.red / budgetExp.budget.threshold) * 100) + '%' }} />
                    </div>
                    <p className="exp-meta">порог {budgetExp.budget.threshold} · {budgetExp.budget.red} красных события</p>
                  </article>
                ) : null}
              </div>
            ) : (
              <EmptyBlock text="Экспериментов нет - запустится по боли из журнала" />
            )}

            {decisions.length ? (
              <div className="exp-decisions" aria-label="Последние решения по экспериментам">
                {decisions.map((exp) => (
                  <span className={'exp-decision' + (exp.status === 'reverted' ? ' is-reverted' : '')} key={exp.id}>
                    <i className={'i ' + (exp.status === 'accepted' ? 'i-check' : 'i-x')} aria-hidden="true" />
                    {exp.lever} — {exp.status === 'accepted' ? 'принят' : 'откачен'} {exp.since}
                  </span>
                ))}
              </div>
            ) : null}
          </section>
        </div>
      </section>
    </>
  );
}
