// k5888: переход карточки в Done сбрасывает status в done и снимает currentAgent/currentModel.
// k5992: done ставится только закрытием (flow_event/card_move); card_status/card_change его отклоняют.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { CardToolError, ERROR_CODES, createCardTools } from './cards.mjs';
import { createFlowTools } from './flow.mjs';
import { openStore } from '../store/index.mjs';

const CARD = 'k5888';
const AGENT = 'coder-1d';
const MODEL = 'sub/subq-savant-1.4';
const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done', 'archive']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let tools;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Done освобождает слот' });
  tools = createCardTools({ store, actor: 'lead', rulesVersion: '9' });
});

afterEach(() => {
  store?.close();
  store = null;
  dir = null;
});

/** Карточка в работе с назначенным агентом и историей назначения в событиях. */
function runningCard() {
  store.cards.update(CARD, { status: 'running', currentAgent: AGENT, currentModel: MODEL });
  store.events.append({
    kind: 'spawn_assigned', cardId: CARD, actor: 'lead', agent: AGENT,
    payload: { agent: AGENT, model: MODEL, role: 'coder', worktree: null, slot: 'savant#1' },
  });
}

describe('Done и уход из In Progress освобождают агента', () => {
  it('card_move в Done: status done, currentAgent/currentModel null, история в событиях', () => {
    runningCard();

    const moved = tools.move(CARD, 'Done', 'принято', { confirm: true });

    assert.equal(moved.columnId, 'done');
    assert.equal(moved.status, 'done');
    assert.equal(moved.agent, null);
    assert.equal(store.cards.get(CARD).currentAgent, null);
    assert.equal(store.cards.get(CARD).currentModel, null);
    assert.ok(store.cards.get(CARD).doneAt);
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' }).length, 1);
    const assigned = store.events.list({ cardId: CARD, kind: 'spawn_assigned' })[0];
    assert.equal(assigned.payload.agent, AGENT);
    assert.equal(assigned.payload.model, MODEL);
  });

  it('k5992: card_status done отклоняется DONE_VIA_FLOW - карточка, события и замер не тронуты', () => {
    runningCard();
    store.measurements.add({ cardId: CARD, agent: AGENT, startTs: '2026-12-19T10:00:00.000Z' });
    const before = store.cards.get(CARD);
    const eventsBefore = store.events.list({ cardId: CARD }).length;

    assert.throws(() => tools.status(CARD, 'done'), (error) => {
      assert.ok(error instanceof CardToolError);
      assert.equal(error.code, ERROR_CODES.DONE_VIA_FLOW);
      assert.match(error.message, /flow_event/);
      assert.match(error.message, /card_move/);
      return true;
    });

    assert.deepEqual(store.cards.get(CARD), before);
    assert.equal(store.events.list({ cardId: CARD }).length, eventsBefore);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 1);
  });

  it('k5992: card_change status done отклоняется DONE_VIA_FLOW - остальные поля патча не применяются', () => {
    runningCard();
    store.measurements.add({ cardId: CARD, agent: AGENT, startTs: '2026-12-19T10:00:00.000Z' });
    const before = store.cards.get(CARD);
    const eventsBefore = store.events.list({ cardId: CARD }).length;

    assert.throws(() => tools.update(CARD, { title: 'Новое имя', status: 'done' }), (error) => {
      assert.equal(error.code, ERROR_CODES.DONE_VIA_FLOW);
      assert.match(error.message, /flow_event/);
      assert.match(error.message, /card_move/);
      return true;
    });

    assert.deepEqual(store.cards.get(CARD), before);
    assert.equal(store.cards.get(CARD).title, before.title);
    assert.equal(store.events.list({ cardId: CARD }).length, eventsBefore);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 1);
  });

  it('k5992: после закрытия flow_event повторный done через card_status/card_change отклоняется - дубля done нет', () => {
    runningCard();
    store.measurements.add({ cardId: CARD, agent: AGENT, startTs: '2026-12-19T10:00:00.000Z' });
    store.cards.move(CARD, 'todo');
    const flow = createFlowTools({ store, actor: 'lead' });
    assert.equal(flow.flowEvent({ card: CARD, event: 'start' }).ok, true);
    assert.equal(flow.flowEvent({ card: CARD, event: 'submit' }).ok, true);
    // Дефолтный тип feat идёт full-пресетом с testing (k5990): accept из review ведёт
    // в testing, Done закрывает pass из testing.
    assert.equal(flow.flowEvent({ card: CARD, event: 'accept' }).ok, true);
    assert.equal(store.cards.get(CARD).columnId, 'testing');
    assert.equal(flow.flowEvent({ card: CARD, event: 'pass' }).ok, true);
    assert.equal(store.cards.get(CARD).columnId, 'done');
    assert.equal(store.cards.get(CARD).status, 'done');
    assert.equal(store.events.list({ cardId: CARD, kind: 'done' }).length, 1);
    assert.equal(store.events.list({ cardId: CARD, kind: 'status_change' }).length, 0);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    const eventsBefore = store.events.list({ cardId: CARD }).length;

    assert.throws(() => tools.status(CARD, 'done'), (error) => error.code === ERROR_CODES.DONE_VIA_FLOW);
    assert.throws(() => tools.update(CARD, { status: 'done' }), (error) => error.code === ERROR_CODES.DONE_VIA_FLOW);

    assert.equal(store.events.list({ cardId: CARD, kind: 'done' }).length, 1);
    assert.equal(store.events.list({ cardId: CARD }).length, eventsBefore);
    assert.equal(store.cards.get(CARD).status, 'done');
  });

  it('k6005: уход из In Progress в Review освобождает слот: замер закрыт, агент снят, waiting', () => {
    runningCard();
    store.measurements.add({ cardId: CARD, agent: AGENT, model: MODEL, startTs: '2026-12-19T10:00:00.000Z' });

    tools.move(CARD, 'Review', 'на ревью');

    const card = store.cards.get(CARD);
    assert.equal(card.columnId, 'review');
    assert.equal(card.status, 'waiting');
    assert.equal(card.currentAgent, null);
    assert.equal(card.currentModel, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    const statusEvent = store.events.list({ cardId: CARD, kind: 'status_change' })[0];
    assert.deepEqual([statusEvent.payload.from, statusEvent.payload.to], ['running', 'waiting']);
    // История назначения остаётся в событиях: агент и модель не потеряны.
    assert.equal(store.events.list({ cardId: CARD, kind: 'spawn_assigned' })[0].payload.agent, AGENT);
  });

  it('k6005: возврат в Triage подвешивает карточку и тоже освобождает агента и замер', () => {
    runningCard();
    store.measurements.add({ cardId: CARD, agent: AGENT, model: MODEL, startTs: '2026-12-19T10:00:00.000Z' });

    // k6007: возврат в Triage требует комментария с причиной после последнего старта.
    tools.comment(CARD, 'нужна декомпозиция');
    tools.move(CARD, 'Triage', 'нужна декомпозиция');

    const card = store.cards.get(CARD);
    assert.equal(card.columnId, 'triage');
    assert.equal(card.status, 'suspended');
    assert.equal(card.currentAgent, null);
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
    const statusEvent = store.events.list({ cardId: CARD, kind: 'status_change' })[0];
    assert.deepEqual([statusEvent.payload.from, statusEvent.payload.to], ['running', 'suspended']);
  });

  it('k5907: полный цикл card_move Todo→In Progress→Review→Done пишет события и закрывает замер', () => {
    store.cards.move(CARD, 'todo');
    store.measurements.add({ cardId: CARD, agent: AGENT, startTs: '2026-12-19T10:00:00.000Z' });

    tools.move(CARD, 'in_progress', 'старт', {});
    tools.move(CARD, 'Review', 'на ревью', {});
    const done = tools.move(CARD, 'Done', 'принято', { confirm: true });

    assert.equal(done.columnId, 'done');
    assert.equal(done.status, 'done');
    // Каждый перенос - manual_move + flow_transition, закрытие - ещё и done.
    assert.equal(store.events.list({ cardId: CARD, kind: 'manual_move' }).length, 3);
    assert.equal(store.events.list({ cardId: CARD, kind: 'flow_transition' }).length, 3);
    assert.equal(store.events.list({ cardId: CARD, kind: 'done' }).length, 1);
    assert.equal(store.events.list({ cardId: CARD, kind: 'column_enter' }).length, 3);
    assert.deepEqual(
      store.events.list({ cardId: CARD, kind: 'flow_transition' }).reverse()
        .map((event) => [event.payload.from, event.payload.to, event.payload.event]),
      [['todo', 'in_progress', 'manual_move'], ['in_progress', 'review', 'manual_move'], ['review', 'done', 'manual_move']],
    );
    assert.equal(store.measurements.list({ cardId: CARD, open: true }).length, 0);
  });
});
