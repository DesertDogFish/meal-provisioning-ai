/* k5058: история решений по экспериментам в панели (S4) - чтение журнала
   (tasks/experiments.jsonl) через инструмент experiment_report. Инструмент пока не
   объявлен в toolContract панели, поэтому по умолчанию работает мок-транспорт в памяти:
   экран не выдумывает данные сам, а ходит через тот же конверт {ok,...}, что и к серверу.
   Строка журнала - решение петли (§15.4): adopt | revert | extend | set_aside. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import { isExperimentDecision, type ExperimentDecision } from './experiments';
import { isJsonObject } from './transport';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- домен: строка журнала и сводка ---------- */

/** Решение журнала одной строкой таблицы: только то, что показывает экран. */
export interface ExperimentDecisionRow {
  id: string;
  ruleId: string;
  decision: ExperimentDecision;
  /** относительный эффект руки B к A, %; null - эффект не посчитан */
  effectPct: number | null;
  /** 95% CI эффекта, %; null - не посчитан */
  ci: [number, number] | null;
  nCards: number;
  /** когда эксперимент остановлен; null - продление идущего эксперимента */
  stoppedAt: string | null;
}

/** Сводка шапки блока: счётчики решений и средний эффект принятых. */
export interface ExperimentDecisionSummary {
  adopted: number;
  reverted: number;
  extended: number;
  /** средний effectPct принятых; null - принятых с эффектом нет */
  avgEffect: number | null;
}

export interface ExperimentsHistoryReport {
  records: ExperimentDecisionRow[];
  summary: ExperimentDecisionSummary;
}

/** Подписи чипов: решение журнала человеческим словом (как в макете S6). */
export const DECISION_CHIP_LABELS: Record<ExperimentDecision, string> = {
  adopt: 'принят',
  revert: 'откачен',
  extend: 'продлён',
  set_aside: 'отложен',
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Сводка по строкам журнала. extended считает только завершённые продления
 * (extend со stoppedAt): extend без stoppedAt - идущий эксперимент, а не решение.
 * Средний эффект - по принятым строкам с конечным effectPct.
 */
export function summarizeDecisions(records: readonly ExperimentDecisionRow[]): ExperimentDecisionSummary {
  let adopted = 0;
  let reverted = 0;
  let extended = 0;
  let effectSum = 0;
  let effectN = 0;
  for (const record of records) {
    if (record.decision === 'adopt') {
      adopted += 1;
      if (record.effectPct !== null && Number.isFinite(record.effectPct)) {
        effectSum += record.effectPct;
        effectN += 1;
      }
    } else if (record.decision === 'revert') {
      reverted += 1;
    } else if (record.decision === 'extend' && record.stoppedAt !== null) {
      extended += 1;
    }
  }
  return { adopted, reverted, extended, avgEffect: effectN ? round2(effectSum / effectN) : null };
}

/* ---------- контракт инструмента experiment_report ---------- */

/** Аргументов нет: экран читает весь журнал, а фильтр по решению применяет к строкам сам. */
export type ExperimentReportArgs = Record<string, never>;

export type ExperimentReportToolName = 'experiment_report';

/** Транспорт experiment_report: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface ExperimentReportTransport {
  call(name: ExperimentReportToolName, args: ExperimentReportArgs): Promise<ToolEnvelope>;
}

export interface ExperimentsHistoryApi {
  report(): Promise<ExperimentsHistoryReport>;
}

/* ---------- разбор конверта ---------- */

function okOrThrow(envelope: ToolEnvelope): SuccessEnvelope {
  if (envelope.ok) return envelope;
  throw errorFromEnvelope(envelope);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseCi(value: unknown): [number, number] | null {
  if (value === null || value === undefined) return null;
  const pair = Array.isArray(value) ? value : [];
  const [low, high] = pair;
  if (
    pair.length !== 2 ||
    typeof low !== 'number' || !Number.isFinite(low) ||
    typeof high !== 'number' || !Number.isFinite(high)
  ) {
    throw malformedError('ci строки журнала - [low, high] из двух чисел или null');
  }
  return [low, high];
}

function parseDecisionRow(value: JsonValue): ExperimentDecisionRow {
  if (!isJsonObject(value)) throw malformedError('Строка журнала экспериментов - не объект');
  const { id, ruleId, decision } = value;
  if (typeof id !== 'string' || !id) throw malformedError('У строки журнала нет id');
  if (typeof ruleId !== 'string' || !ruleId) throw malformedError('У строки ' + id + ' нет ruleId');
  if (!isExperimentDecision(decision)) throw malformedError('У строки ' + id + ' неизвестное решение');
  return {
    id,
    ruleId,
    decision,
    effectPct: numberOrNull(value.effectPct),
    ci: parseCi(value.ci),
    nCards: numberOrNull(value.nCards) ?? 0,
    stoppedAt: typeof value.stoppedAt === 'string' && value.stoppedAt ? value.stoppedAt : null,
  };
}

function parseSummary(value: JsonObject): ExperimentDecisionSummary {
  return {
    adopted: numberOrNull(value.adopted) ?? 0,
    reverted: numberOrNull(value.reverted) ?? 0,
    extended: numberOrNull(value.extended) ?? 0,
    avgEffect: numberOrNull(value.avgEffect),
  };
}

/* ---------- клиент поверх конверта ---------- */

export function createExperimentsHistoryApi(
  transport: ExperimentReportTransport = createMockExperimentReportTransport(),
): ExperimentsHistoryApi {
  return {
    async report() {
      const envelope = okOrThrow(await transport.call('experiment_report', {}));
      if (!Array.isArray(envelope.records)) throw malformedError('Ответ experiment_report без строк журнала');
      const records = envelope.records.map(parseDecisionRow);
      // сводка - производная от строк: если инструмент её не прислал, считаем сами
      const summary = envelope.summary !== undefined && isJsonObject(envelope.summary)
        ? parseSummary(envelope.summary)
        : summarizeDecisions(records);
      return { records, summary };
    },
  };
}

/* ---------- мок-бэкенд до появления experiment_report на сервере ---------- */

export interface MockExperimentReportSeed {
  records?: ExperimentDecisionRow[];
}

export interface MockExperimentReportCall {
  name: ExperimentReportToolName;
  args: ExperimentReportArgs;
}

export interface MockExperimentReportTransport extends ExperimentReportTransport {
  calls(): readonly MockExperimentReportCall[];
  failNext(error: ToolError): void;
  snapshot(): ExperimentDecisionRow[];
}

/** Строки как из tasks/experiments.jsonl: два принятых, откат, завершённое продление, идущее и отложенное. */
export const SEED_DECISION_RECORDS: ExperimentDecisionRow[] = [
  { id: 'exp21', ruleId: 'done.limit', decision: 'set_aside', effectPct: -2, ci: [-7, 4], nCards: 20, stoppedAt: '2026-12-17T09:00:00Z' },
  { id: 'exp20', ruleId: 'pool.maxWorkers', decision: 'adopt', effectPct: 4, ci: [-2, 9], nCards: 18, stoppedAt: '2026-12-16T11:00:00Z' },
  { id: 'exp15', ruleId: 'brief.injectLimit', decision: 'adopt', effectPct: -6, ci: [-12, -1], nCards: 15, stoppedAt: '2026-12-14T18:00:00Z' },
  { id: 'exp22', ruleId: 'integrate.preCheck', decision: 'extend', effectPct: 1, ci: [-3, 5], nCards: 10, stoppedAt: '2026-12-13T12:00:00Z' },
  { id: 'exp12', ruleId: 'review.wipLimit', decision: 'revert', effectPct: 3, ci: [-4, 10], nCards: 15, stoppedAt: '2026-12-12T15:00:00Z' },
  { id: 'exp18', ruleId: 'review.wipLimit', decision: 'extend', effectPct: -8, ci: [-19, 4], nCards: 12, stoppedAt: null },
];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

/**
 * Мок experiment_report: журнал в памяти и те же конверты, что у сервера.
 * failNext подкладывает отказ - тест ошибки не зависит от сети.
 */
export function createMockExperimentReportTransport(
  options: { seed?: MockExperimentReportSeed } = {},
): MockExperimentReportTransport {
  const records = clone(options.seed?.records ?? SEED_DECISION_RECORDS);
  const failures: ToolError[] = [];
  const log: MockExperimentReportCall[] = [];

  return {
    async call(name, args) {
      log.push({ name, args });
      const injected = failures.shift();
      if (injected) throw injected;
      return { ok: true, records: wire(records), summary: wire(summarizeDecisions(records)) };
    },
    calls: () => log,
    failNext: (error) => {
      failures.push(error);
    },
    snapshot: () => clone(records),
  };
}
