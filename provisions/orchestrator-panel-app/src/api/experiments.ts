/* Эксперименты панели (UI-SPEC S4/S6, epic §15): домен A/B-петли, настройки петли
   и клиент experiment_* поверх того же конверта инструментов, что card_* / setting_*
   (Приложение F). Инструменты experiment_* ещё не объявлены в toolContract панели,
   поэтому по умолчанию работает мок-бэкенд в памяти: экран не выдумывает данные сам,
   а ходит через тот же протокол вызовов, что и к настоящему серверу. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { ErrorEnvelope, SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- рычаги (§15.3) ---------- */

export interface ExperimentLever {
  /** номер строки таблицы §15.3 */
  no: number;
  /** ключ настройки: он же ruleId эксперимента */
  key: string;
  /** варианты руки A / руки B */
  variants: string;
  /** метрика, по которой сравниваются руки */
  metric: string;
  /** решающее правило §15.3 */
  rule: string;
  /** направление пользы для пре-регистрации: up - больше лучше, down - меньше лучше */
  direction: 'up' | 'down';
}

export const EXPERIMENT_LEVERS: readonly ExperimentLever[] = [
  { no: 1, key: 'stages.required', variants: 'обязательно / нет', metric: 'доля итераций с первого раза', rule: '≥10 п.п.', direction: 'up' },
  { no: 2, key: 'agents.maxSessionMinutes', variants: '60 / 45', metric: 'total_min, падения', rule: 'медиана −10% при 95% CI', direction: 'down' },
  { no: 3, key: 'review.wipLimit', variants: '3 / 1', metric: 'queue Review, MTTR', rule: '−20% queue', direction: 'down' },
  { no: 4, key: 'slice.maxFiles', variants: '5 / 3', metric: 'implement_min, rounds', rule: 'меньше rounds', direction: 'down' },
  { no: 5, key: 'retry.backoff', variants: '10/30/60 / 30/60/120', metric: 'восстановление провайдера', rule: 'меньше провалов', direction: 'down' },
  { no: 6, key: 'brief.injectLimit', variants: 'номера H / с текстом', metric: 'повторные нарушения', rule: '−50% повторов', direction: 'down' },
  { no: 7, key: 'integrate.preCheck', variants: 'авто-список файлов / ручной', metric: 'integrate_refusal', rule: '0 отказов по файлам', direction: 'down' },
  { no: 8, key: 'worktree.syncBeforeCommit', variants: 'да / нет', metric: 'ложные красные guard', rule: '−80%', direction: 'down' },
  { no: 9, key: 'release.pushBy', variants: 'owner / auto', metric: 'готовность→пуш', rule: '−50% времени', direction: 'down' },
  { no: 10, key: 'pool.maxWorkers', variants: '1 / 3 на модель', metric: 'throughput, токены/карточка', rule: 'больше без роста токенов', direction: 'up' },
  { no: 11, key: 'agent.reuse', variants: 'переиспользовать / новый', metric: 'total_min, качество', rule: 'дешевле без падения', direction: 'down' },
  { no: 12, key: 'done.limit', variants: '15 / 10', metric: 'откаты, потери', rule: '0 откатов', direction: 'down' },
];

export function leverOf(key: string): ExperimentLever | undefined {
  return EXPERIMENT_LEVERS.find((lever) => lever.key === key);
}

/** Значения рук из строки вариантов рычага: «60 / 45» -> A 60, B 45. */
export function armValuesOf(lever: ExperimentLever): ArmValues {
  const [a, b] = lever.variants.split(' / ');
  return { A: a ?? 'текущее', B: b ?? 'вариант' };
}

/* ---------- эксперимент ---------- */

export const EXPERIMENT_STATUSES = ['running', 'adopted', 'reverted', 'extended', 'set_aside'] as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number];

export const EXPERIMENT_DECISIONS = ['adopt', 'revert', 'extend', 'set_aside'] as const;
export type ExperimentDecision = (typeof EXPERIMENT_DECISIONS)[number];

export const STATUS_LABELS: Record<ExperimentStatus, string> = {
  running: 'идёт',
  adopted: 'принят',
  reverted: 'откачен',
  extended: 'продолжаем',
  set_aside: 'отложен',
};

export const DECISION_LABELS: Record<ExperimentDecision, string> = {
  adopt: 'adopt',
  revert: 'revert',
  extend: 'extend',
  set_aside: 'set-aside',
};

export function isExperimentStatus(value: unknown): value is ExperimentStatus {
  return typeof value === 'string' && (EXPERIMENT_STATUSES as readonly string[]).includes(value);
}

export function isExperimentDecision(value: unknown): value is ExperimentDecision {
  return typeof value === 'string' && (EXPERIMENT_DECISIONS as readonly string[]).includes(value);
}

export interface ArmValues {
  A: JsonValue;
  B: JsonValue;
}

/** Пре-регистрация §15.3: фиксируется до старта и не меняется по ходу эксперимента. */
export interface DecisionRule {
  metric: string;
  direction: 'up' | 'down';
  thresholdPct: number;
  nStopCards: number;
  nStopEvents: number;
  armValues: ArmValues;
  owner: string;
}

/** Срез замера на руку: то, что показывает карточка идущего эксперимента. */
export interface ExperimentEvaluation {
  /** относительный эффект руки B к A, %; отрицательный - B меньше */
  effectPct: number | null;
  /** 95% CI относительного эффекта, % */
  ciPct: [number | null, number | null];
  /** P(эффект > 0) - вход kill-критерия */
  pPositive: number | null;
  nA: number;
  nB: number;
  eventsA: number;
  eventsB: number;
}

export interface Experiment {
  id: string;
  /** рычаг: ключ настройки */
  ruleId: string;
  flagKey: string;
  status: ExperimentStatus;
  startedAt: string;
  endedAt: string | null;
  decisionRule: DecisionRule;
  evaluation: ExperimentEvaluation | null;
  decision: ExperimentDecision | null;
  decisionReason: string | null;
  stopReason: string | null;
}

export type ExperimentHistoryKind = 'start' | 'stop' | 'decision' | 'settings';

export interface ExperimentHistoryEntry {
  id: number;
  at: string;
  expId: string | null;
  kind: ExperimentHistoryKind;
  actor: 'user' | 'lead' | 'system';
  text: string;
}

export interface ErrorBudget {
  /** неблагоприятные (красные) исходы за окно */
  red: number;
  windowCards: number;
  /** порог бюджета, % красных за окно */
  thresholdPct: number;
}

export function errorBudgetShare(budget: ErrorBudget): number {
  return budget.windowCards > 0 ? (budget.red / budget.windowCards) * 100 : 0;
}

export function errorBudgetExceeded(budget: ErrorBudget): boolean {
  return errorBudgetShare(budget) > budget.thresholdPct;
}

export interface ExperimentsOverview {
  experiments: Experiment[];
  history: ExperimentHistoryEntry[];
  errorBudget: ErrorBudget;
}

export interface ExperimentProgress {
  /** карточек на руку: минимум из двух рук */
  cards: number;
  events: number;
  cardsPct: number;
  eventsPct: number;
  /** n_stop достигнут по любому счётчику (§15.3: 15 карточек ИЛИ 50 событий) */
  reached: boolean;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

export function experimentProgress(experiment: Experiment): ExperimentProgress {
  const { decisionRule: rule, evaluation } = experiment;
  const cards = Math.min(evaluation?.nA ?? 0, evaluation?.nB ?? 0);
  const events = Math.min(evaluation?.eventsA ?? 0, evaluation?.eventsB ?? 0);
  return {
    cards,
    events,
    cardsPct: rule.nStopCards > 0 ? clampPct((cards / rule.nStopCards) * 100) : 100,
    eventsPct: rule.nStopEvents > 0 ? clampPct((events / rule.nStopEvents) * 100) : 100,
    reached: (rule.nStopCards > 0 && cards >= rule.nStopCards) || (rule.nStopEvents > 0 && events >= rule.nStopEvents),
  };
}

/* ---------- формат для экрана ---------- */

const MINUS = '−';

export function formatPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  return (rounded < 0 ? MINUS : rounded > 0 ? '+' : '') + Math.abs(rounded) + '%';
}

export function formatCi(ci: readonly [number | null, number | null] | null | undefined): string {
  if (!ci) return 'CI [—, —]';
  return 'CI [' + formatPct(ci[0]) + ', ' + formatPct(ci[1]) + ']';
}

/** ISO-дата в короткий вид панели: 2026-12-12T... -> 12.12. */
export function formatDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? match[3] + '.' + match[2] : '—';
}

/* ---------- настройки петли (S6) ---------- */

export const PAIN_METRICS = ['t_code', 't_review', 'error', 'flow_efficiency'] as const;
export type PainMetric = (typeof PAIN_METRICS)[number];

export const PAIN_METRIC_LABELS: Record<PainMetric, string> = {
  t_code: 't_code',
  t_review: 't_review',
  error: 'ошибка',
  flow_efficiency: 'flow efficiency',
};

export type PainWeights = Record<PainMetric, number>;

/** §15.3: n_stop - не меньше 15 карточек ИЛИ 50 событий на руку. */
export const MIN_N_STOP_CARDS = 15;
export const MIN_N_STOP_EVENTS = 50;

export interface ExperimentsSettings {
  painWeights: PainWeights;
  maxConcurrent: number;
  nStopCards: number;
  nStopEvents: number;
  /** %: 0 - kill выключен, иначе стоп при P(эффект>0) ниже порога */
  killCriterionPct: number;
  calibrationWindowCards: number;
  /** порог бюджета ошибок: % красных исходов за окно карточек */
  errorBudgetThresholdPct: number;
}

export const DEFAULT_EXPERIMENTS_SETTINGS: ExperimentsSettings = {
  painWeights: { t_code: 1, t_review: 0.6, error: 0.8, flow_efficiency: 0.4 },
  maxConcurrent: 2,
  nStopCards: MIN_N_STOP_CARDS,
  nStopEvents: MIN_N_STOP_EVENTS,
  killCriterionPct: 40,
  calibrationWindowCards: 20,
  errorBudgetThresholdPct: 20,
};

export type ExperimentsSettingsField = keyof ExperimentsSettings | `painWeights.${PainMetric}`;
export type ExperimentsSettingsErrors = Partial<Record<ExperimentsSettingsField, string>>;

/** Валидация S6: невалидное поле блокирует Save (реестр §O.6, правила §15.3). */
export function validateExperimentsSettings(draft: ExperimentsSettings): ExperimentsSettingsErrors {
  const errors: ExperimentsSettingsErrors = {};
  let anyWeight = false;
  for (const metric of PAIN_METRICS) {
    const weight = draft.painWeights[metric];
    if (!Number.isFinite(weight) || weight < 0) errors[`painWeights.${metric}`] = 'Вес - число от 0';
    else if (weight > 0) anyWeight = true;
  }
  if (!anyWeight) errors['painWeights.t_code'] = 'Хотя бы один вес больше нуля';

  if (!Number.isInteger(draft.maxConcurrent) || draft.maxConcurrent < 1 || draft.maxConcurrent > 10) {
    errors.maxConcurrent = 'Целое от 1 до 10';
  }
  if (!Number.isInteger(draft.nStopCards) || draft.nStopCards < 1) {
    errors.nStopCards = 'Целое ≥ 1';
  } else if (draft.nStopCards < MIN_N_STOP_CARDS && (!Number.isInteger(draft.nStopEvents) || draft.nStopEvents < MIN_N_STOP_EVENTS)) {
    errors.nStopCards = `§15.3: не меньше ${MIN_N_STOP_CARDS} карточек или ${MIN_N_STOP_EVENTS} событий на руку`;
  }
  if (!Number.isInteger(draft.nStopEvents) || draft.nStopEvents < 1) errors.nStopEvents = 'Целое ≥ 1';
  if (!Number.isFinite(draft.killCriterionPct) || draft.killCriterionPct < 0 || draft.killCriterionPct > 100) {
    errors.killCriterionPct = 'Процент от 0 до 100';
  }
  if (!Number.isInteger(draft.calibrationWindowCards) || draft.calibrationWindowCards < 1) {
    errors.calibrationWindowCards = 'Целое ≥ 1';
  }
  if (!Number.isFinite(draft.errorBudgetThresholdPct) || draft.errorBudgetThresholdPct < 0 || draft.errorBudgetThresholdPct > 100) {
    errors.errorBudgetThresholdPct = 'Процент от 0 до 100';
  }
  return errors;
}

export function hasSettingsErrors(errors: ExperimentsSettingsErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** Равенство настроек по всем полям: от него зависит активность Save. */
export function settingsEqual(a: ExperimentsSettings, b: ExperimentsSettings): boolean {
  return (
    a.maxConcurrent === b.maxConcurrent &&
    a.nStopCards === b.nStopCards &&
    a.nStopEvents === b.nStopEvents &&
    a.killCriterionPct === b.killCriterionPct &&
    a.calibrationWindowCards === b.calibrationWindowCards &&
    a.errorBudgetThresholdPct === b.errorBudgetThresholdPct &&
    PAIN_METRICS.every((metric) => a.painWeights[metric] === b.painWeights[metric])
  );
}

/* ---------- контракт инструментов experiment_* ---------- */

export interface ExperimentToolArgs {
  experiment_list: Record<string, never>;
  experiment_start: { ruleId: string; note?: string };
  experiment_stop: { id: string; reason: string };
  experiment_history: { expId?: string };
  experiment_settings_show: Record<string, never>;
  experiment_settings_change: { settings: ExperimentsSettings };
}

export type ExperimentToolName = keyof ExperimentToolArgs;

/** Транспорт experiment_*: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface ExperimentToolTransport {
  call<K extends ExperimentToolName>(name: K, args: ExperimentToolArgs[K]): Promise<ToolEnvelope>;
}

export interface ExperimentsApi {
  overview(): Promise<ExperimentsOverview>;
  settings(): Promise<ExperimentsSettings>;
  start(input: { ruleId: string; note?: string }): Promise<Experiment>;
  stop(input: { id: string; reason: string }): Promise<Experiment>;
  history(expId?: string): Promise<ExperimentHistoryEntry[]>;
  saveSettings(next: ExperimentsSettings): Promise<ExperimentsSettings>;
}

/* ---------- разбор конвертов ---------- */

function okOrThrow(envelope: ToolEnvelope): SuccessEnvelope {
  if (envelope.ok) return envelope;
  throw errorFromEnvelope(envelope);
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function parseExperiment(value: unknown): Experiment {
  if (!isObject(value)) throw malformedError('Эксперимент - не объект');
  const { id, ruleId, status } = value;
  if (typeof id !== 'string' || !id) throw malformedError('У эксперимента нет id');
  if (typeof ruleId !== 'string' || !ruleId) throw malformedError('У эксперимента ' + id + ' нет ruleId');
  if (!isExperimentStatus(status)) throw malformedError('У эксперимента ' + id + ' неизвестный статус');

  const rule = isObject(value.decisionRule) ? value.decisionRule : {};
  const arms = isObject(rule.armValues) ? rule.armValues : {};
  const evaluation = isObject(value.evaluation) ? value.evaluation : null;
  const ci = evaluation && Array.isArray(evaluation.ciPct) ? evaluation.ciPct : [];

  return {
    id,
    ruleId,
    flagKey: typeof value.flagKey === 'string' ? value.flagKey : ruleId,
    status,
    startedAt: typeof value.startedAt === 'string' ? value.startedAt : '',
    endedAt: stringOrNull(value.endedAt),
    decisionRule: {
      metric: typeof rule.metric === 'string' ? rule.metric : ruleId,
      direction: rule.direction === 'down' ? 'down' : 'up',
      thresholdPct: numberOr(rule.thresholdPct, 0),
      nStopCards: numberOr(rule.nStopCards, MIN_N_STOP_CARDS),
      nStopEvents: numberOr(rule.nStopEvents, MIN_N_STOP_EVENTS),
      armValues: { A: arms.A ?? null, B: arms.B ?? null },
      owner: typeof rule.owner === 'string' ? rule.owner : 'lead',
    },
    evaluation: evaluation
      ? {
          effectPct: numberOrNull(evaluation.effectPct),
          ciPct: [numberOrNull(ci[0]), numberOrNull(ci[1])],
          pPositive: numberOrNull(evaluation.pPositive),
          nA: numberOr(evaluation.nA, 0),
          nB: numberOr(evaluation.nB, 0),
          eventsA: numberOr(evaluation.eventsA, 0),
          eventsB: numberOr(evaluation.eventsB, 0),
        }
      : null,
    decision: isExperimentDecision(value.decision) ? value.decision : null,
    decisionReason: stringOrNull(value.decisionReason),
    stopReason: stringOrNull(value.stopReason),
  };
}

function parseErrorBudget(value: unknown): ErrorBudget {
  const raw = isObject(value) ? value : {};
  return {
    red: numberOr(raw.red, 0),
    windowCards: numberOr(raw.windowCards, 0),
    thresholdPct: numberOr(raw.thresholdPct, DEFAULT_EXPERIMENTS_SETTINGS.errorBudgetThresholdPct),
  };
}

const HISTORY_KINDS: readonly ExperimentHistoryKind[] = ['start', 'stop', 'decision', 'settings'];

function parseHistoryEntry(value: unknown): ExperimentHistoryEntry {
  if (!isObject(value) || typeof value.id !== 'number' || typeof value.text !== 'string') {
    throw malformedError('Запись журнала экспериментов битая');
  }
  const kind = value.kind;
  const actor = value.actor;
  return {
    id: value.id,
    at: typeof value.at === 'string' ? value.at : '',
    expId: stringOrNull(value.expId),
    kind: typeof kind === 'string' && (HISTORY_KINDS as readonly string[]).includes(kind) ? (kind as ExperimentHistoryKind) : 'settings',
    actor: actor === 'user' || actor === 'lead' ? actor : 'system',
    text: value.text,
  };
}

function parseExperimentsSettings(value: unknown): ExperimentsSettings {
  if (!isObject(value)) throw malformedError('Настройки экспериментов - не объект');
  const rawWeights = isObject(value.painWeights) ? value.painWeights : {};
  const painWeights = {} as PainWeights;
  for (const metric of PAIN_METRICS) {
    painWeights[metric] = numberOr(rawWeights[metric], DEFAULT_EXPERIMENTS_SETTINGS.painWeights[metric]);
  }
  return {
    painWeights,
    maxConcurrent: numberOr(value.maxConcurrent, DEFAULT_EXPERIMENTS_SETTINGS.maxConcurrent),
    nStopCards: numberOr(value.nStopCards, DEFAULT_EXPERIMENTS_SETTINGS.nStopCards),
    nStopEvents: numberOr(value.nStopEvents, DEFAULT_EXPERIMENTS_SETTINGS.nStopEvents),
    killCriterionPct: numberOr(value.killCriterionPct, DEFAULT_EXPERIMENTS_SETTINGS.killCriterionPct),
    calibrationWindowCards: numberOr(value.calibrationWindowCards, DEFAULT_EXPERIMENTS_SETTINGS.calibrationWindowCards),
    errorBudgetThresholdPct: numberOr(value.errorBudgetThresholdPct, DEFAULT_EXPERIMENTS_SETTINGS.errorBudgetThresholdPct),
  };
}

/* ---------- клиент поверх конвертов ---------- */

export function createExperimentsApi(
  transport: ExperimentToolTransport = createMockExperimentTransport(),
): ExperimentsApi {
  const call = <K extends ExperimentToolName>(name: K, args: ExperimentToolArgs[K]) => transport.call(name, args);

  return {
    async overview() {
      const envelope = okOrThrow(await call('experiment_list', {}));
      if (!Array.isArray(envelope.experiments)) throw malformedError('Ответ experiment_list без списка экспериментов');
      const history = Array.isArray(envelope.history) ? envelope.history.map(parseHistoryEntry) : [];
      return {
        experiments: envelope.experiments.map(parseExperiment),
        history,
        errorBudget: parseErrorBudget(envelope.errorBudget),
      };
    },

    async settings() {
      const envelope = okOrThrow(await call('experiment_settings_show', {}));
      return parseExperimentsSettings(envelope.settings);
    },

    async start(input) {
      const envelope = okOrThrow(await call('experiment_start', input));
      return parseExperiment(envelope.experiment);
    },

    async stop(input) {
      const envelope = okOrThrow(await call('experiment_stop', input));
      return parseExperiment(envelope.experiment);
    },

    async history(expId) {
      const envelope = okOrThrow(await call('experiment_history', expId ? { expId } : {}));
      if (!Array.isArray(envelope.entries)) throw malformedError('Ответ experiment_history без записей');
      return envelope.entries.map(parseHistoryEntry);
    },

    async saveSettings(next) {
      const envelope = okOrThrow(await call('experiment_settings_change', { settings: next }));
      return parseExperimentsSettings(envelope.settings);
    },
  };
}

/* ---------- мок-бэкенд ---------- */

export interface MockExperimentsState {
  experiments: Experiment[];
  settings: ExperimentsSettings;
  history: ExperimentHistoryEntry[];
  errorBudget: { red: number; windowCards: number };
  nextId: number;
  nextHistoryId: number;
}

export interface MockExperimentSeed {
  experiments?: Experiment[];
  settings?: ExperimentsSettings;
  history?: ExperimentHistoryEntry[];
  errorBudget?: { red: number; windowCards: number };
  nextId?: number;
  nextHistoryId?: number;
}

export interface MockExperimentCall {
  name: ExperimentToolName;
  args: unknown;
}

export interface MockExperimentTransport extends ExperimentToolTransport {
  calls(): readonly MockExperimentCall[];
  failNext(name: ExperimentToolName, error: ToolError): void;
  snapshot(): MockExperimentsState;
}

export const SEED_EXPERIMENTS: Experiment[] = [
  {
    id: 'exp17', ruleId: 'agents.maxSessionMinutes', flagKey: 'agents.maxSessionMinutes',
    status: 'running', startedAt: '2026-12-12T09:00:00Z', endedAt: null,
    decisionRule: {
      metric: 'total_min, падения', direction: 'down', thresholdPct: 10,
      nStopCards: 15, nStopEvents: 50, armValues: { A: '60', B: '45' }, owner: 'lead',
    },
    evaluation: { effectPct: -24, ciPct: [-41, -6], pPositive: 0.97, nA: 6, nB: 7, eventsA: 22, eventsB: 24 },
    decision: null, decisionReason: null, stopReason: null,
  },
  {
    id: 'exp18', ruleId: 'review.wipLimit', flagKey: 'review.wipLimit',
    status: 'running', startedAt: '2026-12-15T10:00:00Z', endedAt: null,
    decisionRule: {
      metric: 'queue Review, MTTR', direction: 'down', thresholdPct: 20,
      nStopCards: 15, nStopEvents: 50, armValues: { A: '3', B: '1' }, owner: 'lead',
    },
    evaluation: { effectPct: -8, ciPct: [-19, 4], pPositive: 0.71, nA: 5, nB: 6, eventsA: 19, eventsB: 21 },
    decision: null, decisionReason: null, stopReason: null,
  },
  {
    id: 'exp15', ruleId: 'brief.injectLimit', flagKey: 'brief.injectLimit',
    status: 'adopted', startedAt: '2026-12-04T12:00:00Z', endedAt: '2026-12-14T18:00:00Z',
    decisionRule: {
      metric: 'повторные нарушения', direction: 'down', thresholdPct: 10,
      nStopCards: 15, nStopEvents: 50, armValues: { A: 'номера H', B: 'с текстом' }, owner: 'lead',
    },
    evaluation: { effectPct: -6, ciPct: [-12, -1], pPositive: 0.99, nA: 15, nB: 16, eventsA: 51, eventsB: 52 },
    decision: 'adopt', decisionReason: 'CI не пересекает 0 в нужную сторону, порог достигнут', stopReason: null,
  },
  {
    id: 'exp12', ruleId: 'review.wipLimit', flagKey: 'review.wipLimit',
    status: 'reverted', startedAt: '2026-12-01T09:00:00Z', endedAt: '2026-12-12T15:00:00Z',
    decisionRule: {
      metric: 'queue Review, MTTR', direction: 'down', thresholdPct: 20,
      nStopCards: 15, nStopEvents: 50, armValues: { A: '3', B: '1' }, owner: 'lead',
    },
    evaluation: { effectPct: 3, ciPct: [-4, 10], pPositive: 0.42, nA: 15, nB: 15, eventsA: 48, eventsB: 49 },
    decision: 'revert', decisionReason: 'CI пересекает 0', stopReason: null,
  },
];

const SEED_EXPERIMENT_HISTORY: ExperimentHistoryEntry[] = [
  { id: 4, at: '2026-12-15T10:00:00Z', expId: 'exp18', kind: 'start', actor: 'lead', text: 'Эксперимент exp18 запущен: review.wipLimit' },
  { id: 3, at: '2026-12-14T18:00:00Z', expId: 'exp15', kind: 'decision', actor: 'lead', text: 'exp15: принят (adopt) - эффект −6% CI [−12%, −1%]' },
  { id: 2, at: '2026-12-12T15:00:00Z', expId: 'exp12', kind: 'decision', actor: 'lead', text: 'exp12: откачен (revert) - CI пересекает 0' },
  { id: 1, at: '2026-12-12T09:00:00Z', expId: 'exp17', kind: 'start', actor: 'lead', text: 'Эксперимент exp17 запущен: agents.maxSessionMinutes' },
];

function defaultMockState(): MockExperimentsState {
  return {
    experiments: JSON.parse(JSON.stringify(SEED_EXPERIMENTS)) as Experiment[],
    settings: {
      ...DEFAULT_EXPERIMENTS_SETTINGS,
      painWeights: { ...DEFAULT_EXPERIMENTS_SETTINGS.painWeights },
    },
    history: JSON.parse(JSON.stringify(SEED_EXPERIMENT_HISTORY)) as ExperimentHistoryEntry[],
    errorBudget: { red: 5, windowCards: 20 },
    nextId: 19,
    nextHistoryId: 5,
  };
}

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): ToolEnvelope {
  return { ok: true, ...fields } as ToolEnvelope;
}

function fail(code: string, message: string, hint?: string): ToolEnvelope {
  const envelope: ErrorEnvelope = { ok: false, code, message };
  if (hint) envelope.hint = hint;
  return envelope;
}

/**
 * Мок-бэкенд experiment_*: то же поведение, что у сервера (валидация, события журнала,
 * лимит одновременных), но состояние в памяти. Ходит через те же конверты, поэтому
 * замена на настоящий транспорт не меняет экран.
 */
export function createMockExperimentTransport(
  options: { now?: () => string; seed?: MockExperimentSeed } = {},
): MockExperimentTransport {
  const now = options.now ?? (() => new Date().toISOString());
  const seeded: MockExperimentsState = { ...defaultMockState(), ...(options.seed ?? {}) };
  const state: MockExperimentsState = JSON.parse(JSON.stringify(seeded)) as MockExperimentsState;
  const failures = new Map<ExperimentToolName, ToolError[]>();
  const log: MockExperimentCall[] = [];

  function addHistory(entry: Omit<ExperimentHistoryEntry, 'id' | 'at'>): void {
    state.history.unshift({ id: state.nextHistoryId++, at: now(), ...entry });
  }

  function findExperiment(id: string): Experiment | undefined {
    return state.experiments.find((experiment) => experiment.id === id);
  }

  const handlers: { [K in ExperimentToolName]: (args: ExperimentToolArgs[K]) => ToolEnvelope } = {
    experiment_list: () =>
      ok({
        experiments: wire(state.experiments),
        history: wire(state.history),
        errorBudget: wire({
          red: state.errorBudget.red,
          windowCards: state.errorBudget.windowCards,
          thresholdPct: state.settings.errorBudgetThresholdPct,
        }),
      }),

    experiment_start: (args) => {
      const ruleId = typeof args.ruleId === 'string' ? args.ruleId : '';
      const lever = leverOf(ruleId);
      if (!lever) {
        return fail('VALIDATION', 'Рычаг ' + (ruleId || '—') + ' не из §15.3', 'Выбери рычаг из списка: ' + EXPERIMENT_LEVERS.map((item) => item.key).slice(0, 4).join(', ') + ', …');
      }
      const running = state.experiments.filter((experiment) => experiment.status === 'running');
      if (running.length >= state.settings.maxConcurrent) {
        return fail('CONFLICT', 'Лимит одновременных экспериментов: ' + state.settings.maxConcurrent, 'Останови один из идущих экспериментов');
      }
      if (running.some((experiment) => experiment.ruleId === lever.key)) {
        return fail('CONFLICT', 'По рычагу ' + lever.key + ' уже идёт эксперимент', 'Останови его, чтобы запустить заново');
      }
      const experiment: Experiment = {
        id: 'exp' + state.nextId++,
        ruleId: lever.key,
        flagKey: lever.key,
        status: 'running',
        startedAt: now(),
        endedAt: null,
        decisionRule: {
          metric: lever.metric,
          direction: lever.direction,
          thresholdPct: 10,
          nStopCards: state.settings.nStopCards,
          nStopEvents: state.settings.nStopEvents,
          armValues: armValuesOf(lever),
          owner: 'lead',
        },
        evaluation: null,
        decision: null,
        decisionReason: null,
        stopReason: null,
      };
      state.experiments.unshift(experiment);
      addHistory({ expId: experiment.id, kind: 'start', actor: 'lead', text: 'Эксперимент ' + experiment.id + ' запущен: ' + lever.key });
      return ok({ experiment: wire(experiment), message: 'Эксперимент ' + experiment.id + ' запущен: рука B на половине карточек' });
    },

    experiment_stop: (args) => {
      const experiment = findExperiment(args.id);
      if (!experiment) return fail('NOT_FOUND', 'Эксперимент ' + args.id + ' не найден', 'experiment_list покажет известные эксперименты');
      if (experiment.status !== 'running') return fail('CONFLICT', 'Эксперимент ' + args.id + ' уже завершён', 'Статус: ' + STATUS_LABELS[experiment.status]);
      const reason = typeof args.reason === 'string' ? args.reason.trim() : '';
      if (!reason) return fail('VALIDATION', 'Причина остановки обязательна', 'Опиши, почему останавливаем: это попадёт в журнал');
      experiment.status = 'reverted';
      experiment.decision = 'revert';
      experiment.decisionReason = 'остановлен вручную: ' + reason;
      experiment.stopReason = reason;
      experiment.endedAt = now();
      addHistory({ expId: experiment.id, kind: 'stop', actor: 'user', text: experiment.id + ': остановлен - ' + reason });
      return ok({ experiment: wire(experiment), message: 'Эксперимент ' + experiment.id + ' остановлен' });
    },

    experiment_history: (args) => {
      const entries = state.history
        .filter((entry) => !args.expId || entry.expId === args.expId)
        .sort((a, b) => b.id - a.id);
      return ok({ entries: wire(entries) });
    },

    experiment_settings_show: () => ok({ settings: wire(state.settings) }),

    experiment_settings_change: (args) => {
      const next = parseExperimentsSettings(args.settings);
      const errors = validateExperimentsSettings(next);
      if (hasSettingsErrors(errors)) {
        const first = Object.entries(errors)[0];
        return fail('VALIDATION', 'Настройки экспериментов невалидны: ' + (first?.[1] ?? 'проверь поля'), 'Поле ' + (first?.[0] ?? ''));
      }
      state.settings = next;
      addHistory({ expId: null, kind: 'settings', actor: 'user', text: 'Настройки экспериментов сохранены' });
      return ok({ settings: wire(state.settings), message: 'Сохранено' });
    },
  };

  const call = async <K extends ExperimentToolName>(name: K, args: ExperimentToolArgs[K]): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const queued = failures.get(name);
    const injected = queued?.shift();
    if (injected) throw injected;
    return handlers[name](args);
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
      return JSON.parse(JSON.stringify(state)) as MockExperimentsState;
    },
  };
}
