/* Замеры карточки: этапы работы агента (study/implement/tests/gates/report),
   итог и признаки «пустой»/«идёт» - контракт инструмента card_measures поверх
   общего конверта {ok,...}. Как и review_queue_list, инструмент ещё не объявлен
   в toolContract панели, поэтому по умолчанию отвечает мок-бэкенд в памяти:
   экран не выдумывает данные сам, а ходит через тот же протокол, что к серверу. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- этапы и модель замера ---------- */

/** Канонический порядок этапов: как их пишет agent-timer и показывает отчёт. */
export const MEASURE_STAGES = ['study', 'implement', 'tests', 'gates', 'report'] as const;
export type MeasureStageName = (typeof MEASURE_STAGES)[number];

export const MEASURE_STAGE_LABELS: Record<MeasureStageName, string> = {
  study: 'Разбор',
  implement: 'Код',
  tests: 'Тесты',
  gates: 'Гейты',
  report: 'Отчёт',
};

export function isMeasureStage(value: unknown): value is MeasureStageName {
  return typeof value === 'string' && (MEASURE_STAGES as readonly string[]).includes(value);
}

export interface MeasureStage {
  name: MeasureStageName;
  min: number;
}

export interface Measure {
  agent: string;
  model: string;
  /** итог замера, минуты */
  totalMin: number;
  /** только этапы среза в каноническом порядке; пусто - этапы не записаны */
  stages: MeasureStage[];
  /** пустой замер (перенос потока, а не работа) - в калибровку не идёт */
  empty: boolean;
  /** замер ещё идёт - чип «идёт» */
  open: boolean;
}

/** Минуты коротко: 21 -> «21», 0.3 -> «0.3» (без хвостовых нулей). */
export function formatMinutes(min: number): string {
  return String(Math.round(min * 10) / 10);
}

/** Доля полоски этапа от самого длинного этапа замера, %: 0 минут - 0, пустой список - 0. */
export function stagePercent(stages: readonly MeasureStage[], stage: MeasureStage): number {
  const max = stages.reduce((acc, item) => Math.max(acc, item.min), 0);
  if (max <= 0) return 0;
  return Math.round((stage.min / max) * 100);
}

/* ---------- контракт инструмента card_measures ---------- */

export interface CardMeasuresArgs {
  /** id карточки: k5130 */
  cardId: string;
}

export interface CardMeasuresToolArgs {
  card_measures: CardMeasuresArgs;
}

export type CardMeasuresToolName = keyof CardMeasuresToolArgs;

/** Транспорт card_*: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface CardMeasuresToolTransport {
  call<K extends CardMeasuresToolName>(name: K, args: CardMeasuresToolArgs[K]): Promise<ToolEnvelope>;
}

export interface MeasuresApi {
  list(cardId: string): Promise<Measure[]>;
}

/* ---------- разбор конверта ---------- */

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStage(value: unknown): MeasureStage {
  if (!isObject(value)) throw malformedError('Этап замера - не объект');
  const name = value.name;
  if (!isMeasureStage(name)) throw malformedError('Неизвестный этап замера: ' + String(name));
  const min = value.min;
  if (typeof min !== 'number' || !Number.isFinite(min) || min < 0) {
    throw malformedError('У этапа ' + name + ' нет неотрицательных минут');
  }
  return { name, min };
}

function parseMeasure(value: unknown): Measure {
  if (!isObject(value)) throw malformedError('Замер - не объект');
  const agent = value.agent;
  if (typeof agent !== 'string' || !agent) throw malformedError('У замера нет агента');
  const model = value.model;
  if (model !== undefined && typeof model !== 'string') throw malformedError('У замера ' + agent + ' модель - не строка');
  const totalMin = value.totalMin;
  if (typeof totalMin !== 'number' || !Number.isFinite(totalMin) || totalMin < 0) {
    throw malformedError('У замера ' + agent + ' нет неотрицательного итога');
  }
  const rawStages = value.stages;
  if (!Array.isArray(rawStages)) throw malformedError('У замера ' + agent + ' нет списка этапов');
  const stages = rawStages.map(parseStage);
  if (new Set(stages.map((stage) => stage.name)).size !== stages.length) {
    throw malformedError('У замера ' + agent + ' повторяются этапы');
  }
  stages.sort((a, b) => MEASURE_STAGES.indexOf(a.name) - MEASURE_STAGES.indexOf(b.name));
  const empty = value.empty;
  if (typeof empty !== 'boolean') throw malformedError('У замера ' + agent + ' нет признака пустоты');
  const open = value.open;
  if (typeof open !== 'boolean') throw malformedError('У замера ' + agent + ' нет признака «идёт»');
  return { agent, model: model ?? '', totalMin, stages, empty, open };
}

export function createMeasuresApi(transport: CardMeasuresToolTransport = createMockMeasuresTransport()): MeasuresApi {
  return {
    async list(cardId) {
      if (!cardId) throw malformedError('card_measures: нужен cardId');
      const envelope = await transport.call('card_measures', { cardId });
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      if (!Array.isArray(envelope.measures)) throw malformedError('Ответ card_measures без списка замеров');
      return envelope.measures.map(parseMeasure);
    },
  };
}

/* ---------- мок-бэкенд ---------- */

export interface MockMeasuresState {
  byCard: Record<string, Measure[]>;
}

export interface MockMeasuresSeed {
  byCard?: Record<string, Measure[]>;
}

export interface MockMeasuresCall {
  name: CardMeasuresToolName;
  args: unknown;
}

export interface MockMeasuresTransport extends CardMeasuresToolTransport {
  calls(): readonly MockMeasuresCall[];
  failNext(name: CardMeasuresToolName, error: ToolError): void;
  snapshot(): MockMeasuresState;
}

/** Демо-снимок k4687: обычный замер, идущий и пустой - все три вида сразу. */
export const SEED_CARD_MEASURES: Record<string, Measure[]> = {
  k4687: [
    {
      agent: 'coder-1m',
      model: 'DeepSeek Flash 4.1',
      totalMin: 7,
      stages: [{ name: 'study', min: 2 }, { name: 'implement', min: 5 }],
      empty: false,
      open: true,
    },
    {
      agent: 'coder-1m',
      model: 'DeepSeek Flash 4.1',
      totalMin: 21,
      stages: [
        { name: 'study', min: 5 },
        { name: 'implement', min: 8 },
        { name: 'tests', min: 3 },
        { name: 'gates', min: 2 },
        { name: 'report', min: 3 },
      ],
      empty: false,
      open: false,
    },
    {
      agent: 'coder-1m',
      model: 'DeepSeek Flash 4.1',
      totalMin: 0.3,
      stages: [],
      empty: true,
      open: false,
    },
  ],
  k4657: [
    {
      agent: 'coder-2j',
      model: 'SubQ Savant 1.4',
      totalMin: 16,
      stages: [{ name: 'study', min: 6 }, { name: 'implement', min: 4 }, { name: 'gates', min: 6 }],
      empty: false,
      open: false,
    },
  ],
};

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): SuccessEnvelope {
  return { ok: true, ...fields };
}

/**
 * Мок-бэкенд card_measures: состояние в памяти, ответы в том же конверте,
 * что у сервера. Замена на настоящий транспорт не меняет экран.
 */
export function createMockMeasuresTransport(options: { seed?: MockMeasuresSeed } = {}): MockMeasuresTransport {
  const state: MockMeasuresState = {
    byCard: JSON.parse(JSON.stringify(options.seed?.byCard ?? SEED_CARD_MEASURES)) as Record<string, Measure[]>,
  };
  const failures = new Map<CardMeasuresToolName, ToolError[]>();
  const log: MockMeasuresCall[] = [];

  const handlers: { [K in CardMeasuresToolName]: (args: CardMeasuresToolArgs[K]) => ToolEnvelope } = {
    card_measures: (args) => ok({ cardId: args.cardId, measures: wire(state.byCard[args.cardId] ?? []) }),
  };

  const call = async <K extends CardMeasuresToolName>(name: K, args: CardMeasuresToolArgs[K]): Promise<ToolEnvelope> => {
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
      return JSON.parse(JSON.stringify(state)) as MockMeasuresState;
    },
  };
}
