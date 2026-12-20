// k5891/k5930/k5970: жизненный цикл замера из событий без ручного self-report (§10.4, §14.1).
// k5970: факты пишутся в замер по ходу сессии (а не только в конце), привязка session->agent
// и последний seq - в session_telemetry, чтобы рестарт плагина не терял и не дублировал их.
//
// Замер - один на карточку+роль(+агента) на всю работу, а не на каждый запуск:
//   - spawn_assigned открывает замер (spawn-сервис) или продолжает уже открытый;
//   - завершение субагента (subagent/end) или disposal сессии - ПАУЗА: сегмент
//     закрывается, замер остаётся открытым, следующий старт откроет новый сегмент;
//   - закрывает замер только завершение работы по карточке (Done/отмена, cards.mjs).
// Этапы и счётчики - из session-событий DSH (turn/step/tool-call/ptc-dispatch):
// stages_source = 'hooks' (оба источника -> 'mixed', только self-report -> 'agent').
import { STAGE_NAMES } from '../process/stages.mjs';
import { recordProviderFailure, recordProviderSuccess } from '../process/model-availability.mjs';
import { readEstimate } from '../estimate.mjs';
import { classifyProviderError } from '../process/provider-errors.mjs';
import { GATE_COMMAND_RE, TEST_COMMAND_RE, shellCommandOf, testRunFromTool } from '../process/test-run.mjs';

const TOOL_STAGES = Object.freeze({
  working_directory: 'bootstrap',
  read: 'study',
  grep: 'study',
  glob: 'study',
  list: 'study',
  list_files: 'study',
  find: 'study',
  read_page: 'study',
  web_fetch: 'study',
  web_search: 'study',
  x_search: 'study',
  edit: 'implement',
  write: 'implement',
  apply_patch: 'implement',
  multi_edit: 'implement',
  ops_read_files: 'study',
  ops_glob: 'study',
  ops_grep: 'study',
  ops_inspect_local_file: 'study',
  ops_edit: 'implement',
  ops_write: 'implement',
  // k5933: инструменты реальных сессий DSH (мета-тулы, карточка, git, проверки)
  // тоже дают именованный этап, а не авто-other.
  git_status: 'study',
  git_diff: 'study',
  skill: 'study',
  card_show: 'study',
  card_find: 'study',
  card_comment: 'report',
  card_ack: 'report',
  card_create: 'report',
  card_change: 'report',
  card_move: 'report',
  card_status: 'report',
  card_attach: 'report',
  card_detach: 'report',
  orchestrator_status: 'study',
  agent_status: 'study',
  pool_show: 'study',
  metric_show: 'study',
  log_tail: 'study',
  setting_show: 'study',
  soul_show: 'study',
  notification_list: 'study',
  model_catalog: 'study',
  list_agents: 'study',
  todo_write: 'study',
  guard_check: 'gates',
  check_run: 'gates',
  tick_report: 'gates',
  release_checks: 'gates',
  stage_report: 'report',
  flow_event: 'report',
  review_verdict: 'report',
  test_verdict: 'report',
  preview_page: 'interactive',
  look_design: 'interactive',
  check_design: 'interactive',
  compare_design: 'interactive',
});

const INTERACTIVE_CMD = /(playwright|browser|curl\b|invoke-webrequest|http:\/\/localhost|localhost:\d+)/i;
const STUDY_CMD = /(git\s+(status|diff|log|branch)|get-childitem|select-string|get-content|\brg\b)/i;
const REPORT_CMD = /(git\s+(commit|push)|node\s+scripts\/(metric|slice|iteration-close|agent-timer)\.mjs\b)/i;

/** Shell-инструменты: только у них аргументы (команда) влияют на этап. */
export const SHELL_TOOL_NAMES = Object.freeze(['pwsh', 'bash', 'shell', 'run_shell', 'ops_bash']);

/** Этап по имени инструмента и аргументам (команда shell определяет tests/gates/interactive). */
export function stageForTool(name, args) {
  const tool = String(name ?? '').toLowerCase();
  if (Object.hasOwn(TOOL_STAGES, tool)) return TOOL_STAGES[tool];
  if (SHELL_TOOL_NAMES.includes(tool)) {
    const command = shellCommandOf(tool, args);
    if (!command) return 'other';
    if (TEST_COMMAND_RE.test(command)) return 'tests';
    if (GATE_COMMAND_RE.test(command)) return 'gates';
    if (INTERACTIVE_CMD.test(command)) return 'interactive';
    if (STUDY_CMD.test(command)) return 'study';
    if (REPORT_CMD.test(command)) return 'report';
    return 'other';
  }
  if (/^ops_/.test(tool)) return 'implement';
  return STAGE_NAMES.includes(tool) ? tool : 'other';
}

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const roundSec = (ms) => (Number.isFinite(ms) && ms > 0 ? Math.round(ms / 1000) : 0);
const eventTime = (event) => numberOrNull(event?.time);

/**
 * Проекция этапов и счётчиков из журнала session-событий DSH.
 * Тайминги инструментов - из tool/ptc-dispatch-start -> tool/ptc-dispatch (а если
 * PTC-событий нет - из tool/call -> tool/result); остаток шага модели относится
 * к этапу первого инструмента шага (или other). Неизвестное - null, не ноль.
 * from/to (epoch ms, k6010) обрезают этапы окном замера при backfill: интервалы и шаги
 * вне окна не считаются, счётчики по-прежнему считаются по всем событиям.
 */
export function projectSessionTrace(events = [], { from = null, to = null } = {}) {
  const list = [...(Array.isArray(events) ? events : [])]
    .filter((event) => event && typeof event.type === 'string')
    .sort((a, b) => (Number.isFinite(a.seq) && Number.isFinite(b.seq) ? a.seq - b.seq : 0));

  const toolIntervals = [];
  const ptcStarts = new Map();
  for (const event of list) {
    const data = event.data ?? {};
    if (event.type === 'tool/ptc-dispatch-start') {
      const id = data.subCallId ?? data.callId;
      if (id) ptcStarts.set(String(id), { name: data.name, args: data.arguments, start: eventTime(event), turn: data.turn, step: data.step });
      continue;
    }
    if (event.type === 'tool/ptc-dispatch') {
      const id = data.subCallId ?? data.callId;
      const started = id ? ptcStarts.get(String(id)) : null;
      const start = started?.start ?? eventTime(event);
      const end = eventTime(event);
      if (start !== null && end !== null) {
        toolIntervals.push({
          name: data.name ?? started?.name ?? 'tool',
          args: data.arguments ?? started?.args,
          start, end,
          turn: data.turn ?? started?.turn,
          step: data.step ?? started?.step,
        });
      }
    }
  }
  if (!toolIntervals.length) {
    const openCalls = new Map();
    for (const event of list) {
      const data = event.data ?? {};
      if (event.type === 'tool/call') {
        const id = data.callId ?? data.id;
        if (id) openCalls.set(String(id), { name: data.name, args: data.arguments, start: eventTime(event), turn: data.turn, step: data.step });
      } else if (event.type === 'tool/result') {
        const id = data.message?.toolCallId ?? data.toolCallId ?? data.callId;
        const started = id ? openCalls.get(String(id)) : null;
        const start = started?.start ?? null;
        const end = eventTime(event);
        if (start !== null && end !== null) {
          toolIntervals.push({
            name: started?.name ?? 'tool', args: started?.args, start, end,
            turn: data.turn ?? started?.turn, step: data.step ?? started?.step,
          });
        }
      }
    }
  }
  // if ptc started but no matching dispatch until now - use start only, no duration.
  // k6010: окно замера обрезает интервалы - backfill не приписывает замеру чужое время.
  const clampStart = (time) => (Number.isFinite(time) && Number.isFinite(from) ? Math.max(time, from) : time);
  const clampEnd = (time) => (Number.isFinite(time) && Number.isFinite(to) ? Math.min(time, to) : time);
  const intervals = toolIntervals
    .filter((item) => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end >= item.start)
    .map((item) => ({ ...item, start: clampStart(item.start), end: clampEnd(item.end) }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const stepOpen = new Map();
  let steps = [];
  for (const event of list) {
    const data = event.data ?? {};
    const key = data.turn !== undefined && data.step !== undefined ? `${data.turn}:${data.step}` : null;
    if (event.type === 'step/start' && key) {
      stepOpen.set(key, { key, turn: data.turn, step: data.step, start: eventTime(event), end: null });
      continue;
    }
    if (event.type === 'step/end' && key && stepOpen.has(key)) {
      const step = stepOpen.get(key);
      step.end = eventTime(event);
      steps.push({ ...step, start: clampStart(step.start), end: clampEnd(step.end) });
      stepOpen.delete(key);
    }
  }
  const lastTime = eventTime(list[list.length - 1]);
  for (const step of stepOpen.values()) {
    if (step.end === null) step.end = lastTime;
    if (step.start !== null && step.end !== null) steps.push({ ...step, start: clampStart(step.start), end: clampEnd(step.end) });
  }
  steps = steps.filter((step) => step.end > step.start).sort((a, b) => a.start - b.start);

  const stages = [];
  const addStage = (name, sec) => {
    if (!name || !(sec > 0)) return;
    stages.push({ name, sec });
  };
  // k5933: этап каждого интервала считаем один раз; остаток шага модели (размышление
  // без вызова инструмента) относим к ближайшему именованному этапу сессии, а не в other.
  const RESIDUAL_NON_WORK = new Set(['other', 'blocked', 'bootstrap']);
  const stageOfTool = (tool) => stageForTool(tool.name, tool.args);
  const namedStageOf = (tool) => {
    const stage = stageOfTool(tool);
    return RESIDUAL_NON_WORK.has(stage) ? null : stage;
  };
  const nearestNamedStage = (step) => {
    const before = intervals.filter((tool) => tool.end <= step.start)
      .map(namedStageOf).filter(Boolean);
    if (before.length) return before[before.length - 1];
    const after = intervals.filter((tool) => tool.start >= step.end)
      .map(namedStageOf).find(Boolean);
    return after ?? 'other';
  };
  const coveredByStep = new Map();
  for (const tool of intervals) {
    const stage = stageOfTool(tool);
    const sec = roundSec(tool.end - tool.start);
    addStage(stage, sec);
    let step = steps.find((item) => item.turn === tool.turn && item.step === tool.step);
    if (!step) step = steps.find((item) => tool.start >= item.start && tool.start <= item.end);
    if (!step) continue;
    const listForStep = coveredByStep.get(step.key) ?? [];
    listForStep.push([tool.start, tool.end]);
    coveredByStep.set(step.key, listForStep);
  }
  for (const step of steps) {
    const stepMs = step.end - step.start;
    if (!(stepMs > 0)) continue;
    const intervalsIn = (coveredByStep.get(step.key) ?? [])
      .map(([start, end]) => [Math.max(start, step.start), Math.min(end, step.end)])
      .filter(([start, end]) => end > start)
      .sort((a, b) => a[0] - b[0]);
    let covered = 0;
    let cursor = -Infinity;
    for (const [start, end] of intervalsIn) {
      covered += Math.max(0, end - Math.max(start, cursor));
      cursor = Math.max(cursor, end);
    }
    const residualMs = stepMs - covered;
    if (residualMs <= 0) continue;
    const stepTools = intervals.filter((tool) => (tool.turn === step.turn && tool.step === step.step)
      || (tool.start >= step.start && tool.start <= step.end));
    const stepNamed = stepTools.map(namedStageOf).find(Boolean);
    const dominant = stepNamed ?? nearestNamedStage(step);
    addStage(dominant, roundSec(residualMs));
  }
  // if no step events - tool intervals already produce stages; if no tools and no steps, stages empty.
  stages.sort((a, b) => STAGE_NAMES.indexOf(a.name) - STAGE_NAMES.indexOf(b.name) || b.sec - a.sec);

  let tokensIn = null;
  let tokensOut = null;
  let usageSeen = false;
  for (const event of list) {
    if (event.type !== 'assistant/message') continue;
    const usage = event.data?.usage;
    if (!usage || typeof usage !== 'object') continue;
    const input = numberOrNull(usage.inputTokens);
    const output = numberOrNull(usage.outputTokens);
    if (input === null && output === null) continue;
    usageSeen = true;
    tokensIn = (tokensIn ?? 0) + (input ?? 0);
    tokensOut = (tokensOut ?? 0) + (output ?? 0);
  }
  const turns = list.filter((event) => event.type === 'turn/start').length;
  const retries = list.filter((event) => event.type === 'llm/retry').length;
  return {
    stages,
    stagesSource: stages.length ? 'hooks' : (list.length ? 'hooks' : 'agent'),
    toolCalls: list.length ? intervals.length : null,
    retries: list.length ? retries : null,
    rounds: turns > 0 ? turns : null,
    tokensIn: usageSeen ? tokensIn : null,
    tokensOut: usageSeen ? tokensOut : null,
    eventCount: list.length,
  };
}

/** Оценка минус: положительное число или null («не мерили» ≠ 0). */
const positiveMin = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null);
/** Сложность 1..5 или null. */
const complexityOf = (value) => (Number.isInteger(value) && value >= 1 && value <= 5 ? value : null);

/** Открытый замер именно этой карточки и агента (без схлопнутых дублей) или null. */
function openPair(store, cardId, agent) {
  if (typeof store?.measurements?.openFor !== 'function') return null;
  const rows = store.measurements.openFor(cardId, agent);
  return rows.find((row) => row.collapsedInto === null) ?? rows[0] ?? null;
}

/**
 * Открыть/продолжить замер при spawn_assigned: идемпотентно по открытому замеру
 * карточки+агента. Уже идёт - тот же id; на паузе - новый сегмент того же замера.
 * Оценка и сложность дозаполняются, если их не было (поля карточки - источник).
 */
export function openMeasurementForAssignment({ store, cardId, agent, model = null, startTs = new Date().toISOString(), estimateMin = null, complexity = null }) {
  if (!store?.measurements?.add) throw new TypeError('openMeasurementForAssignment: нужен store.measurements');
  if (!cardId || !agent) throw new TypeError('openMeasurementForAssignment: нужны cardId и agent');
  // Оценка и сложность: явные аргументы, затем поля карточки, затем note-конвенция.
  const card = store.cards?.get?.(cardId) ?? null;
  const cardEstimate = card ? readEstimate(card) : null;
  const estimate = positiveMin(estimateMin) ?? cardEstimate?.minutes ?? null;
  const level = complexityOf(complexity) ?? cardEstimate?.complexity ?? null;
  const existing = openPair(store, cardId, agent);
  if (existing) {
    const enriched = typeof store.measurements.enrich === 'function'
      ? store.measurements.enrich(existing.id, { model, estimateMin: estimate, complexity: level })
      : existing;
    return typeof store.measurements.openSegment === 'function'
      ? store.measurements.openSegment(enriched.id, startTs)
      : enriched;
  }
  return store.measurements.add({
    cardId, agent, model, startTs,
    estimateMin: estimate,
    complexity: level,
    stages: [], stagesSource: 'agent',
  });
}

/**
 * Продолжение работы по ручному старту: один замер на карточку+агента, старт на паузе
 * открывает сегмент, повторный старт возвращает тот же замер. Без оценки - без изменений.
 */
export function resumeMeasurement({ store, cardId, agent, at = new Date().toISOString(), model = null, estimateMin = null, complexity = null }) {
  if (!store?.measurements?.add) throw new TypeError('resumeMeasurement: нужен store.measurements');
  if (!cardId || !agent) throw new TypeError('resumeMeasurement: нужны cardId и agent');
  return openMeasurementForAssignment({ store, cardId, agent, model, startTs: at, estimateMin, complexity });
}

/**
 * Пауза по агенту: закрыть сегмент, не закрывая замер. Возвращает замер или null.
 * Используется, когда сессия субагента завершилась, а карточка ещё в работе.
 */
export function pauseMeasurement({ store, agent, at = new Date().toISOString() }) {
  if (!store?.measurements?.closeSegment) return null;
  const active = store.measurements.activeFor?.(agent) ?? null;
  if (!active) return null;
  return store.measurements.closeSegment(active.id, at);
}

const sessionIdOf = (session) => (typeof session === 'string'
  ? session
  : (session?.id ?? session?.header?.id ?? session?.sessionId ?? null)?.toString?.() ?? null);

/**
 * Сервис жизненного цикла замера: копит session-события DSH и закрывает замер
 * по subagent/end (или disposal сессии), перенося этапы из событий.
 */
export function createMeasurementLifecycle({ store, now = () => new Date() } = {}) {
  if (!store?.measurements?.finish) throw new TypeError('createMeasurementLifecycle: нужен store.measurements');
  const agentBySession = new Map();
  const eventsBySession = new Map();
  const modelBySession = new Map();
  const pendingProvider = new Map();
  // k5970: факты сессии пишутся в замер сразу по ходу работы, а не только в конце:
  // счётчики - по событиям (usage/tool/retry/turn), этапы - на границе закрытого шага/хода.
  // session_telemetry хранит session -> agent и последний обработанный seq, чтобы новая
  // сессия-подписчик после рестарта плагина продолжила тот же замер без дублей.
  const pendingBySession = new Map();
  const lastSeqBySession = new Map();
  const hadEvents = new Set();
  const ptcSeen = new Set();
  const telemetry = store?.sessionTelemetry ?? null;

  const iso = (at) => {
    const date = at instanceof Date ? at : new Date(at ?? now());
    return Number.isNaN(date.getTime()) ? now().toISOString() : date.toISOString();
  };

  /** Запись события из session-хуков: сбой журнала не должен ронять приём session-событий. */
  const appendSessionEvent = (kind, { agent, cardId, model, actor, payload, at }) => {
    if (typeof store?.events?.append !== 'function') return null;
    try {
      return store.events.append({
        kind, ts: iso(at), cardId: cardId ?? null, agent: agent ?? null, model: model ?? null,
        actor: actor ?? (agent ? 'agent' : 'system'), rulesVersion: '1', payload,
      });
    } catch {
      return null;
    }
  };

  /** Замер, открытый для агента: из него берём карточку и модель для событий потока. */
  const activeMeasurementOf = (agent) => (agent && typeof store.measurements.activeFor === 'function'
    ? store.measurements.activeFor(agent)
    : null);

  const modelOfSession = (sessionId, event) => {
    const header = event?.data?.header ?? null;
    const model = header?.config?.model ?? header?.model ?? event?.data?.model;
    if (typeof model === 'string' && model.trim()) modelBySession.set(sessionId, model.trim());
    return modelBySession.get(sessionId) ?? null;
  };

  /** Копия pending-счётчиков сессии (дельты с прошлого сброса; null = «не мерили»). */
  const pendingOf = (sessionId) => {
    let pending = pendingBySession.get(sessionId);
    if (!pending) {
      pending = { tokensIn: null, tokensOut: null, toolCalls: null, retries: null, rounds: null };
      pendingBySession.set(sessionId, pending);
    }
    return pending;
  };

  const emptyPending = () => ({ tokensIn: null, tokensOut: null, toolCalls: null, retries: null, rounds: null });

  /** Прибавка к счётчику сессии (null + n = n; накопление без потери «не мерили»). */
  const addCounter = (sessionId, key, value) => {
    const pending = pendingOf(sessionId);
    pending[key] = (pending[key] ?? 0) + value;
  };

  /** Чекпойнт session_telemetry: сбой журнала не должен ронять приём session-событий. */
  const persistCheckpoint = (sessionId, { measurement, delta, at }) => {
    if (!telemetry?.checkpoint) return null;
    try {
      return telemetry.checkpoint({
        sessionId,
        agent: agentBySession.get(sessionId) ?? null,
        cardId: measurement?.cardId ?? null,
        measurementId: measurement?.id ?? null,
        model: modelBySession.get(sessionId) ?? measurement?.model ?? null,
        lastSeq: lastSeqBySession.get(sessionId) ?? null,
        delta,
        at: iso(at),
      });
    } catch {
      return null;
    }
  };

  /**
   * Сброс накопленных счётчиков в замер (сразу по событию, не дожидаясь конца сессии).
   * Без открытого замера счётчики остаются в pending и уйдут при следующей попытке.
   */
  const flushCounters = (sessionId, at = now()) => {
    const pending = pendingBySession.get(sessionId);
    if (!pending) return null;
    const hasDelta = Object.values(pending).some((value) => value !== null);
    if (!hasDelta) return null;
    const agent = agentBySession.get(sessionId) ?? null;
    const measurement = activeMeasurementOf(agent);
    if (!measurement || typeof store.measurements.mergeSession !== 'function') return null;
    const delta = { ...pending };
    const merged = store.measurements.mergeSession(measurement.id, {
      stages: [],
      stagesSource: null,
      tokensIn: delta.tokensIn,
      tokensOut: delta.tokensOut,
      toolCalls: delta.toolCalls,
      retries: delta.retries,
      rounds: delta.rounds,
    });
    pendingBySession.set(sessionId, emptyPending());
    persistCheckpoint(sessionId, { measurement, delta, at });
    return merged;
  };

  /**
   * Сброс этапов закрытого окна событий (шаг/ход завершён): projectSessionTrace по
   * накопленному окну, сумма секунд едет в замер. Неизменённое окно очищается.
   */
  const flushStages = (sessionId, at = now()) => {
    const list = eventsBySession.get(sessionId) ?? [];
    if (!list.length) return null;
    const agent = agentBySession.get(sessionId) ?? null;
    const measurement = activeMeasurementOf(agent);
    if (!measurement || typeof store.measurements.mergeSession !== 'function') return null;
    const trace = projectSessionTrace(list);
    eventsBySession.delete(sessionId);
    if (!trace.stages.length) return measurement;
    const merged = store.measurements.mergeSession(measurement.id, {
      stages: trace.stages,
      stagesSource: 'hooks',
    });
    persistCheckpoint(sessionId, { measurement, delta: { stages: trace.stages }, at });
    return merged;
  };

  /** Полный контрольный замер сессии: счётчики + закрытые этапы. */
  const flushSession = (sessionId, at = now()) => {
    const counters = flushCounters(sessionId, at);
    const stages = flushStages(sessionId, at);
    return stages ?? counters;
  };

  /** Восстановление привязки session -> agent/модель/seq из session_telemetry (после рестарта). */
  const restoreMapping = (sessionId) => {
    if (agentBySession.has(sessionId)) return;
    if (!telemetry?.get) return;
    try {
      const row = telemetry.get(sessionId);
      if (!row) return;
      if (row.agent) agentBySession.set(sessionId, row.agent);
      if (row.model) modelBySession.set(sessionId, row.model);
      if (Number.isInteger(row.lastSeq)) lastSeqBySession.set(sessionId, row.lastSeq);
    } catch {
      /* журнал недоступен - приём событий важнее */
    }
  };

  /** Повтор события с тем же seq не считается второй раз. */
  const acceptSeq = (sessionId, event) => {
    const seq = Number.isInteger(event?.seq) ? event.seq : null;
    if (seq === null) return true;
    const prev = lastSeqBySession.get(sessionId);
    if (prev !== undefined && seq <= prev) return false;
    lastSeqBySession.set(sessionId, seq);
    return true;
  };

  /**
   * Прямой счёт фактов события в счётчики сессии; этапы копятся окном до закрытия
   * шага/хода (projectSessionTrace). Семантика «не мерили ≠ 0» как у projectSessionTrace:
   * tokens - только при usage, rounds - только при turn/start; toolCalls/retries - 0
   * у сессии с событиями.
   */
  const countSessionEvent = (sessionId, event) => {
    const data = event.data ?? {};
    if (!hadEvents.has(sessionId)) {
      hadEvents.add(sessionId);
      const pending = pendingOf(sessionId);
      if (pending.toolCalls === null) pending.toolCalls = 0;
      if (pending.retries === null) pending.retries = 0;
    }
    let counted = false;
    if (event.type === 'assistant/message') {
      const usage = data.usage;
      if (usage && typeof usage === 'object') {
        const input = numberOrNull(usage.inputTokens);
        const output = numberOrNull(usage.outputTokens);
        if (input !== null || output !== null) {
          addCounter(sessionId, 'tokensIn', input ?? 0);
          addCounter(sessionId, 'tokensOut', output ?? 0);
          counted = true;
        }
      }
    } else if (event.type === 'tool/ptc-dispatch') {
      ptcSeen.add(sessionId);
      addCounter(sessionId, 'toolCalls', 1);
      counted = true;
    } else if (event.type === 'tool/result' && !ptcSeen.has(sessionId)) {
      addCounter(sessionId, 'toolCalls', 1);
      counted = true;
    } else if (event.type === 'llm/retry') {
      addCounter(sessionId, 'retries', 1);
      counted = true;
    } else if (event.type === 'turn/start') {
      addCounter(sessionId, 'rounds', 1);
      counted = true;
    }
    if (event.type === 'step/end' || event.type === 'turn/end') {
      const at = Number.isFinite(event.time) ? new Date(event.time) : now();
      flushSession(sessionId, at);
    } else if (counted) {
      flushCounters(sessionId, Number.isFinite(event.time) ? new Date(event.time) : now());
    }
  };

  /**
   * Реальные продюсеры из session-событий потока:
   *  - llm/retry -> provider_error (и следующий assistant/message -> provider_recovered);
   *  - завершённый shell-вызов с тестами -> test_run (passed/failed/время/команда).
   */
  const observeSessionEvent = (sessionId, event, list) => {
    const data = event.data ?? {};
    if (event.type === 'request/header') {
      modelOfSession(sessionId, event);
      return;
    }
    const agent = agentBySession.get(sessionId) ?? null;
    const measurement = activeMeasurementOf(agent);
    const cardId = measurement?.cardId ?? null;
    const model = modelOfSession(sessionId, event) ?? measurement?.model ?? null;
    if (event.type === 'llm/retry') {
      const failure = data.failure ?? {};
      const cls = classifyProviderError({ status: failure.status, code: failure.code, message: failure.message });
      const retries = Number.isInteger(data.retry) && data.retry > 0 ? data.retry : 1;
      const modelName = String(model ?? '').trim()
        || (typeof data.provider === 'string' && data.provider.trim() ? data.provider.trim() : 'unknown');
      const at = Number.isFinite(event.time) ? event.time : now();
      pendingProvider.set(sessionId, { cls, model: modelName, retries, at });
      appendSessionEvent('provider_error', {
        agent, cardId, model: modelName, payload: { cls, model: modelName, retries }, at,
      });
      return;
    }
    if (event.type === 'assistant/message') {
      const pending = pendingProvider.get(sessionId);
      if (pending) {
        const atMs = Number.isFinite(event.time) ? event.time : Date.parse(iso(now()));
        const startedMs = pending.at instanceof Date ? pending.at.getTime() : Number(pending.at);
        const durationSec = Number.isFinite(startedMs) && atMs >= startedMs ? Math.round((atMs - startedMs) / 1000) : 0;
        appendSessionEvent('provider_recovered', {
          agent, cardId, model: pending.model,
          payload: { cls: pending.cls, model: pending.model, retries: pending.retries, durationSec },
          at: Number.isFinite(event.time) ? event.time : now(),
        });
        pendingProvider.delete(sessionId);
      }
      return;
    }
    let tool = null;
    if (event.type === 'tool/ptc-dispatch') {
      const id = data.subCallId ?? data.callId;
      const started = id
        ? list.find((item) => item?.type === 'tool/ptc-dispatch-start'
          && String(item.data?.subCallId ?? item.data?.callId) === String(id))
        : null;
      tool = {
        name: data.name ?? started?.data?.name,
        args: data.arguments ?? started?.data?.arguments,
        content: data.content,
        isError: data.isError === true,
        durationMs: started && Number.isFinite(started.time) && Number.isFinite(event.time)
          ? event.time - started.time : null,
      };
    } else if (event.type === 'tool/result') {
      const id = data.message?.toolCallId ?? data.toolCallId ?? data.callId;
      const started = id
        ? list.find((item) => item?.type === 'tool/call'
          && String(item.data?.callId ?? item.data?.id) === String(id))
        : null;
      tool = {
        name: started?.data?.name,
        args: started?.data?.arguments,
        content: data.message?.content ?? data.content,
        isError: data.error !== undefined || data.message?.isError === true,
        durationMs: started && Number.isFinite(started.time) && Number.isFinite(event.time)
          ? event.time - started.time : null,
      };
    }
    if (!tool) return;
    const run = testRunFromTool(tool);
    if (!run) return;
    appendSessionEvent('test_run', {
      agent, cardId, model, payload: run.payload, at: Number.isFinite(event.time) ? event.time : now(),
    });
  };

  const onSessionEvent = (session, event) => {
    if (!event || typeof event.type !== 'string') return;
    const sessionId = sessionIdOf(session);
    if (event.type === 'subagent/catalog') {
      const data = event.data ?? {};
      if (data.childId && typeof data.name === 'string' && data.name.trim()) {
        const childId = String(data.childId);
        const name = data.name.trim();
        agentBySession.set(childId, name);
        try {
          telemetry?.mapSession?.({ sessionId: childId, agent: name, at: iso(now()) });
        } catch { /* чекпойнт не должен ронять каталог */ }
      }
      return;
    }
    if (!sessionId) return;
    // k5970: после рестарта плагина привязка session -> agent восстанавливается из
    // session_telemetry, даже если subagent/catalog пришёл до перезапуска.
    restoreMapping(sessionId);
    const isChild = session?.header?.origin === 'subagent'
      || Boolean(session?.header?.parentSession)
      || agentBySession.has(sessionId);
    if (!isChild) return;
    if (!acceptSeq(sessionId, event)) return;
    // k5935: сбои/успехи реальных запросов субагента обновляют доступность модели пула.
    try {
      const agentName = agentBySession.get(sessionId) ?? null;
      const model = agentName && typeof store.agents?.get === 'function' ? (store.agents.get(agentName)?.model ?? null) : null;
      if (model && store?.modelAvailability) {
        if (event.type === 'llm/retry' && event.data?.failure) {
          recordProviderFailure({
            store, model, error: event.data.failure, now: now(), source: 'auto',
            evidence: { agent: agentName, sessionId, event: 'llm/retry' },
          });
        } else if (event.type === 'turn/end') {
          const reason = event.data?.reason ?? null;
          if (reason?.kind === 'error' && reason.error) {
            recordProviderFailure({
              store, model, error: reason.error, now: now(), source: 'auto',
              evidence: { agent: agentName, sessionId, event: 'turn/end' },
            });
          } else if (reason && reason.kind !== 'error' && reason.kind !== 'aborted') {
            recordProviderSuccess({
              store, model, now: now(), source: 'auto',
              evidence: { agent: agentName, sessionId, event: 'turn/end' },
            });
          }
        } else if (event.type === 'assistant/message') {
          recordProviderSuccess({
            store, model, now: now(), source: 'auto',
            evidence: { agent: agentName, sessionId, event: 'assistant/message' },
          });
        }
      }
    } catch { /* учёт доступности не должен ронять сбор этапов замера */ }
    const list = eventsBySession.get(sessionId) ?? [];
    list.push(event);
    eventsBySession.set(sessionId, list);
    observeSessionEvent(sessionId, event, list);
    countSessionEvent(sessionId, event);
  };

  /**
   * Пауза сессии субагента: сегмент замера закрывается, итоги сессии (этапы, счётчики)
   * переносятся в замер, но САМ замер остаётся открытым - работа по карточке не кончилась.
   * Следующий старт агента откроет новый сегмент того же замера.
   */
  const pauseSession = (sessionId, at = now()) => {
    const id = String(sessionId ?? '');
    if (!id) return null;
    restoreMapping(id);
    const agent = agentBySession.get(id);
    if (!agent) return null;
    const measurement = store.measurements.activeFor(agent);
    if (!measurement) return null;
    // k5970: факты уже частично слиты по ходу работы; доливаем остаток окна/счётчиков,
    // затем закрываем сегмент. Повторного merge полного трейса нет - дублей нет.
    flushSession(id, at);
    const paused = typeof store.measurements.get === 'function'
      ? store.measurements.get(measurement.id)
      : measurement;
    const closed = typeof store.measurements.closeSegment === 'function'
      ? store.measurements.closeSegment(measurement.id, iso(at))
      : paused;
    eventsBySession.delete(id);
    modelBySession.delete(id);
    pendingProvider.delete(id);
    pendingBySession.delete(id);
    return closed;
  };

  const onSubagentEnd = (info, at = now()) => pauseSession(info?.id ?? info?.sessionId, at);
  const onSessionDisposed = (session, at = now()) => pauseSession(sessionIdOf(session), at);

  return Object.freeze({ onSessionEvent, onSubagentEnd, onSessionDisposed, pauseSession, agentBySession });
}
