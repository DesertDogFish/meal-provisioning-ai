/**
 * flow_event: событие флоу карточки поверх store.
 *
 * Слой не пишет SQL: состояние этапа восстанавливается реплеем flow_transition
 * (flow-runner.restoreState), переход берётся из таблицы пресета (flow-engine.nextState),
 * проверки этапа исполняет flow-runner.evaluateChecks. Мутация - одна транзакция receipt
 * (store.receipts): колонка карточки, status, пара column_leave/column_enter и
 * flow_transition с actor/agent/rulesVersion. Ключ receipt - flow_event, card, event,
 * decision и id последнего перехода (O.7): повтор после ответа не пишет второй переход,
 * а новый переход делает ключ новым.
 *
 * Ответ: {ok:true, from, to, eventId} | {ok:false, reason, state, checks:[{id,ok,detail}]}.
 * reason начинается с кода ошибки (ERROR_CODES), state - этап флоу или null.
 */
import { FAIL_EVENT, RETURN_EVENT, needsOwner, nextState } from '../flow-engine/engine.mjs';
import {
  ACTORS, FLOW_EVENT, evaluateChecks, flowForCard, restoreState,
} from '../flow-runner.mjs';

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  UNKNOWN_EVENT: 'UNKNOWN_EVENT',
  DECISION_REQUIRED: 'DECISION_REQUIRED',
  DECISION_FORBIDDEN: 'DECISION_FORBIDDEN',
  CHECKS_FAILED: 'CHECKS_FAILED',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
});

/** Акторы, которым разрешено решение: оркестратор и владелец (manual_override на auto). */
export const DECIDER_ACTORS = Object.freeze(['user', 'lead']);
export const RULES_VERSION = '1';

const RECEIPT_TOOL = 'flow_event';
const JOURNAL_LIMIT = 1000;

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;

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
 *   agent?: string|null, rulesVersion?: string}} params
 *   store - результат openStore; actor - кто вызывает (колонка events.actor);
 *   agent - имя агента-исполнителя (колонка events.agent); rulesVersion - версия правил.
 */
export function createFlowTools({ store, actor = 'lead', agent = null, rulesVersion = RULES_VERSION } = {}) {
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

  /** Мутация перехода одной транзакцией receipt: карточка, журнал колонок и flow_transition. */
  const persist = ({ card, flow, from, to, event, decision }) => {
    const ts = new Date().toISOString();
    const toColumn = flow.stages[to].column;
    if (toColumn !== card.columnId) {
      store.cards.move(card.id, toColumn);
      store.events.columnMove({
        cardId: card.id, from: card.columnId, to: toColumn,
        reason: 'флоу: ' + from + ' → ' + to, actor, agent, rulesVersion, ts,
      });
    }
    if (flow.stages[to].final) {
      store.cards.update(card.id, { status: 'done', statusReason: null, blockedReason: null, doneAt: ts });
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
      payload: { from, to, event, decision: decision ?? null, actor },
    });
    return { ok: true, from, to, eventId: record.id };
  };

  /**
   * Событие флоу: card - id карточки, event - имя из transitions этапа,
   * decision - решение на owner-этапе (true - вперёд, false - назад).
   */
  const flowEvent = ({ card, event, decision } = {}) => {
    if (!isFilled(card)) return refusal(ERROR_CODES.INVALID_ARGUMENT, 'card: непустая строка обязательна');
    if (!isFilled(event)) return refusal(ERROR_CODES.INVALID_ARGUMENT, 'event: непустая строка обязательна');
    if (decision !== undefined && typeof decision !== 'boolean') {
      return refusal(ERROR_CODES.INVALID_ARGUMENT, 'decision: true или false');
    }
    const cardRow = store.cards.get(card);
    if (!cardRow) return refusal(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + card + '» не найдена');
    const settings = store.settings.all();
    const flow = flowForCard(cardRow, settings);
    const journal = journalOf(card);
    const state = restoreState(flow, journal, cardRow);
    const stage = flow.stages[state.stage];
    const resolved = resolvedEvent(stage, event, decision);
    const repeated = repeatResult(journal[0], resolved, decision, state.stage);
    if (repeated) return repeated;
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
    return store.receipts.once({
      tool: RECEIPT_TOOL,
      args: { cardId: card, event, decision: decision ?? null },
      actor,
      idemKey: String(journal[0]?.id ?? 0),
      execute: () => persist({
        card: cardRow, flow, from: state.stage, to: next.stage, event: resolved, decision,
      }),
    }).receipt.result;
  };

  return Object.freeze({ flowEvent });
}
