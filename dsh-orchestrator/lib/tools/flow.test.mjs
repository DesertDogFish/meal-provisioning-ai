// flow_event: инструмент флоу поверх store - переход, решение, повтор, отказы.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { ERROR_CODES, MAX_STAGE_SEC, createFlowTools } from './flow.mjs';
import { FLOW_EVENT } from '../flow-runner.mjs';
import { openStore } from '../store/index.mjs';

const CARD = 'k6000';
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let tools;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Событие флоу', type: 'process' });
  tools = createFlowTools({ store, actor: 'lead' });
});

afterEach(() => {
  store?.close();
  store = null;
  dir = null;
});

const card = () => store.cards.get(CARD);
const transitions = () => store.events.list({ cardId: CARD, kind: FLOW_EVENT });
const code = (result) => String(result.reason).split(':')[0];

describe('flow_event: auto-этап', () => {
  it('двигает карточку по пресету и пишет flow_transition', () => {
    const result = tools.flowEvent({ card: CARD, event: 'start' });

    assert.equal(result.ok, true);
    assert.equal(result.from, 'todo');
    assert.equal(result.to, 'coding');
    assert.ok(Number.isInteger(result.eventId));
    assert.equal(card().columnId, 'in_progress');
    const transition = transitions()[0];
    assert.equal(transition.id, result.eventId);
    assert.deepEqual(transition.payload, { from: 'todo', to: 'coding', event: 'start', decision: null, actor: 'lead', preset: 'standard' });
  });

  it('k6000: bug-карточка идёт quick и закрывается без review, preset в событиях', () => {
    store.cards.create({ id: 'k6001', columnId: 'todo', title: 'мелкий баг', type: 'bug' });

    tools.flowEvent({ card: 'k6001', event: 'start' });
    const done = tools.flowEvent({ card: 'k6001', event: 'accept' });

    assert.equal(done.to, 'done');
    assert.equal(store.cards.get('k6001').columnId, 'done');
    const written = store.events.list({ cardId: 'k6001', kind: FLOW_EVENT });
    assert.deepEqual(written.map((event) => event.payload.preset), ['quick', 'quick']);
    assert.equal(written.some((event) => event.payload.to === 'review'), false);
  });

  it('пишет actor/agent/rulesVersion в flow_transition', () => {
    const agentTools = createFlowTools({ store, actor: 'agent', agent: 'coder-1', rulesVersion: '7' });

    agentTools.flowEvent({ card: CARD, event: 'start' });

    const transition = transitions()[0];
    assert.equal(transition.actor, 'agent');
    assert.equal(transition.agent, 'coder-1');
    assert.equal(transition.rulesVersion, '7');
  });

  it('k5907: переход по факту идёт без обязательных артефактов проверок', () => {
    tools.flowEvent({ card: CARD, event: 'start' });

    const result = tools.flowEvent({ card: CARD, event: 'submit' });

    assert.equal(result.ok, true);
    assert.equal(result.from, 'coding');
    assert.equal(result.to, 'review');
    assert.equal(card().columnId, 'review');
    assert.equal(store.events.list({ cardId: CARD, kind: 'ready_for_accept' }).length, 0);
  });

  it('k5907: полный цикл Todo→In Progress→Review→Done через flow_event с событиями', () => {
    const started = tools.flowEvent({ card: CARD, event: 'start' });
    const review = tools.flowEvent({ card: CARD, event: 'accept' });
    const done = tools.flowEvent({ card: CARD, event: 'accept' });

    assert.deepEqual([started.to, review.to, done.to], ['coding', 'review', 'done']);
    assert.equal(card().columnId, 'done');
    assert.equal(card().status, 'done');
    assert.notEqual(card().doneAt, null);
    // Каждый переход оставил пару column_leave/column_enter и flow_transition.
    assert.equal(store.events.list({ cardId: CARD, kind: 'column_enter' }).length, 3);
    assert.equal(store.events.list({ cardId: CARD, kind: 'column_leave' }).length, 3);
    assert.deepEqual(
      transitions().reverse().map((event) => [event.payload.from, event.payload.to, event.payload.event]),
      [['todo', 'coding', 'start'], ['coding', 'review', 'accept'], ['review', 'done', 'accept']],
    );
    // Закрытие зафиксировано событием done и снимает открытый замер.
    assert.equal(store.events.list({ cardId: CARD, kind: 'done' }).length, 1);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
  });
});

describe('k6019: уход из In Progress освобождает слот пула', () => {
  const startRunning = () => {
    tools.flowEvent({ card: CARD, event: 'start' }); // coding, in_progress
    store.cards.update(CARD, { status: 'running', currentAgent: 'coder-1', currentModel: 'sub/subq' });
    store.measurements.add({ cardId: CARD, agent: 'coder-1', startTs: '2026-12-20T00:00:00.000Z' });
  };

  it('submit в Review: замер закрыт, агент снят, status_change running → waiting', () => {
    startRunning();

    const result = tools.flowEvent({ card: CARD, event: 'submit' });

    assert.equal(result.to, 'review');
    assert.equal(card().columnId, 'review');
    assert.equal(card().status, 'waiting');
    assert.equal(card().currentAgent, null);
    assert.equal(card().currentModel, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    const change = store.events.list({ cardId: CARD, kind: 'status_change' })[0];
    assert.deepEqual(change.payload, { from: 'running', to: 'waiting', reason: null });
  });

  it('переход в Done не сломан: финальная ветка по-прежнему закрывает замер', () => {
    startRunning();
    tools.flowEvent({ card: CARD, event: 'accept' }); // coding → review
    const done = tools.flowEvent({ card: CARD, event: 'accept' }); // review → done

    assert.equal(done.to, 'done');
    assert.equal(card().status, 'done');
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
  });
});

describe('k5959: полный цикл full-пресета: Todo→coding→review→testing→Done', () => {
  let coder;
  let lead;
  let measurement;
  let testerMeasurement;

  beforeEach(() => {
    store.settings.set('flow.types', [
      { name: 'feat', color: '#111111', preset: 'full', testing: true, needsImages: false },
    ]);
    store.cards.update(CARD, { type: 'feat' });
    coder = createFlowTools({ store, actor: 'agent', agent: 'coder-1' });
    lead = createFlowTools({ store, actor: 'lead' });
    measurement = store.measurements.add({ cardId: CARD, agent: 'coder-1', startTs: '2026-12-20T00:00:00.000Z' });
  });

  const enteredColumns = () => store.events.list({ cardId: CARD, kind: 'column_enter' })
    .reverse().map((event) => event.payload?.to);

  it('все этапы идут штатно: переходы, колонки, стадии замера, Done', () => {
    coder.stageReport({ card: CARD, stage: 'implement', sec: 300, summary: 'код по плану' });
    const started = coder.flowEvent({ card: CARD, event: 'start' });
    const submitted = coder.flowEvent({ card: CARD, event: 'submit' });
    const approved = lead.flowEvent({ card: CARD, event: 'approve' });
    // k6019: уход из In Progress освободил замер кодера - тесты этапа идут своим замером.
    testerMeasurement = store.measurements.add({ cardId: CARD, agent: 'coder-1', startTs: '2026-12-20T00:10:00.000Z' });
    coder.stageReport({ card: CARD, stage: 'tests', sec: 120, summary: 'целевые тесты' });
    const tested = lead.flowEvent({ card: CARD, event: 'pass' });

    assert.deepEqual(
      [started, submitted, approved, tested].map((result) => [result.ok, result.from, result.to]),
      [
        [true, 'todo', 'coding'],
        [true, 'coding', 'review'],
        [true, 'review', 'testing'],
        [true, 'testing', 'done'],
      ],
    );
    assert.deepEqual(enteredColumns(), ['in_progress', 'review', 'testing', 'done']);
    assert.equal(card().columnId, 'done');
    assert.equal(card().status, 'done');
    assert.notEqual(card().doneAt, null);
    // Каждый переход оставил пару column_leave/column_enter и flow_transition.
    assert.equal(store.events.list({ cardId: CARD, kind: 'column_leave' }).length, 4);
    assert.deepEqual(
      transitions().reverse().map((event) => [event.payload.from, event.payload.to, event.payload.event]),
      [
        ['todo', 'coding', 'start'],
        ['coding', 'review', 'submit'],
        ['review', 'testing', 'approve'],
        ['testing', 'done', 'pass'],
      ],
    );
    // Стадии замера записаны по своим замерам, Done закрыл последний и записал событие done.
    assert.deepEqual(store.measurements.get(measurement.id).stages.map((stage) => stage.name), ['implement']);
    assert.deepEqual(store.measurements.get(testerMeasurement.id).stages.map((stage) => stage.name), ['tests']);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    assert.equal(store.events.list({ cardId: CARD, kind: 'done' }).length, 1);
  });

  it('повтор события на финальном этапе идемпотентен', () => {
    coder.flowEvent({ card: CARD, event: 'start' });
    coder.flowEvent({ card: CARD, event: 'submit' });
    lead.flowEvent({ card: CARD, event: 'approve' });
    const done = lead.flowEvent({ card: CARD, event: 'pass' });
    const count = transitions().length;

    const repeated = lead.flowEvent({ card: CARD, event: 'pass' });

    assert.deepEqual(repeated, done);
    assert.equal(transitions().length, count);
  });

  it('возвраты не ломают цикл: review→coding и testing→coding, потом снова до Done', () => {
    coder.flowEvent({ card: CARD, event: 'start' });
    coder.flowEvent({ card: CARD, event: 'submit' });
    const fromReview = lead.flowEvent({ card: CARD, event: 'accept', decision: false });
    assert.deepEqual([fromReview.ok, fromReview.from, fromReview.to], [true, 'review', 'coding']);
    assert.equal(card().columnId, 'in_progress');

    coder.flowEvent({ card: CARD, event: 'submit' });
    lead.flowEvent({ card: CARD, event: 'approve' });
    const fromTesting = lead.flowEvent({ card: CARD, event: 'pass', decision: false });
    assert.deepEqual([fromTesting.ok, fromTesting.from, fromTesting.to], [true, 'testing', 'coding']);
    assert.equal(card().columnId, 'in_progress');

    coder.flowEvent({ card: CARD, event: 'submit' });
    lead.flowEvent({ card: CARD, event: 'approve' });
    assert.equal(lead.flowEvent({ card: CARD, event: 'pass' }).to, 'done');
    assert.equal(card().columnId, 'done');
  });
});

describe('k5990: дефолтный feat ведёт полный цикл с testing и вердиктом тестера', () => {
  it('Todo→coding→review→testing→Done, test_verdict записан на этапе testing', () => {
    store.cards.update(CARD, { type: 'feat' });
    const coder = createFlowTools({ store, actor: 'agent', agent: 'coder-1' });
    const lead = createFlowTools({ store, actor: 'lead' });

    assert.equal(coder.flowEvent({ card: CARD, event: 'start' }).to, 'coding');
    assert.equal(coder.flowEvent({ card: CARD, event: 'submit' }).to, 'review');
    assert.equal(lead.flowEvent({ card: CARD, event: 'approve' }).to, 'testing');
    assert.equal(card().columnId, 'testing');

    const verdict = lead.testVerdict({ card: CARD, verdict: 'approve', numbers: { passed: 5, failed: 0 }, notes: 'целевые тесты' });
    assert.equal(verdict.ok, true);
    assert.equal(verdict.verdict, 'ok');
    const [event] = store.events.list({ cardId: CARD, kind: 'test_verdict' });
    assert.equal(event.payload.verdict, 'ok');
    assert.deepEqual(event.payload.numbers, { passed: 5, failed: 0 });

    const done = lead.flowEvent({ card: CARD, event: 'pass' });
    assert.equal(done.to, 'done');
    assert.equal(card().columnId, 'done');
    assert.equal(card().status, 'done');
  });
});

describe('flow_event: owner-этап', () => {
  beforeEach(() => {
    store.settings.set('flow.manualMode', true);
    tools.flowEvent({ card: CARD, event: 'start' }); // todo остаётся auto
  });

  it('без decision не двигает и возвращает проверки этапа', () => {
    const result = tools.flowEvent({ card: CARD, event: 'accept' });

    assert.equal(result.ok, false);
    assert.equal(code(result), ERROR_CODES.DECISION_REQUIRED);
    assert.equal(result.state, 'coding');
    assert.deepEqual(result.checks, []);
    assert.equal(transitions().length, 1);
  });

  it('агент не решает на owner-этапе', () => {
    const agentTools = createFlowTools({ store, actor: 'agent', agent: 'coder-1' });

    const result = agentTools.flowEvent({ card: CARD, event: 'accept', decision: true });

    assert.equal(result.ok, false);
    assert.equal(code(result), ERROR_CODES.DECISION_FORBIDDEN);
    assert.equal(card().columnId, 'in_progress');
    assert.equal(transitions().length, 1);
  });

  it('оркестратор решает: decision true двигает дальше', () => {
    const result = tools.flowEvent({ card: CARD, event: 'accept', decision: true });

    assert.equal(result.ok, true);
    assert.equal(result.from, 'coding');
    assert.equal(result.to, 'review');
    assert.equal(card().columnId, 'review');
  });
});

describe('flow_event: повтор и отказы', () => {
  it('повтор того же события идемпотентен', () => {
    const first = tools.flowEvent({ card: CARD, event: 'start' });
    const eventsBefore = store.events.list({ cardId: CARD }).length;

    const second = tools.flowEvent({ card: CARD, event: 'start' });

    assert.deepEqual(second, first);
    assert.equal(store.events.list({ cardId: CARD }).length, eventsBefore);
    assert.equal(transitions().length, 1);
  });

  it('неизвестная карточка и событие - отказы с кодом', () => {
    const missing = tools.flowEvent({ card: 'k404', event: 'start' });
    assert.equal(code(missing), ERROR_CODES.CARD_NOT_FOUND);
    assert.equal(missing.state, null);

    const unknown = tools.flowEvent({ card: CARD, event: 'nonsense' });
    assert.equal(code(unknown), ERROR_CODES.UNKNOWN_EVENT);
    assert.equal(unknown.state, 'todo');
  });

  it('неверные аргументы - INVALID_ARGUMENT', () => {
    assert.equal(code(tools.flowEvent({ event: 'start' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(code(tools.flowEvent({ card: CARD, event: 'start', decision: 'yes' })), ERROR_CODES.INVALID_ARGUMENT);
  });

  it('агент не форсирует auto-этап decision-ом', () => {
    const agentTools = createFlowTools({ store, actor: 'agent', agent: 'coder-1' });

    const result = agentTools.flowEvent({ card: CARD, event: 'start', decision: true });

    assert.equal(code(result), ERROR_CODES.DECISION_FORBIDDEN);
    assert.equal(card().columnId, 'todo');
  });
});

describe('k5991: flow_event block - боковой статус, а не переход этапа', () => {
  const statusChanges = () => store.events.list({ cardId: CARD, kind: 'status_change' });

  it('block ставит status=blocked с причиной и пишет status_change вместо перехода', () => {
    tools.flowEvent({ card: CARD, event: 'start' }); // coding, in_progress
    const transitionsBefore = transitions().length;

    const result = tools.flowEvent({ card: CARD, event: 'block', reason: 'ждём решение владельца' });

    assert.equal(result.ok, true);
    assert.equal(result.blocked, true);
    assert.equal(result.moved, false);
    assert.equal(result.state, 'coding');
    assert.equal(result.reason, 'ждём решение владельца');
    assert.ok(Number.isInteger(result.eventId));
    assert.equal(card().columnId, 'in_progress');
    assert.equal(card().status, 'blocked');
    assert.equal(card().statusReason, 'manual');
    assert.equal(card().blockedReason, 'ждём решение владельца');
    assert.equal(transitions().length, transitionsBefore);
    const [change] = statusChanges();
    assert.equal(change.id, result.eventId);
    assert.equal(change.actor, 'lead');
    assert.deepEqual(change.payload, { from: 'waiting', to: 'blocked', reason: 'manual' });
  });

  it('без reason причина по умолчанию - block', () => {
    tools.flowEvent({ card: CARD, event: 'start' });

    tools.flowEvent({ card: CARD, event: 'block' });

    assert.equal(card().blockedReason, 'block');
  });

  it('block работает на owner-этапе без decision и от агента', () => {
    store.settings.set('flow.manualMode', true);
    tools.flowEvent({ card: CARD, event: 'start' }); // coding, owner
    const agentTools = createFlowTools({ store, actor: 'agent', agent: 'coder-1' });

    const result = agentTools.flowEvent({ card: CARD, event: 'block', reason: 'нет доступа' });

    assert.equal(result.ok, true);
    assert.equal(result.blocked, true);
    assert.equal(card().status, 'blocked');
    assert.equal(statusChanges()[0].agent, 'coder-1');
  });

  it('повтор block идемпотентен: один status_change', () => {
    tools.flowEvent({ card: CARD, event: 'start' });

    const first = tools.flowEvent({ card: CARD, event: 'block', reason: 'ждём' });
    const second = tools.flowEvent({ card: CARD, event: 'block', reason: 'ждём' });

    assert.deepEqual(second, first);
    assert.equal(statusChanges().length, 1);
  });

  it('следующий переход разблокирует: status waiting, blockedReason снят', () => {
    tools.flowEvent({ card: CARD, event: 'start' });
    tools.flowEvent({ card: CARD, event: 'block', reason: 'ждём' });

    const accepted = tools.flowEvent({ card: CARD, event: 'accept' });

    assert.equal(accepted.ok, true);
    assert.equal(accepted.to, 'review');
    assert.equal(card().columnId, 'review');
    assert.equal(card().status, 'waiting');
    assert.equal(card().statusReason, null);
    assert.equal(card().blockedReason, null);
  });

  it('пустой reason - INVALID_ARGUMENT без записей', () => {
    const result = tools.flowEvent({ card: CARD, event: 'block', reason: '  ' });

    assert.equal(result.ok, false);
    assert.equal(code(result), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(statusChanges().length, 0);
  });

  it('на финальном этапе block отклоняется', () => {
    tools.flowEvent({ card: CARD, event: 'start' });
    tools.flowEvent({ card: CARD, event: 'accept' });
    tools.flowEvent({ card: CARD, event: 'accept' }); // done

    const result = tools.flowEvent({ card: CARD, event: 'block' });

    assert.equal(result.ok, false);
    assert.equal(code(result), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(card().status, 'done');
    assert.equal(statusChanges().length, 0);
  });
});

describe('stage_report: событие stage и замер', () => {
  let agentTools;
  let measurement;
  beforeEach(() => {
    agentTools = createFlowTools({ store, actor: 'agent', agent: 'coder-1' });
    measurement = store.measurements.add({ cardId: CARD, agent: 'coder-1', startTs: '2026-12-18T10:00:00.000Z' });
  });

  const stages = () => store.events.list({ cardId: CARD, kind: 'stage' });
  const measured = () => store.measurements.get(measurement.id).stages;

  it('пишет событие stage и этап в замер агента', () => {
    const result = agentTools.stageReport({ card: CARD, stage: 'implement', sec: 120, summary: 'правлю flow.mjs' });

    assert.equal(result.ok, true);
    assert.equal(result.measured, true);
    assert.ok(Number.isInteger(result.eventId));
    const [event] = stages();
    assert.equal(event.id, result.eventId);
    assert.equal(event.kind, 'stage');
    assert.equal(event.cardId, CARD);
    assert.equal(event.actor, 'agent');
    assert.equal(event.agent, 'coder-1');
    assert.equal(event.rulesVersion, '1');
    assert.deepEqual(event.payload, { stage: 'implement', sec: 120, summary: 'правлю flow.mjs' });
    assert.equal(measured().length, 1);
    assert.equal(measured()[0].name, 'implement');
    assert.equal(measured()[0].sec, 120);
    assert.equal(measured()[0].summary, 'правлю flow.mjs');
  });

  it('timestamps дают sec, маркер старта и время события', () => {
    const result = agentTools.stageReport({
      card: CARD,
      stage: 'tests',
      timestamps: { start: '2026-12-18T10:00:00.000Z', end: '2026-12-18T10:01:30.000Z' },
    });

    assert.equal(result.ok, true);
    assert.equal(result.sec, 90);
    const [event] = stages();
    assert.equal(event.ts, '2026-12-18T10:01:30.000Z');
    assert.equal(event.payload.at, '2026-12-18T10:00:00.000Z');
    assert.equal(measured()[0].startedAt, '2026-12-18T10:00:00.000Z');
  });

  it('чужой stage - отказ, ничего не пишется', () => {
    const result = agentTools.stageReport({ card: CARD, stage: 'deploy', sec: 60 });

    assert.equal(result.ok, false);
    assert.equal(code(result), ERROR_CODES.INVALID_ARGUMENT);
    assert.match(result.reason, /чужой/);
    assert.equal(stages().length, 0);
    assert.equal(measured().length, 0);
  });

  it('длительность: sec или timestamps, ровно один и в границах', () => {
    const both = agentTools.stageReport({
      card: CARD, stage: 'implement', sec: 60,
      timestamps: { start: '2026-12-18T10:00:00.000Z', end: '2026-12-18T10:01:00.000Z' },
    });
    assert.equal(code(both), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(code(agentTools.stageReport({ card: CARD, stage: 'implement' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(code(agentTools.stageReport({ card: CARD, stage: 'implement', sec: 0 })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(code(agentTools.stageReport({ card: CARD, stage: 'implement', sec: MAX_STAGE_SEC + 1 })), ERROR_CODES.INVALID_ARGUMENT);
    const reversed = agentTools.stageReport({
      card: CARD, stage: 'implement',
      timestamps: { start: '2026-12-18T10:01:00.000Z', end: '2026-12-18T10:00:00.000Z' },
    });
    assert.equal(code(reversed), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(stages().length, 0);
  });

  it('без открытого замера событие пишется, measured=false', () => {
    const other = createFlowTools({ store, actor: 'agent', agent: 'coder-2' });

    const result = other.stageReport({ card: CARD, stage: 'study', sec: 30 });

    assert.equal(result.ok, true);
    assert.equal(result.measured, false);
    assert.equal(stages().length, 1);
    assert.equal(measured().length, 0);
  });

  it('agent без имени - INVALID_ARGUMENT', () => {
    const leadTools = createFlowTools({ store, actor: 'lead' });

    const result = leadTools.stageReport({ card: CARD, stage: 'implement', sec: 60 });

    assert.equal(code(result), ERROR_CODES.INVALID_ARGUMENT);
    assert.match(result.reason, /agent/);
  });

  it('card не найдена - CARD_NOT_FOUND', () => {
    const result = agentTools.stageReport({ card: 'k404', stage: 'implement', sec: 60 });

    assert.equal(code(result), ERROR_CODES.CARD_NOT_FOUND);
    assert.equal(stages().length, 0);
  });
});

describe('вердикты потоков: review_verdict и test_verdict', () => {
  const events = (kind) => store.events.list({ cardId: CARD, kind });

  it('review_verdict approve: событие с актором-агентом, числами и пояснением', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });

    const result = reviewTools.reviewVerdict({
      card: CARD, verdict: 'approve', numbers: { passed: 12, failed: 0 }, notes: 'замечаний нет',
    });

    assert.equal(result.ok, true);
    const [event] = events('review_verdict');
    assert.equal(event.id, result.eventId);
    assert.equal(event.actor, 'agent');
    assert.equal(event.agent, 'review-1');
    assert.deepEqual(event.payload, { verdict: 'approve', numbers: { passed: 12, failed: 0 }, notes: 'замечаний нет' });
  });

  it('block - канон O.2: review reject, test fail', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });
    const testTools = createFlowTools({ store, actor: 'agent', agent: 'tester-1' });

    assert.equal(reviewTools.reviewVerdict({ card: CARD, verdict: 'block', notes: 'P1' }).verdict, 'reject');
    assert.equal(testTools.testVerdict({ card: CARD, verdict: 'block', numbers: { passed: 1, failed: 1 } }).verdict, 'fail');
    assert.equal(events('review_verdict')[0].payload.verdict, 'reject');
    assert.equal(events('test_verdict')[0].payload.verdict, 'fail');
  });

  it('approve у тестов - канон ok', () => {
    const testTools = createFlowTools({ store, actor: 'agent', agent: 'tester-1' });

    const result = testTools.testVerdict({ card: CARD, verdict: 'approve', numbers: { passed: 4, failed: 0 } });

    assert.equal(result.verdict, 'ok');
    assert.equal(events('test_verdict')[0].payload.verdict, 'ok');
  });

  it('неизвестный verdict - INVALID_ARGUMENT', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });

    assert.equal(code(reviewTools.reviewVerdict({ card: CARD, verdict: 'lgtm' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(events('review_verdict').length, 0);
  });

  it('commitRef карточки попадает в событие', () => {
    store.cards.update(CARD, { commitRef: 'abc1234' });
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });

    reviewTools.reviewVerdict({ card: CARD, verdict: 'approve' });

    assert.equal(events('review_verdict')[0].payload.commitRef, 'abc1234');
  });

  it('k5887: numbers и remarksCount остаются в событии, а не теряются', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });

    reviewTools.reviewVerdict({ card: CARD, verdict: 'block', numbers: { passed: 1, failed: 2 }, remarksCount: 2, notes: 'P1' });

    assert.deepEqual(events('review_verdict')[0].payload, {
      verdict: 'reject', numbers: { passed: 1, failed: 2 }, remarksCount: 2, notes: 'P1',
    });
  });

  it('k5887: commitRef последнего сданного среза, если у карточки поле пустое', () => {
    for (const [ts, commitRef] of [['2026-12-19T09:00:00.000Z', 'old0000'], ['2026-12-19T10:00:00.000Z', 'abc1234']]) {
      store.events.append({
        kind: 'ready_for_accept', ts, cardId: CARD, actor: 'agent', agent: 'coder-1',
        payload: { commitRef, numbers: { passed: 3, failed: 0 }, artifacts: ['a.mjs'] },
      });
    }
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });

    reviewTools.reviewVerdict({ card: CARD, verdict: 'approve' });

    assert.equal(events('review_verdict')[0].payload.commitRef, 'abc1234');
  });

  it('k5887: поле карточки важнее последнего ready_for_accept', () => {
    store.events.append({
      kind: 'ready_for_accept', cardId: CARD, actor: 'agent', agent: 'coder-1',
      payload: { commitRef: 'abc1234', numbers: { passed: 3, failed: 0 }, artifacts: ['a.mjs'] },
    });
    store.cards.update(CARD, { commitRef: 'def5678' });
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });

    reviewTools.reviewVerdict({ card: CARD, verdict: 'approve' });

    assert.equal(events('review_verdict')[0].payload.commitRef, 'def5678');
  });

  it('k5948: lead ставит вердикт штатно - роль оркестратора или явный agent/reviewer', () => {
    const leadTools = createFlowTools({ store, actor: 'lead' });

    const result = leadTools.reviewVerdict({ card: CARD, verdict: 'approve', notes: 'ок' });

    assert.equal(result.ok, true);
    assert.equal(result.kind, 'review_verdict');
    const [event] = events('review_verdict');
    assert.equal(event.id, result.eventId);
    assert.equal(event.actor, 'lead');
    assert.equal(event.agent, 'lead');
    assert.equal(store.reviews.approved(CARD), true);
    assert.deepEqual(store.reviews.list({ card: CARD }).map((row) => [row.reviewer, row.verdict]), [['lead', 'approve']]);

    const named = leadTools.reviewVerdict({ card: CARD, verdict: 'block', reviewer: 'lead-qa', remarksCount: 1 });
    assert.equal(named.ok, true);
    assert.equal(events('review_verdict')[0].agent, 'lead-qa');
    assert.equal(events('review_verdict')[0].payload.verdict, 'reject');

    const tested = leadTools.testVerdict({ card: CARD, verdict: 'approve', agent: 'lead-qa' });
    assert.equal(tested.ok, true);
    assert.equal(events('test_verdict')[0].agent, 'lead-qa');
  });

  it('k5948: субагент сохраняет agent из контекста и не подменяет его аргументом', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });

    assert.equal(reviewTools.reviewVerdict({ card: CARD, verdict: 'approve', agent: 'review-1' }).ok, true);
    assert.equal(events('review_verdict')[0].agent, 'review-1');
    assert.equal(code(reviewTools.reviewVerdict({ card: CARD, verdict: 'approve', agent: 'lead' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(code(reviewTools.reviewVerdict({ card: CARD, verdict: 'approve', agent: 'review-1', reviewer: 'other' })), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(events('review_verdict').length, 1);
  });

  it('k5948: повтор вердикта по тому же срезу идемпотентен', () => {
    store.cards.update(CARD, { commitRef: 'abc1234' });
    const leadTools = createFlowTools({ store, actor: 'lead' });

    const first = leadTools.reviewVerdict({ card: CARD, verdict: 'approve', notes: 'ок' });
    const second = leadTools.reviewVerdict({ card: CARD, verdict: 'approve', notes: 'ок' });
    assert.deepEqual(second, first);
    assert.equal(events('review_verdict').length, 1);

    const block = leadTools.reviewVerdict({ card: CARD, verdict: 'block', remarksCount: 2, notes: 'P1' });
    const blockRepeat = leadTools.reviewVerdict({ card: CARD, verdict: 'block', remarksCount: 2, notes: 'P1' });
    assert.deepEqual(blockRepeat, block);
    assert.equal(events('review_verdict').length, 2);
    assert.equal(store.events.list({ cardId: CARD, kind: 'review_return' }).length, 1);
    assert.equal(store.reviews.list({ card: CARD }).length, 2);
  });

  it('неизвестная карточка - CARD_NOT_FOUND', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });
    assert.equal(code(reviewTools.testVerdict({ card: 'k404', verdict: 'approve' })), ERROR_CODES.CARD_NOT_FOUND);
    assert.equal(code(createFlowTools({ store, actor: 'lead' }).reviewVerdict({ card: 'k404', verdict: 'approve' })), ERROR_CODES.CARD_NOT_FOUND);
  });
});

describe('k5911: review_return при возврате с ревью', () => {
  const returns = () => store.events.list({ cardId: CARD, kind: 'review_return' });

  it('block пишет review_return с числом замечаний из аргумента', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });
    const result = reviewTools.reviewVerdict({ card: CARD, verdict: 'block', remarksCount: 3, notes: 'P1' });

    assert.equal(result.ok, true);
    assert.equal(result.verdict, 'reject');
    const [event] = returns();
    assert.equal(event.id, result.returnEventId);
    assert.equal(event.actor, 'agent');
    assert.equal(event.agent, 'review-1');
    assert.deepEqual(event.payload, { verdict: 'reject', remarksCount: 3 });
  });

  it('remarksCount берётся из numbers; approve возврат не пишет', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });
    reviewTools.reviewVerdict({ card: CARD, verdict: 'approve' });
    assert.equal(returns().length, 0);

    reviewTools.reviewVerdict({ card: CARD, verdict: 'block', numbers: { passed: 1, failed: 2, remarksCount: 2 } });
    assert.deepEqual(returns()[0].payload, { verdict: 'reject', remarksCount: 2 });
  });

  it('отрицательный remarksCount - INVALID_ARGUMENT без событий', () => {
    const reviewTools = createFlowTools({ store, actor: 'agent', agent: 'review-1' });
    const result = reviewTools.reviewVerdict({ card: CARD, verdict: 'block', remarksCount: -1 });

    assert.equal(result.ok, false);
    assert.equal(code(result), ERROR_CODES.INVALID_ARGUMENT);
    assert.equal(returns().length, 0);
    assert.equal(store.events.list({ cardId: CARD, kind: 'review_verdict' }).length, 0);
  });
});
