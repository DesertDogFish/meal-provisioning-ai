// flow_event: инструмент флоу поверх store - переход, решение, повтор, отказы.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { ERROR_CODES, createFlowTools } from './flow.mjs';
import { FLOW_EVENT } from '../flow-runner.mjs';
import { openStore } from '../store/index.mjs';

const CARD = 'k6000';
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let tools;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-tools-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Событие флоу', type: 'process' });
  tools = createFlowTools({ store, actor: 'lead' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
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
    assert.deepEqual(transition.payload, { from: 'todo', to: 'coding', event: 'start', decision: null, actor: 'lead' });
  });

  it('пишет actor/agent/rulesVersion в flow_transition', () => {
    const agentTools = createFlowTools({ store, actor: 'agent', agent: 'coder-1', rulesVersion: '7' });

    agentTools.flowEvent({ card: CARD, event: 'start' });

    const transition = transitions()[0];
    assert.equal(transition.actor, 'agent');
    assert.equal(transition.agent, 'coder-1');
    assert.equal(transition.rulesVersion, '7');
  });

  it('провал проверок этапа - отказ CHECKS_FAILED с проверками', () => {
    tools.flowEvent({ card: CARD, event: 'start' });

    const result = tools.flowEvent({ card: CARD, event: 'submit' });

    assert.equal(result.ok, false);
    assert.equal(code(result), ERROR_CODES.CHECKS_FAILED);
    assert.equal(result.state, 'coding');
    assert.deepEqual(result.checks.map((check) => [check.id, check.ok]), [['report-numbers', false]]);
    assert.equal(card().columnId, 'in_progress');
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
    assert.ok(result.checks.length > 0);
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
