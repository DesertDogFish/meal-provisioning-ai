/**
 * flow_event: событие флоу карточки поверх store.
 *
 * Слой не пишет SQL: состояние этапа восстанавливается реплеем flow_transition
 * (flow-runner.restoreState), переход берётся из таблицы пресета (flow-engine.nextState),
 * проверки этапа исполняет flow-runner.evaluateChecks. Мутация - одна транзакция receipt
 * (store.receipts): колонка карточки, status, пара column_leave/column_enter и
 * flow_transition с actor/agent/rulesVersion. Ключ receipt - flow_event, card, event,
 * decision и idemKey (id последнего перехода, receiptIdemKey): повтор после ответа не пишет
 * второй переход, а новый переход делает ключ новым.
 *
 * Ответ: {ok:true, from, to, eventId} | {ok:true, blocked:true, moved:false, state, reason,
 * eventId, checks} | {ok:false, reason, state, checks:[{id,ok,detail}]}.
 * reason начинается с кода ошибки (ERROR_CODES), state - этап флоу или null.
 *
 * block (k5991) - не переход этапа, а боковой статус: status=blocked + blockedReason
 * (reason аргумента или 'block'), событие status_change, этап и колонка не меняются.
 * Следующий успешный переход снимает пометку (status waiting, blockedReason null).
 *
 * Отчёты потоков (App K): stage_report пишет событие stage и этап открытого замера
 * агента, review_verdict / test_verdict - события вердиктов. Вердикт потока -
 * approve|block, в журнал идёт канон O.2: review approve|reject, test ok|fail
 * (по ним flow-runner считает review-approve и tests-pass).
 */
import { FAIL_EVENT, RETURN_EVENT, needsOwner, nextState } from '../flow-engine/engine.mjs';
import {
  ACTORS, FLOW_EVENT, STATUS_EVENT, evaluateChecks, flowForCard, parkedReason, receiptIdemKey, restoreState,
  slotReleasePatch,
} from '../flow-runner.mjs';
import { cleanupCardWorktrees, closeCardMeasurements } from '../services/flow-launch.mjs';
import { appendManualOverride, canOverridePrev, hasPrevOverride } from '../services/manual-override.mjs';

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  UNKNOWN_EVENT: 'UNKNOWN_EVENT',
  DECISION_REQUIRED: 'DECISION_REQUIRED',
  DECISION_FORBIDDEN: 'DECISION_FORBIDDEN',
  CHECKS_FAILED: 'CHECKS_FAILED',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  MANUAL_OVERRIDE_FORBIDDEN: 'MANUAL_OVERRIDE_FORBIDDEN',
});

/** Акторы, которым разрешено решение: оркестратор и владелец (manual_override на auto). */
export const DECIDER_ACTORS = Object.freeze(['user', 'lead']);
export const RULES_VERSION = '1';
/** Этапы замера (§14): те же имена, что у agent-timer (scripts/lib/stages.mjs) - чужое имя не мерится. */
export const STAGE_NAMES = Object.freeze([
  'bootstrap', 'study', 'data', 'implement', 'tests', 'gates', 'interactive', 'report', 'blocked', 'other',
]);
/** Потолок длительности этапа - сутки (§10.4: 0 < sec ≤ 86400). */
export const MAX_STAGE_SEC = 86400;
/** Вердикты потока: approve - принято, block - возврат автору. */
export const VERDICTS = Object.freeze(['approve', 'block']);
/** Канон O.2 вердиктов: поток говорит approve|block, журнал хранит значения контракта. */
const EVENT_VERDICT = Object.freeze({
  review_verdict: Object.freeze({ approve: 'approve', block: 'reject' }),
  test_verdict: Object.freeze({ approve: 'ok', block: 'fail' }),
});

const RECEIPT_TOOL = 'flow_event';
const JOURNAL_LIMIT = 1000;

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Отказ контракта: reason начинается с кода, state - этап (или null), checks - проверки этапа. */
const refusal = (code, message, state = null, checks = []) => ({
  ok: false,
  reason: code + ': ' + message,
  state,
  checks,
});

/**
 * Инструменты флоу над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system',
 *   agent?: string|null, rulesVersion?: string, root?: string|null}} params
 *   store - результат openStore; actor - кто вызывает (колонка events.actor);
 *   agent - имя агента-исполнителя (колонка events.agent); rulesVersion - версия правил;
 *   root - корень репозитория для сноса worktree/lease при переходе в финальный этап (k5904).
 */
export function createFlowTools({
  store, actor = 'lead', agent = null, rulesVersion = RULES_VERSION, root = null,
} = {}) {
  if (!store || typeof store.cards?.get !== 'function' || typeof store.events?.append !== 'function'
    || typeof store.receipts?.once !== 'function' || typeof store.settings?.all !== 'function') {
    throw new TypeError('createFlowTools.store: нужен открытый store (openStore)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createFlowTools.actor: один из ' + ACTORS.join(', '));
  if (typeof rulesVersion !== 'string' || !rulesVersion.trim()) {
    throw new TypeError('createFlowTools.rulesVersion: непустая строка обязательна');
  }
  if (agent !== null && !isFilled(agent)) throw new TypeError('createFlowTools.agent: непустая строка или null');
  if (actor === 'agent' && agent === null) {
    throw new TypeError('createFlowTools.agent: для actor=agent имя агента обязательно');
  }
  if (root !== null && (typeof root !== 'string' || !root.trim())) {
    throw new TypeError('createFlowTools.root: непустая строка или null');
  }

  const journalOf = (cardId) => store.events.list({ cardId, kind: FLOW_EVENT, limit: JOURNAL_LIMIT });

  /** Имя события, которое реально применяется: decision false - возврат (return) или провал (fail). */
  const resolvedEvent = (stage, event, decision) => {
    if (decision !== false) return event;
    return Object.hasOwn(stage?.transitions ?? {}, RETURN_EVENT) ? RETURN_EVENT : FAIL_EVENT;
  };

  /** Повтор уже записанного перехода: тот же этап, событие и решение - отдаём прежний результат. */
  const repeatResult = (last, event, decision, stage) => {
    const payload = last?.payload;
    if (!payload || payload.to !== stage) return null;
    if ((payload.event ?? null) !== event || (payload.decision ?? null) !== (decision ?? null)) return null;
    return { ok: true, from: payload.from, to: payload.to, eventId: last.id };
  };

  /** Права на decision: owner требует решения, auto его запрещает кроме manual_override user|lead. */
  const decisionRefusal = (stage, owner, decision, checks) => {
    const canDecide = DECIDER_ACTORS.includes(actor);
    if (owner && decision === undefined) {
      return refusal(ERROR_CODES.DECISION_REQUIRED,
        'нужно решение оркестратора: decision true принимает, false возвращает', stage, checks);
    }
    if (decision === undefined || canDecide) return null;
    if (owner) {
      return refusal(ERROR_CODES.DECISION_FORBIDDEN,
        'owner-этап «' + stage + '» решает оркестратор или владелец, не «' + actor + '»', stage, checks);
    }
    return refusal(ERROR_CODES.DECISION_FORBIDDEN,
      'на auto-этапе «' + stage + '» decision - только manual_override актора user|lead', stage, checks);
  };

  /** k5891/k5907: карточка в Done не держит открытый замер (слот пула свободен). */
  const closeOpenMeasurements = (cardId, ts) => {
    if (!store.measurements?.list || !store.measurements?.finish) return;
    for (const measurement of store.measurements.list({ cardId, open: true })) {
      store.measurements.finish(measurement.id, { finishTs: ts });
    }
  };

  /** Мутация перехода одной транзакцией receipt: карточка, журнал колонок, flow_transition и manual_override. */
  const persist = ({ card, flow, from, to, event, decision, overridePrev = false }) => {
    const ts = new Date().toISOString();
    const fromColumn = card.columnId;
    const toColumn = flow.stages[to].column;
    if (toColumn !== card.columnId) {
      store.cards.move(card.id, toColumn);
      store.events.columnMove({
        cardId: card.id, from: card.columnId, to: toColumn,
        reason: 'флоу: ' + from + ' → ' + to, actor, agent, rulesVersion, ts,
      });
    }
    const final = Boolean(flow.stages[to].final);
    // k6019: уход из In Progress освобождает слот пула так же, как card_move (k6005).
    const release = final ? null : slotReleasePatch(store, fromColumn, toColumn);
    if (final) {
      closeCardMeasurements(store, card.id, ts);
      store.cards.update(card.id, {
        status: 'done', statusReason: null, blockedReason: null, doneAt: ts, currentAgent: null, currentModel: null,
      });
      closeOpenMeasurements(card.id, ts);
    } else if (release) {
      store.cards.update(card.id, release);
      closeCardMeasurements(store, card.id, ts);
    } else {
      store.cards.update(card.id, { status: 'waiting', statusReason: null, blockedReason: null });
    }
    const record = store.events.append({
      kind: FLOW_EVENT,
      ts,
      cardId: card.id,
      actor,
      agent,
      rulesVersion,
      payload: { from, to, event, decision: decision ?? null, actor, preset: flow.id },
    });
    if (final) {
      store.events.append({
        kind: 'done', ts, cardId: card.id, actor, agent, rulesVersion, payload: {},
      });
    }
    if (release && card.status !== release.status) {
      store.events.append({
        kind: STATUS_EVENT, ts, cardId: card.id, actor, agent, rulesVersion,
        payload: { from: card.status, to: release.status, reason: null },
      });
    }
    // k6004: override после column_enter - spawn учитывает его до следующего входа в колонку.
    if (overridePrev) {
      appendManualOverride({
        store, cardId: card.id, from: fromColumn, to: toColumn, actor, agent, rulesVersion, ts,
      });
    }
    return { ok: true, from, to, eventId: record.id };
  };

  /**
   * k6004: повтор уже применённого перехода с overridePrev. Сам переход не дублируется,
   * а manual_override пишется, если после входа в колонку его ещё нет.
   */
  const recordRepeatedOverride = ({ card, flow, transition }) => {
    const lastEnter = store.events.list({ cardId: card.id, kind: 'column_enter', limit: 1 })[0] ?? null;
    if (hasPrevOverride(store, card.id, { afterEventId: lastEnter?.id ?? 0 })) return;
    const payload = transition?.payload ?? {};
    const from = flow.stages[payload.from]?.column ?? card.columnId;
    const to = flow.stages[payload.to]?.column ?? card.columnId;
    store.transaction(() => {
      appendManualOverride({ store, cardId: card.id, from, to, actor, agent, rulesVersion });
    });
  };

  /**
   * k5991: block - боковой статус (status=blocked + причина), а не переход этапа:
   * этап и колонка те же, пишется status_change, а не flow_transition. Повтор
   * идемпотентен receipt-ом по последнему переходу (O.7), как у перехода.
   */
  const persistBlock = ({ card, state, reason, checks, idemKey }) => {
    const ts = new Date().toISOString();
    return store.receipts.once({
      tool: RECEIPT_TOOL,
      // Причина - часть намерения: повтор с той же причиной идемпотентен, новая причина
      // должна обновить пометку, а не вернуть сохранённый результат старого вызова.
      args: { cardId: card.id, event: 'block', decision: null, reason },
      actor,
      idemKey: String(idemKey ?? ''),
      execute: () => {
        store.cards.update(card.id, { status: 'blocked', statusReason: 'manual', blockedReason: reason });
        const record = store.events.append({
          kind: STATUS_EVENT,
          ts,
          cardId: card.id,
          actor,
          agent,
          rulesVersion,
          payload: { from: card.status, to: 'blocked', reason: 'manual' },
        });
        return {
          ok: true, blocked: true, moved: false, state: state.stage, reason, checks, eventId: record.id,
        };
      },
    }).receipt.result;
  };

  /**
   * Событие флоу: card - id карточки, event - имя из transitions этапа (block - боковой
   * статус), decision - решение на owner-этапе (true - вперёд, false - назад),
   * reason - причина блокировки, overridePrev - ручной override ожидания prev (k6004):
   * пишет manual_override {from,to,what} актором user/lead, не отменяя проверки этапа.
   */
  const flowEvent = ({ card, event, decision, reason, overridePrev } = {}) => {
    if (!isFilled(card)) return refusal(ERROR_CODES.INVALID_ARGUMENT, 'card: непустая строка обязательна');
    if (!isFilled(event)) return refusal(ERROR_CODES.INVALID_ARGUMENT, 'event: непустая строка обязательна');
    if (decision !== undefined && typeof decision !== 'boolean') {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'decision: true или false');
    }
    if (overridePrev !== undefined && typeof overridePrev !== 'boolean') {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'overridePrev: true или false');
    }
    if (overridePrev === true && !canOverridePrev(actor)) {
      return refusal(ERROR_CODES.MANUAL_OVERRIDE_FORBIDDEN, 'overridePrev: только актор user|lead, не «' + actor + '»');
    }
    if (reason !== undefined && !isFilled(reason)) {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'reason: непустая строка или без поля');
    }
    if (reason !== undefined && event !== 'block') {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'reason: только для события block');
    }
    const cardRow = store.cards.get(card);
    if (!cardRow) return refusal(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + card + '» не найдена');
    const settings = store.settings.all();
    const flow = flowForCard(cardRow, settings);
    const journal = journalOf(card);
    const state = restoreState(flow, journal, cardRow);
    const idemKey = receiptIdemKey(journal, state);
    const parked = parkedReason(flow, cardRow);
    if (parked) return refusal(ERROR_CODES.INVALID_ARGUMENT, parked, state.stage);
    const stage = flow.stages[state.stage];
    // k5991: block - не переход: status=blocked применяется на любом незавершённом этапе,
    // в том числе owner, без decision (O.3, §9.5). Ключ block в transitions документационный.
    if (event === 'block') {
      if (overridePrev === true) {
        return refusal(ERROR_CODES.INVALID_ARGUMENT, 'overridePrev: только для перехода, не для block', state.stage);
      }
      if (stage?.final) {
        return refusal(ERROR_CODES.INVALID_ARGUMENT, 'карточка завершена: block не применим', state.stage);
      }
      const checks = evaluateChecks({ store, card: cardRow, flow, state, settings });
      return persistBlock({
        card: cardRow,
        state,
        reason: isFilled(reason) ? reason.trim() : 'block',
        checks,
        idemKey,
      });
    }
    const resolved = resolvedEvent(stage, event, decision);
    // k5907: повтор того же события идемпотентен только если оно уже не описано на текущем
    // этапе; иначе одно и то же имя (accept) ведёт coding → review → done.
    const repeated = repeatResult(journal[0], resolved, decision, state.stage);
    if (repeated && !Object.hasOwn(stage?.transitions ?? {}, resolved)) {
      if (overridePrev === true) recordRepeatedOverride({ card: cardRow, flow, transition: journal[0] });
      return repeated;
    }
    if (resolved !== FAIL_EVENT && !Object.hasOwn(stage?.transitions ?? {}, resolved)) {
      return refusal(ERROR_CODES.UNKNOWN_EVENT,
        'событие «' + resolved + '» не описано на этапе «' + state.stage + '»', state.stage);
    }
    const checks = evaluateChecks({ store, card: cardRow, flow, state, settings });
    const owner = needsOwner(flow, state);
    const refused = decisionRefusal(state.stage, owner, decision, checks);
    if (refused) return refused;
    const forward = decision !== false && resolved !== RETURN_EVENT;
    const override = decision !== undefined && DECIDER_ACTORS.includes(actor);
    if (!owner && !override && forward) {
      const failed = checks.filter((check) => !check.ok);
      if (failed.length) {
        return refusal(ERROR_CODES.CHECKS_FAILED,
          'не пройдены проверки этапа «' + state.stage + '»: ' + failed.map((check) => check.id).join(', '),
          state.stage, checks);
      }
    }
    const next = nextState(flow, state, resolved);
    if (next.stage === state.stage) {
      return refusal(ERROR_CODES.INVALID_ARGUMENT,
        'событие «' + resolved + '» не меняет этап «' + state.stage + '»', state.stage, checks);
    }
    const result = store.receipts.once({
      tool: RECEIPT_TOOL,
      args: { cardId: card, event, decision: decision ?? null },
      actor,
      idemKey,
      execute: () => persist({
        card: cardRow, flow, from: state.stage, to: next.stage, event: resolved, decision, overridePrev: overridePrev === true,
      }),
    }).receipt.result;
    // k5904: финальный этап - карточка в Done; worktree/lease снимает сервис после коммита
    // транзакции (ошибка сноса не откатывает переход, пишется worktree_cleanup_failed).
    if (result?.ok && root && flow.stages[result.to]?.final) {
      try {
        cleanupCardWorktrees({ store, root, cardId: card, agent: cardRow.currentAgent ?? null, actor });
      } catch { /* снос не должен откатывать переход */ }
    }
    return result;
  };

  /** Имя агента-исполнителя обязательно: отчёт пишет агент своего потока, а не безымянный. */
  const agentRefusal = () => (isFilled(agent)
    ? null
    : refusal(ERROR_CODES.INVALID_ARGUMENT, 'agent: имя агента обязательно (отчёт пишет агент потока)'));

  /**
   * Автор вердикта (k5948). Субагент пишет от своего agent из контекста сессии -
   * подменить имя аргументом нельзя. Lead/user без агента-исполнителя называют
   * автора явно (agent или reviewer) либо получают роль вызывающего: оркестратор = lead.
   */
  const verdictAuthor = (requestedAgent, reviewer) => {
    const explicit = [];
    if (requestedAgent !== undefined) {
      if (!isFilled(requestedAgent)) {
        return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'agent: непустая строка или без поля') };
      }
      explicit.push(requestedAgent.trim());
    }
    if (reviewer !== undefined) {
      if (!isFilled(reviewer)) {
        return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'reviewer: непустая строка или без поля') };
      }
      explicit.push(reviewer.trim());
    }
    if (explicit.length === 2 && explicit[0] !== explicit[1]) {
      return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'agent и reviewer называют разных авторов вердикта') };
    }
    const named = explicit[0] ?? null;
    if (isFilled(agent)) {
      if (named !== null && named !== agent) {
        return {
          error: refusal(ERROR_CODES.INVALID_ARGUMENT,
            'agent «' + named + '» не совпадает с агентом контекста «' + agent + '»'),
        };
      }
      return { name: agent };
    }
    if (named !== null) return { name: named };
    if (actor === 'lead' || actor === 'user') return { name: actor };
    return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'agent: имя агента обязательно (отчёт пишет агент потока)') };
  };

  /**
   * Повтор вердикта тем же автором по тому же срезу: card + commitRef + verdict + agent.
   * Другой ревьюер - отдельная запись; повтор того же вызова не плодит дублей.
   */
  const existingVerdict = (kind, cardId, canonical, commitRef, verdictAgent) => store.events
    .list({ cardId, kind, limit: JOURNAL_LIMIT })
    .find((event) => event.agent === verdictAgent
      && event.payload?.verdict === canonical
      && (event.payload?.commitRef ?? null) === (commitRef ?? null)) ?? null;

  /** review_return, записанный следом за вердиктом: для идемпотентного повтора block. */
  const returnEventIdOf = (verdictEvent, canonical, expectedRemarks) => store.events
    .list({ cardId: verdictEvent.cardId, kind: 'review_return', afterId: verdictEvent.id })
    .find((event) => event.agent === verdictEvent.agent
      && event.payload?.verdict === canonical
      && event.payload?.remarksCount === expectedRemarks)?.id ?? null;

  /**
   * Длительность этапа: sec или timestamps {start, end} (ISO-8601) - ровно один источник.
   * timestamps дают ещё и маркер старта (at) и время события (end).
   */
  const stageDuration = (sec, timestamps) => {
    if (sec !== undefined && timestamps !== undefined) {
      return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'sec и timestamps вместе: нужен ровно один источник длительности') };
    }
    if (sec !== undefined) {
      if (!Number.isInteger(sec) || sec < 1 || sec > MAX_STAGE_SEC) {
        return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'sec: целое 1..' + MAX_STAGE_SEC) };
      }
      return { sec, at: null, ts: null };
    }
    if (timestamps !== undefined) {
      if (!isPlainObject(timestamps)) {
        return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'timestamps: объект {start, end} с ISO-датами') };
      }
      const start = Date.parse(timestamps.start);
      const end = Date.parse(timestamps.end);
      if (!Number.isFinite(start) || !Number.isFinite(end)) {
        return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'timestamps.start/end: ISO-даты обязательны') };
      }
      const sec = Math.round((end - start) / 1000);
      if (sec < 1 || sec > MAX_STAGE_SEC) {
        return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'timestamps: длительность ' + sec + ' с вне 1..' + MAX_STAGE_SEC) };
      }
      return { sec, at: new Date(start).toISOString(), ts: new Date(end).toISOString() };
    }
    return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'sec или timestamps: длительность этапа обязательна') };
  };

  /** Аргументы stage_report: имена и ровно один источник длительности. */
  const stageArgs = ({ card, stage, sec, timestamps, summary } = {}) => {
    if (!isFilled(card)) return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'card: непустая строка обязательна') };
    if (!isFilled(stage)) return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'stage: непустая строка обязательна') };
    if (!STAGE_NAMES.includes(stage)) {
      return {
        error: refusal(ERROR_CODES.INVALID_ARGUMENT,
          'stage «' + stage + '» чужой: допустимые ' + STAGE_NAMES.join(', ')),
      };
    }
    if (summary !== undefined && !isFilled(summary)) {
      return { error: refusal(ERROR_CODES.INVALID_ARGUMENT, 'summary: непустая строка или без поля') };
    }
    const duration = stageDuration(sec, timestamps);
    return duration.error ? duration : { duration };
  };

  /**
   * Отчёт этапа: stage - имя этапа замера, sec или timestamps - длительность,
   * summary - что сделано. Пишет событие stage и, если у агента открыт замер,
   * этап в его stages (без открытого замера событие остаётся, measured=false).
   */
  const stageReport = (args = {}) => {
    const { card, stage, summary } = args;
    const checked = stageArgs(args);
    if (checked.error) return checked.error;
    const { duration } = checked;
    const cardRow = store.cards.get(card);
    if (!cardRow) return refusal(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + card + '» не найдена');
    const noAgent = agentRefusal();
    if (noAgent) return noAgent;
    const ts = duration.ts ?? new Date().toISOString();
    return store.transaction(() => {
      const measurement = store.measurements.activeFor(agent);
      const record = store.events.append({
        kind: 'stage',
        ts,
        cardId: cardRow.id,
        agent,
        actor,
        rulesVersion,
        payload: {
          stage,
          sec: duration.sec,
          ...(duration.at ? { at: duration.at } : {}),
          ...(summary ? { summary } : {}),
        },
      });
      if (measurement) {
        store.measurements.appendStage(measurement.id, {
          name: stage,
          sec: duration.sec,
          ts,
          ...(duration.at ? { startedAt: duration.at } : {}),
          ...(summary ? { summary } : {}),
        });
      }
      return { ok: true, eventId: record.id, stage, sec: duration.sec, measured: Boolean(measurement) };
    });
  };

  /**
   * Вердикт потока: verdict approve|block, numbers - числа проверки, notes - пояснение.
   * commitRef берётся у карточки (срез, к которому относится вердикт). Пишет
   * событие kind с каноническим значением вердикта O.2.
   */
  const verdictReport = (kind, {
    card, verdict, numbers, remarksCount, notes, agent: requestedAgent, reviewer,
  } = {}) => {
    if (!isFilled(card)) return refusal(ERROR_CODES.INVALID_ARGUMENT, 'card: непустая строка обязательна');
    if (!isFilled(verdict)) return refusal(ERROR_CODES.INVALID_ARGUMENT, 'verdict: approve|block обязателен');
    if (!VERDICTS.includes(verdict)) {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'verdict «' + verdict + '» неизвестен: approve|block');
    }
    if (numbers !== undefined && !isPlainObject(numbers)) {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'numbers: объект чисел или без поля');
    }
    if (remarksCount !== undefined && (!Number.isInteger(remarksCount) || remarksCount < 0)) {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'remarksCount: целое число ≥ 0 или без поля');
    }
    if (notes !== undefined && !isFilled(notes)) {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'notes: непустая строка или без поля');
    }
    const cardRow = store.cards.get(card);
    if (!cardRow) return refusal(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + card + '» не найдена');
    const author = verdictAuthor(requestedAgent, reviewer);
    if (author.error) return author.error;
    const verdictAgent = author.name;
    const canonical = EVENT_VERDICT[kind][verdict];
    // k5887: commitRef - поле вердикта. Поле карточки заполняется не всегда, поэтому
    // источник тот же, к которому вердикт относится: последний сданный срез (ready_for_accept).
    const commitRef = isFilled(cardRow.commitRef)
      ? cardRow.commitRef
      : store.events.list({ cardId: cardRow.id, kind: 'ready_for_accept', limit: 1 })
        .map((event) => event.payload?.commitRef)
        .find(isFilled) ?? null;
    // Число замечаний возврата: из аргумента или numbers.remarksCount; иначе 0.
    const derived = isPlainObject(numbers) && Number.isInteger(numbers.remarksCount) && numbers.remarksCount >= 0
      ? numbers.remarksCount
      : 0;
    const returnRemarks = remarksCount ?? derived;
    return store.transaction(() => {
      // k5948: повтор того же вердикта по тому же срезу не пишет второе событие -
      // отдаём прежний eventId (как повтор flow_event), guard/панель видят одну запись.
      const existing = existingVerdict(kind, cardRow.id, canonical, commitRef, verdictAgent);
      if (existing) {
        const returnEventId = kind === 'review_verdict' && canonical === 'reject'
          ? returnEventIdOf(existing, canonical, returnRemarks)
          : null;
        return {
          ok: true, eventId: existing.id, kind, verdict: canonical,
          ...(returnEventId === null ? {} : { returnEventId }),
        };
      }
      const record = store.events.append({
        kind,
        cardId: cardRow.id,
        agent: verdictAgent,
        actor,
        rulesVersion,
        payload: {
          verdict: canonical,
          ...(commitRef ? { commitRef } : {}),
          ...(numbers !== undefined ? { numbers } : {}),
          ...(remarksCount !== undefined ? { remarksCount } : {}),
          ...(notes !== undefined ? { notes } : {}),
        },
      });
      // k5911: возврат с ревью пишет review_return (явное событие для rework_rate/signals).
      let returnRecord = null;
      if (kind === 'review_verdict' && canonical === 'reject') {
        returnRecord = store.events.append({
          kind: 'review_return',
          cardId: cardRow.id,
          agent: verdictAgent,
          actor,
          rulesVersion,
          payload: { verdict: canonical, remarksCount: returnRemarks },
        });
      }
      return {
        ok: true, eventId: record.id, kind, verdict: canonical,
        ...(returnRecord ? { returnEventId: returnRecord.id } : {}),
      };
    });
  };

  const reviewVerdict = (args = {}) => verdictReport('review_verdict', args);
  const testVerdict = (args = {}) => verdictReport('test_verdict', args);

  return Object.freeze({ flowEvent, stageReport, reviewVerdict, testVerdict });
}
