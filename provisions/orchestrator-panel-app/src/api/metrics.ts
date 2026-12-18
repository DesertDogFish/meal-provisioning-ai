/* k5213: живой отчёт metrics-report в панели - итерации из tasks/metrics-log.md.
   Инструмент metrics_report пока не объявлен в toolContract панели, поэтому по умолчанию
   работает мок-транспорт в памяти: экран не выдумывает данные сам, а ходит через тот же
   конверт {ok,...}, что и к серверу. Снимок ниже снят с реальных строк журнала
   (последние 20 итераций на 18.12.2026), k - глобальная калибровка metrics-report. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- домен: строка итерации и сводка ---------- */

export interface IterationRow {
  cardId: string;
  /** yyyy-mm-dd */
  date: string;
  /** минуты итерации (t_code + t_review); null - не замерено, а не ноль */
  durationMin: number | null;
  /** файлов в срезе; null - не записано */
  files: number | null;
  /** строк дерева; null - не записано */
  lines: number | null;
  /** прогонов гейтов */
  gates: number | null;
  /** модель итерации из заметки [модель: …] */
  model: string | null;
  /** тип карточки из заметки [тип: …] */
  kind: string | null;
  /** нулевой объём (файлов 0, строк 0 или не записано): в средние такой замер не идёт */
  empty: boolean;
}

export interface MetricsSummary {
  /** сколько строк в снимке отчёта */
  iterations: number;
  /** медиана durationMin; null - нечего медианить */
  medianMin: number | null;
  /** k калибровки: минут на единицу сложности; null - не замерено */
  k: number | null;
  /** строк с нулевым объёмом */
  emptyCount: number;
  /** распределение по типу карточки; карточки без типа - «без типа» */
  byKind: Record<string, number>;
}

export const NO_KIND = 'без типа';
export const NO_MODEL = 'без модели';

export function kindOf(row: IterationRow): string {
  return row.kind ?? NO_KIND;
}

export function modelOf(row: IterationRow): string {
  return row.model ?? NO_MODEL;
}

function medianOf(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Сводка отчёта: KPI экрана считаются из строк, а k приходит из калибровки самого
 * отчёта (метрика k - минуты на единицу сложности, считается по сырому журналу).
 */
export function summarizeMetrics(rows: readonly IterationRow[], k: number | null = null): MetricsSummary {
  const durations = rows.map((row) => row.durationMin).filter((value): value is number => value !== null);
  const byKind: Record<string, number> = {};
  for (const row of rows) byKind[kindOf(row)] = (byKind[kindOf(row)] ?? 0) + 1;
  return {
    iterations: rows.length,
    medianMin: medianOf(durations),
    k,
    emptyCount: rows.filter((row) => row.empty).length,
    byKind,
  };
}

/* ---------- правила экрана: фильтр и сортировка ---------- */

export const METRICS_FILTER_ALL = 'all';

export interface IterationFilters {
  /** тип карточки или METRICS_FILTER_ALL */
  kind: string;
  /** модель или METRICS_FILTER_ALL */
  model: string;
}

export const EMPTY_FILTERS: IterationFilters = { kind: METRICS_FILTER_ALL, model: METRICS_FILTER_ALL };

export function filterIterationRows(rows: readonly IterationRow[], filters: IterationFilters): IterationRow[] {
  return rows.filter(
    (row) =>
      (filters.kind === METRICS_FILTER_ALL || kindOf(row) === filters.kind) &&
      (filters.model === METRICS_FILTER_ALL || modelOf(row) === filters.model),
  );
}

export type IterationSortKey = 'cardId' | 'date' | 'durationMin' | 'files' | 'lines' | 'gates' | 'model' | 'kind';
export type SortDirection = 'asc' | 'desc';

/** Сортировка строк: null всегда в конце (в обе стороны), равные значения - по id карточки. */
export function sortIterationRows(
  rows: readonly IterationRow[],
  key: IterationSortKey,
  direction: SortDirection,
): IterationRow[] {
  const factor = direction === 'asc' ? 1 : -1;
  const value = (row: IterationRow): string | number | null => {
    switch (key) {
      case 'model':
        return row.model;
      case 'kind':
        return row.kind;
      default:
        return row[key];
    }
  };
  return [...rows].sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    if (av === null && bv === null) return a.cardId.localeCompare(b.cardId);
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), 'ru');
    return cmp === 0 ? a.cardId.localeCompare(b.cardId) : cmp * factor;
  });
}

/** Значения фасета с числом строк: для селектов фильтра, самые частые сверху. */
export function facetValues(rows: readonly IterationRow[], field: 'kind' | 'model'): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = field === 'kind' ? kindOf(row) : modelOf(row);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'ru'));
}

/* ---------- контракт инструмента metrics_report ---------- */

export interface MetricsReportArgs {
  /** сколько последних итераций брать; не задано - все строки журнала */
  last?: number;
}

export type MetricsToolName = 'metrics_report';

/** Транспорт metrics_report: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface MetricsToolTransport {
  call(name: MetricsToolName, args: MetricsReportArgs): Promise<ToolEnvelope>;
}

export interface MetricsReport {
  rows: IterationRow[];
  summary: MetricsSummary;
}

export interface MetricsApi {
  report(args?: MetricsReportArgs): Promise<MetricsReport>;
}

/* ---------- разбор конверта ---------- */

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberOrNull(value: JsonValue | undefined, what: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw malformedError(what + ' - не неотрицательное число');
  }
  return value;
}

function textOrNull(value: JsonValue | undefined, what: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !value) throw malformedError(what + ' - не непустая строка');
  return value;
}

export function parseIterationRow(value: unknown): IterationRow {
  if (!isObject(value)) throw malformedError('Строка итерации - не объект');
  const cardId = value.cardId;
  if (typeof cardId !== 'string' || !cardId) throw malformedError('У строки итерации нет cardId');
  const what = 'У итерации ' + cardId;
  const date = value.date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw malformedError(what + ': date - не yyyy-mm-dd');
  }
  const empty = value.empty;
  if (typeof empty !== 'boolean') throw malformedError(what + ': empty - не boolean');
  return {
    cardId,
    date,
    durationMin: numberOrNull(value.durationMin, what + ': durationMin'),
    files: numberOrNull(value.files, what + ': files'),
    lines: numberOrNull(value.lines, what + ': lines'),
    gates: numberOrNull(value.gates, what + ': gates'),
    model: textOrNull(value.model, what + ': model'),
    kind: textOrNull(value.kind, what + ': kind'),
    empty,
  };
}

export function createMetricsApi(transport: MetricsToolTransport = createMockMetricsTransport()): MetricsApi {
  return {
    async report(args = {}) {
      const envelope = await transport.call('metrics_report', args);
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      if (!Array.isArray(envelope.rows)) throw malformedError('Ответ metrics_report без списка rows');
      const rows = envelope.rows.map(parseIterationRow);
      const k = numberOrNull(envelope.k, 'k калибровки');
      return { rows, summary: summarizeMetrics(rows, k) };
    },
  };
}

/* ---------- мок-бэкенд: снимок настоящего журнала ---------- */

/** Последние 20 итераций tasks/metrics-log.md на 18.12.2026 - числа как в журнале. */
export const SEED_ITERATIONS: IterationRow[] = [
  { cardId: 'k5096', date: '2026-12-18', durationMin: 28, files: 4, lines: null, gates: 2, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5113', date: '2026-12-18', durationMin: 17, files: 2, lines: null, gates: 2, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5118', date: '2026-12-18', durationMin: 23, files: 0, lines: null, gates: 2, model: 'sub/subq-savant-1.4', kind: 'process', empty: true },
  { cardId: 'k5121', date: '2026-12-18', durationMin: 24, files: 3, lines: null, gates: 4, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5125', date: '2026-12-18', durationMin: 19, files: 2, lines: null, gates: 1, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5143', date: '2026-12-18', durationMin: 14, files: 5, lines: null, gates: 3, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5130', date: '2026-12-18', durationMin: 16, files: 3, lines: null, gates: 2, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5140', date: '2026-12-18', durationMin: 21, files: 5, lines: null, gates: 5, model: 'sub/subq-savant-1.4', kind: 'feat', empty: false },
  { cardId: 'k5151', date: '2026-12-18', durationMin: 8, files: 1, lines: null, gates: 1, model: 'opencode-go/deepseek-v4.1-flash', kind: 'docs', empty: false },
  { cardId: 'k5155', date: '2026-12-18', durationMin: 7, files: 1, lines: null, gates: 2, model: 'sub/subq-savant-1.4', kind: 'docs', empty: false },
  { cardId: 'k5148', date: '2026-12-18', durationMin: 22, files: 5, lines: null, gates: 8, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5159', date: '2026-12-18', durationMin: 19, files: 9, lines: null, gates: 3, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5163', date: '2026-12-18', durationMin: 17, files: 3, lines: null, gates: 3, model: 'sub/subq-savant-1.4', kind: 'feat', empty: false },
  { cardId: 'k5167', date: '2026-12-18', durationMin: 12, files: 3, lines: null, gates: 1, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5175', date: '2026-12-18', durationMin: 12, files: 3, lines: null, gates: 2, model: 'sub/subq-savant-1.4', kind: 'feat', empty: false },
  { cardId: 'k5179', date: '2026-12-18', durationMin: 13, files: 2, lines: null, gates: 2, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
  { cardId: 'k5172', date: '2026-12-18', durationMin: 24, files: 4, lines: null, gates: 2, model: 'opencode-go/deepseek-v4.1-flash', kind: 'refactor', empty: false },
  { cardId: 'k5187', date: '2026-12-18', durationMin: 10, files: 1, lines: null, gates: 2, model: 'opencode-go/deepseek-v4.1-flash', kind: 'test', empty: false },
  { cardId: 'k5184', date: '2026-12-18', durationMin: 17, files: 3, lines: null, gates: 2, model: 'sub/subq-savant-1.4', kind: 'feat', empty: false },
  { cardId: 'k5191', date: '2026-12-18', durationMin: 16, files: 3, lines: null, gates: 1, model: 'opencode-go/deepseek-v4.1-flash', kind: 'feat', empty: false },
];

/** Глобальный k калибровки из metrics-report --json (n=40 пар, 18.12.2026). */
export const SEED_CALIBRATION_K = 13.4;

export interface MockMetricsSeed {
  rows?: IterationRow[];
  k?: number | null;
}

export interface MockMetricsState {
  rows: IterationRow[];
  k: number | null;
}

export interface MockMetricsCall {
  name: MetricsToolName;
  args: MetricsReportArgs;
}

export interface MockMetricsTransport extends MetricsToolTransport {
  calls(): readonly MockMetricsCall[];
  failNext(name: MetricsToolName, error: ToolError): void;
  snapshot(): MockMetricsState;
}

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): SuccessEnvelope {
  return { ok: true, ...fields };
}

/**
 * Мок-бэкенд metrics_report: снимок журнала в памяти, ответы в том же конверте, что у
 * сервера. Замена на настоящий транспорт не меняет экран.
 */
export function createMockMetricsTransport(options: { seed?: MockMetricsSeed } = {}): MockMetricsTransport {
  const state: MockMetricsState = {
    rows: JSON.parse(JSON.stringify(options.seed?.rows ?? SEED_ITERATIONS)) as IterationRow[],
    k: options.seed?.k === undefined ? SEED_CALIBRATION_K : options.seed.k,
  };
  const failures = new Map<MetricsToolName, ToolError[]>();
  const log: MockMetricsCall[] = [];

  const call = async (name: MetricsToolName, args: MetricsReportArgs): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const injected = failures.get(name)?.shift();
    if (injected) throw injected;
    const rows = args.last ? state.rows.slice(-Math.max(1, Math.floor(args.last))) : state.rows;
    return ok({ rows: wire(rows), k: state.k });
  };

  return {
    call,
    calls() {
      return log;
    },
    failNext(name, error) {
      const queue = failures.get(name) ?? [];
      queue.push(error);
      failures.set(name, queue);
    },
    snapshot() {
      return JSON.parse(JSON.stringify(state)) as MockMetricsState;
    },
  };
}
