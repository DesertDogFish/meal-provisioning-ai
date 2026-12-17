/**
 * k4687: событие двигает карточку через движок флоу и store.
 *
 * applyEvent - единственная точка записи перехода: состояние флоу восстанавливается
 * из журнала flow_transition, решение принимает движок (nextState/needsOwner), а запись
 * идёт одной транзакцией - колонка карточки, пара column_leave/column_enter и flow_transition.
 *
 * Почему пара колонок пишется здесь, а не store.events.columnMove: columnMove открывает
 * свою транзакцию, а withTransaction не поддерживает вложенность («cannot start a
 * transaction within a transaction», db.mjs). Контракт columnMove сохранён: общий ts у пары
 * и payload { from, to, reason }.
 */
import { FAIL_EVENT, needsOwner, nextState } from './flow-engine/engine.mjs';
import { PRESET_NAMES, preset } from './flow-engine/presets.mjs';

/** Решения на owner-этапе: вперёд / назад (провал) / пометка blocked. */
export const DECISIONS = Object.freeze(['accept', 'return', 'block']);
/** Вид события журнала, в котором живёт история флоу карточки. */
export const FLOW_EVENT = 'flow_transition';
/** Пресет по умолчанию: type карточки не назвал пресет (старые метки tech/bug/user). */
export const DEFAULT_PRESET = 'standard';

const JOURNAL_LIMIT = 1000;
const COLUMN_LEAVE = 'column_leave';
const COLUMN_ENTER = 'column_enter';

const initialState = (flow) => ({ stage: flow.start, history: [], blocked: false });

/**
 * Флоу карточки: её type - имя пресета (lite/standard/full), неизвестный тип - standard.
 * Маппинг старых меток доски на пресеты - вопрос интеграции, а не ядра.
 */
export function flowForCard(card) {
  const type = card?.type;
  return preset(PRESET_NAMES.includes(type) ? type : DEFAULT_PRESET);
}

/**
 * Одно решение поверх состояния, без записи: accept (или решения нет) - вперёд по событию,
 * return - провал проверок (onFail решает: назад по history или blocked), block - пометка blocked.
 */
export function advance(flow, state, { event, decision } = {}) {
  if (decision === 'block') return { ...state, blocked: true };
  if (decision === 'return') return nextState(flow, state, FAIL_EVENT);
  return nextState(flow, state, event);
}

/** Состояние из журнала: события идут от новых к старым, проигрываются от start в обратном порядке. */
function restoreState(flow, journalDesc) {
  return [...journalDesc]
    .reverse()
    .reduce((state, record) => advance(flow, state, record.payload ?? {}), initialState(flow));
}

/** Последнее событие - это же действие? Тогда повтор не двигает карточку второй раз. */
function isRepeat(last, event, decision, stage) {
  if (!last?.payload || last.payload.to !== stage) return false;
  return (last.payload.event ?? null) === (event ?? null)
    && (last.payload.decision ?? null) === (decision ?? null);
}

/** Опечатка в имени события: движок такое состояние не двигает, а мы говорим об этом явно. */
function unknownEventReason(flow, state, event, decision) {
  if (event == null || event === FAIL_EVENT || decision === 'return' || decision === 'block') return null;
  const transitions = flow.stages[state.stage]?.transitions ?? {};
  if (Object.hasOwn(transitions, event)) return null;
  return `неизвестное событие «${event}» на этапе «${state.stage}»`;
}

/** Запись перехода одной транзакцией: колонка карточки + пара колонок + flow_transition. */
function persistTransition(store, { cardId, actor, fromColumn, toColumn, reason, fromStage, toStage, event, decision }) {
  store.transaction(() => {
    if (toColumn !== fromColumn) {
      store.cards.move(cardId, toColumn);
      const ts = new Date().toISOString();
      const payload = { from: fromColumn, to: toColumn, reason };
      store.events.append({ kind: COLUMN_LEAVE, ts, cardId, agent: actor ?? null, payload });
      store.events.append({ kind: COLUMN_ENTER, ts, cardId, agent: actor ?? null, payload });
    }
    store.events.append({
      kind: FLOW_EVENT,
      cardId,
      agent: actor ?? null,
      payload: {
        from: fromStage,
        to: toStage,
        event: event ?? null,
        decision: decision ?? null,
        actor: actor ?? null,
      },
    });
  });
}

/**
 * Применить событие флоу к карточке.
 *
 * owner-этап без decision ничего не меняет и возвращает `{ ok: false, state }`.
 * Переход пишется в store одной транзакцией и только один раз: повтор того же
 * события с тем же решением идемпотентен (`moved: false`).
 *
 * @param {{store: object, cardId: string, event?: string, decision?: 'accept'|'return'|'block', actor?: string}} params
 * @returns {{ok: true, moved: boolean, state: object, reason?: string, from?: string, to?: string,
 *   column?: {from: string, to: string}} | {ok: false, reason: string, state: object|null}}
 */
export function applyEvent({ store, cardId, event, decision, actor } = {}) {
  if (!store) throw new TypeError('applyEvent.store: хранилище обязательно');
  if (typeof cardId !== 'string' || !cardId.trim()) throw new TypeError('applyEvent.cardId: непустая строка обязательна');
  if (decision != null && !DECISIONS.includes(decision)) {
    throw new TypeError(`applyEvent.decision: неизвестное решение «${decision}» (есть: ${DECISIONS.join(', ')})`);
  }

  const card = store.cards.get(cardId);
  if (!card) return { ok: false, reason: `карточка «${cardId}» не найдена`, state: null };

  const flow = flowForCard(card);
  const journal = store.events.list({ cardId, kind: FLOW_EVENT, limit: JOURNAL_LIMIT });
  const state = restoreState(flow, journal);
  if (isRepeat(journal[0], event, decision, state.stage)) {
    return { ok: true, moved: false, reason: 'событие уже применено', state };
  }
  if (needsOwner(flow, state) && decision == null) {
    return { ok: false, reason: 'нужно решение оркестратора', state };
  }
  const unknown = unknownEventReason(flow, state, event, decision);
  if (unknown) return { ok: false, reason: unknown, state };

  const next = advance(flow, state, { event, decision });
  if (next.stage === state.stage && next.blocked === state.blocked) {
    return { ok: true, moved: false, reason: 'переход не найден', state };
  }

  const fromColumn = card.columnId;
  const toColumn = next.stage === state.stage ? fromColumn : (flow.stages[next.stage]?.column ?? fromColumn);
  const reason = `флоу: ${state.stage} → ${next.stage}${event ? ` (${event})` : ''}`;
  persistTransition(store, {
    cardId, actor, fromColumn, toColumn, reason,
    fromStage: state.stage, toStage: next.stage, event, decision,
  });
  return { ok: true, moved: true, state: next, from: state.stage, to: next.stage, column: { from: fromColumn, to: toColumn } };
}
