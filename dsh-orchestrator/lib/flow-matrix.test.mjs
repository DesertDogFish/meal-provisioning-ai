// k6036: матрица флоу карточек - типы x пресеты x события x состояния.
//
// Каждый кейс - на своём store в памяти: доска, типы и настройки не общие между тестами.
// Проверяем инварианты, а не только счастливый путь:
//  - из любой колонки этапа карточка доходит до Done, колонка всегда совпадает с этапом;
//  - чужое событие не двигает и ничего не пишет, блок - боковой статус, повтор не двоит;
//  - ручной режим, пауза (подвешенный замер), возврат в Triage, повтор и карточка с детьми
//    не ломают реплей и не оставляют карточку в чужом этапе.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { PRESET_NAMES } from './flow-engine/presets.mjs';
import { applyEvent, flowForCard, manualMove, restoreState } from './flow-runner.mjs';
import { openStore } from './store/index.mjs';
import { createFlowTools } from './tools/flow.mjs';

const CARD = 'k6036';
const CHILD = 'k6037';
const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done', 'archive'];
// Тип карточки -> пресет: матрица перебирает пресеты одним и тем же типом 'flow'.
const TYPES = (preset) => [
  { name: 'flow', color: '#111111', preset, testing: true, needsImages: false },
  { name: 'short', color: '#111111', preset: 'lite', testing: false, needsImages: false },
  { name: 'plain', color: '#111111', preset: 'standard', testing: false, needsImages: false },
];

let store;

function openFlowStore({ preset = 'standard', manualMode = false } = {}) {
  const opened = openStore({ file: ':memory:' });
  COLUMNS.forEach((id, position) => opened.columns.save({ id, title: id, position }));
  opened.settings.set('flow.types', TYPES(preset));
  if (manualMode) opened.settings.set('flow.manualMode', true);
  opened.cards.create({ id: CARD, columnId: 'todo', title: 'Матрица флоу', type: 'flow' });
  return opened;
}

beforeEach(() => { store = openFlowStore(); });
afterEach(() => { store?.close(); store = null; });

const tools = (actor = 'lead') => createFlowTools({
  store, actor, ...(actor === 'agent' ? { agent: 'coder-x' } : {}),
});
const journal = (id = CARD) => store.events.list({ cardId: id, kind: 'flow_transition', limit: 1000 });
const flowOf = (id = CARD) => flowForCard(store.cards.get(id), store.settings.all());
const stateOf = (id = CARD) => restoreState(flowOf(id), journal(id), store.cards.get(id));
const count = (kind, id = CARD) => store.events.list({ cardId: id, ...(kind ? { kind } : {}) }).length;

const FORWARD = ['start', 'submit', 'approve', 'pass', 'accept', 'complete'];
/** Первое событие, которое ведёт этап вперёд: явное из таблицы или default-ветка. */
function forwardEvent(flow, state) {
  const transitions = flow.stages[state.stage]?.transitions ?? {};
  const named = FORWARD.find((name) => transitions[name] && transitions[name] !== state.stage);
  if (named) return named;
  return Object.entries(transitions)
    .find(([name, target]) => !['default', 'block', 'return'].includes(name) && target !== state.stage)?.[0] ?? null;
}

/** Вперёд по текущему этапу: на owner-этапе решение даёт lead. Возвращает шаг ответа. */
function stepForward(cardTools = tools()) {
  const flow = flowOf();
  const state = stateOf();
  const event = forwardEvent(flow, state);
  assert.ok(event, 'тупик: на этапе ' + state.stage + ' нет события вперёд');
  const decision = flow.stages[state.stage].attention === 'owner' ? true : undefined;
  const result = cardTools.flowEvent({ card: CARD, event, ...(decision === undefined ? {} : { decision }) });
  assert.equal(result.ok, true, 'отказ ' + state.stage + ' по событию ' + event + ': ' + result.reason);
  return { event, decision, result, flow, state };
}

/** Провести карточку до Done, проверяя колонку на каждом шаге. */
function driveToDone(cardTools = tools(), id = CARD) {
  const steps = [];
  for (let guard = 0; guard < 12; guard++) {
    const flow = flowOf(id);
    const state = stateOf(id);
    if (flow.stages[state.stage]?.final) return steps;
    const event = forwardEvent(flow, state);
    assert.ok(event, 'тупик: на этапе ' + state.stage + ' нет события вперёд');
    const decision = flow.stages[state.stage].attention === 'owner' ? true : undefined;
    const result = cardTools.flowEvent({ card: id, event, ...(decision === undefined ? {} : { decision }) });
    assert.equal(result.ok, true, 'отказ ' + state.stage + ' по событию ' + event + ': ' + result.reason);
    assert.equal(store.cards.get(id).columnId, flow.stages[result.to].column, 'колонка карточки = колонке этапа');
    steps.push(result);
  }
  assert.fail('флоу не дошёл до Done');
}

describe('матрица пресетов: lite/quick/standard/full', () => {
  for (const preset of PRESET_NAMES) {
    it(preset + ' доходит до Done и завершает карточку', () => {
      store.close();
      store = openFlowStore({ preset });
      const steps = driveToDone();

      assert.ok(steps.length >= 2, 'в цикле есть переходы');
      assert.equal(store.cards.get(CARD).columnId, 'done');
      assert.equal(store.cards.get(CARD).status, 'done');
      assert.notEqual(store.cards.get(CARD).doneAt, null);
      assert.equal(count('done'), 1, 'закрытие записано ровно один раз');
      const after = tools().flowEvent({ card: CARD, event: 'accept' });
      assert.equal(after.ok, false, 'финальный этап не двигается');
    });
  }
});

describe('матрица событий на каждом этапе', () => {
  for (const preset of PRESET_NAMES) {
    it(preset + ': чужое событие не двигает, block - боковой статус, повтор не двоит', () => {
      store.close();
      store = openFlowStore({ preset });
      const cardTools = tools();
      for (let guard = 0; guard < 10; guard++) {
        const flow = flowOf();
        const state = stateOf();
        if (flow.stages[state.stage]?.final) break;

        const before = count();
        const bogus = cardTools.flowEvent({ card: CARD, event: 'nonsense' });
        assert.equal(bogus.ok, false, state.stage + ': чужое событие отказано');
        assert.match(bogus.reason, /UNKNOWN_EVENT/);
        assert.equal(count(), before, state.stage + ': отказ ничего не пишет');

        const blocked = cardTools.flowEvent({ card: CARD, event: 'block', reason: 'матрица' });
        assert.equal(blocked.blocked, true);
        assert.equal(stateOf().stage, state.stage, 'block не двигает этап');
        assert.equal(store.cards.get(CARD).status, 'blocked');

        const { event, decision, result } = stepForward(cardTools);
        assert.equal(store.cards.get(CARD).blockedReason, null, 'переход снимает пометку block');

        const afterFlow = flowOf();
        const afterState = stateOf();
        if (!Object.hasOwn(afterFlow.stages[afterState.stage]?.transitions ?? {}, event)) {
          const written = count();
          const repeat = cardTools.flowEvent({ card: CARD, event, ...(decision === undefined ? {} : { decision }) });
          assert.equal(repeat.ok, true, 'повтор идемпотентен');
          assert.equal(repeat.to, result.to);
          assert.equal(count(), written, 'повтор не пишет события');
        }
      }
      driveToDone(cardTools);
    });
  }
});

describe('состояния флоу', () => {
  it('ручной режим: owner-этап требует решение, агент не решает, block агенту доступен', () => {
    store.close();
    store = openFlowStore({ preset: 'standard', manualMode: true });
    const lead = tools();
    lead.flowEvent({ card: CARD, event: 'start' }); // todo auto -> coding owner

    const noDecision = lead.flowEvent({ card: CARD, event: 'submit' });
    assert.equal(noDecision.ok, false);
    assert.match(noDecision.reason, /DECISION_REQUIRED/);
    const moved = lead.flowEvent({ card: CARD, event: 'submit', decision: true });
    assert.equal(moved.to, 'review');

    const agent = tools('agent');
    const denied = agent.flowEvent({ card: CARD, event: 'approve', decision: true });
    assert.match(denied.reason, /DECISION_FORBIDDEN/);
    const blocked = agent.flowEvent({ card: CARD, event: 'block', reason: 'нужен вход' });
    assert.equal(blocked.blocked, true, 'block - боковой статус, не решение этапа');
  });

  it('пауза: подвешенный замер закрывается при уходе из In Progress, статус не остаётся suspended', () => {
    const cardTools = tools();
    cardTools.flowEvent({ card: CARD, event: 'start' });
    store.cards.update(CARD, { status: 'suspended', statusReason: 'manual', currentAgent: 'coder-x', currentModel: 'sub/x' });
    const measurement = store.measurements.add({ cardId: CARD, agent: 'coder-x', startTs: '2026-12-20T00:00:00.000Z' });
    store.measurements.closeSegment(measurement.id, '2026-12-20T00:05:00.000Z'); // пауза: сегмент закрыт, замер открыт

    const result = cardTools.flowEvent({ card: CARD, event: 'submit' });

    assert.equal(result.ok, true, result.reason);
    assert.notEqual(store.cards.get(CARD).status, 'suspended');
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0, 'паузный замер закрыт');
  });

  it('возврат в Triage: припаркованная карточка не продолжает старый флоу', () => {
    const cardTools = tools();
    cardTools.flowEvent({ card: CARD, event: 'start' });
    manualMove({ store, cardId: CARD, toColumn: 'triage', actor: 'user', reason: 'декомпозиция' });

    for (const event of ['submit', 'start', 'accept']) {
      const result = cardTools.flowEvent({ card: CARD, event });
      assert.equal(result.ok, false, event + ' на Triage отказано');
      assert.match(result.reason, /вне флоу/);
      assert.equal(store.cards.get(CARD).columnId, 'triage', event + ' не вытащил карточку из Triage');
    }
    // обратно в этап - и флоу снова работает
    manualMove({ store, cardId: CARD, toColumn: 'todo', actor: 'user' });
    assert.equal(cardTools.flowEvent({ card: CARD, event: 'start' }).to, 'coding');
  });

  it('повтор перехода: смена типа на ходу не оставляет карточку в чужом этапе', () => {
    store.close();
    store = openFlowStore({ preset: 'full' });
    const cardTools = tools();
    cardTools.flowEvent({ card: CARD, event: 'start' });
    cardTools.flowEvent({ card: CARD, event: 'submit' }); // review
    cardTools.flowEvent({ card: CARD, event: 'approve' }); // testing
    cardTools.flowEvent({ card: CARD, event: 'return' }); // coding
    store.cards.update(CARD, { type: 'plain' }); // standard: у события approve другая ветка

    assert.equal(stateOf().stage, 'coding', 'реплей верит фактической колонке, а не старому журналу');
    const result = cardTools.flowEvent({ card: CARD, event: 'submit' });
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.to, 'review');
  });

  it('карточка с детьми: флоу родителя не трогает детей, ребёнок идёт своим флоу', () => {
    store.cards.create({ id: CHILD, columnId: 'todo', title: 'Ребёнок', type: 'short', parentId: CARD, orderNo: 1 });
    driveToDone();

    assert.equal(store.cards.get(CHILD).columnId, 'todo');
    assert.notEqual(store.cards.get(CHILD).status, 'done');
    const childDone = driveToDone(tools(), CHILD);
    assert.ok(childDone.length >= 1);
    assert.equal(store.cards.get(CHILD).status, 'done');
  });

  it('manual_move: этап берётся из целевой колонки, а не из прежней истории', () => {
    const cardTools = tools();
    cardTools.flowEvent({ card: CARD, event: 'start' }); // coding
    manualMove({ store, cardId: CARD, toColumn: 'review', actor: 'user' });

    assert.equal(stateOf().stage, 'review');
    const result = cardTools.flowEvent({ card: CARD, event: 'approve' });
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.to, 'done');
  });

  it('overridePrev: пишется user/lead один раз, агенту запрещён', () => {
    const lead = tools();
    const overrides = () => count('manual_override');
    lead.flowEvent({ card: CARD, event: 'start' });

    const repeated = lead.flowEvent({ card: CARD, event: 'start', overridePrev: true });
    assert.equal(repeated.ok, true);
    assert.equal(overrides(), 1, 'override записан для повтора перехода');
    lead.flowEvent({ card: CARD, event: 'start', overridePrev: true });
    assert.equal(overrides(), 1, 'повтор с overridePrev не дублирует запись');

    const agent = tools('agent');
    const forbidden = agent.flowEvent({ card: CARD, event: 'submit', overridePrev: true });
    assert.match(forbidden.reason, /MANUAL_OVERRIDE_FORBIDDEN/);
    const onBlock = lead.flowEvent({ card: CARD, event: 'block', overridePrev: true });
    assert.match(onBlock.reason, /INVALID_ARGUMENT/);
  });
});

describe('регрессии матрицы (k6036)', () => {
  it('block: новая причина обновляет пометку, та же причина идемпотентна', () => {
    const cardTools = tools();
    cardTools.flowEvent({ card: CARD, event: 'start' });
    const first = cardTools.flowEvent({ card: CARD, event: 'block', reason: 'жду решения' });
    const second = cardTools.flowEvent({ card: CARD, event: 'block', reason: 'другая причина' });

    assert.equal(second.ok, true);
    assert.equal(second.reason, 'другая причина', 'ответ не врёт старой причиной');
    assert.equal(store.cards.get(CARD).blockedReason, 'другая причина');
    assert.equal(count('status_change'), 2, 'каждая причина - своё событие');
    cardTools.flowEvent({ card: CARD, event: 'block', reason: 'другая причина' });
    assert.equal(count('status_change'), 2, 'повтор той же причины не пишет третье');
    assert.equal(first.eventId < second.eventId, true);
  });

  it('block у applyEvent: новая причина тоже не теряется', () => {
    applyEvent({ store, cardId: CARD, actor: 'lead', event: 'start' });
    applyEvent({ store, cardId: CARD, actor: 'lead', event: 'block', reason: 'первая' });
    applyEvent({ store, cardId: CARD, actor: 'lead', event: 'block', reason: 'вторая' });

    assert.equal(store.cards.get(CARD).blockedReason, 'вторая');
    assert.equal(count('status_change'), 2);
  });

  it('receipt: перенос сервисом без flow-события не глушит следующий переход', () => {
    const cardTools = tools();
    const first = cardTools.flowEvent({ card: CARD, event: 'start' });
    assert.equal(first.to, 'coding');
    store.cards.move(CARD, 'todo'); // board_rollback: In Progress без замера возвращает карточку

    const second = cardTools.flowEvent({ card: CARD, event: 'start' });

    assert.equal(second.ok, true);
    assert.equal(store.cards.get(CARD).columnId, 'in_progress', 'переход реально выполнен, а не отдан из receipt');
    assert.equal(count('flow_transition'), 2);
    const repeat = cardTools.flowEvent({ card: CARD, event: 'start' });
    assert.equal(repeat.ok, true);
    assert.equal(count('flow_transition'), 2, 'настоящий повтор после этого по-прежнему идемпотентен');
  });
});