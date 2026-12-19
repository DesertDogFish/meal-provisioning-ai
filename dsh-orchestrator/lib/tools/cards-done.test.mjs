// k5888: переход карточки в Done сбрасывает status в done и снимает currentAgent/currentModel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { createCardTools } from './cards.mjs';
import { openStore } from '../store/index.mjs';

const CARD = 'k5888';
const AGENT = 'coder-1d';
const MODEL = 'sub/subq-savant-1.4';
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done', 'archive']
  .map((id, position) => ({ id, title: id, position }));

let dir;
let store;
let tools;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-done-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Done освобождает слот' });
  tools = createCardTools({ store, actor: 'lead', rulesVersion: '9' });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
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

describe('Done сбрасывает агента', () => {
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

  it('card_status done снимает агента и модель', () => {
    runningCard();

    const updated = tools.status(CARD, 'done');

    assert.equal(updated.status, 'done');
    assert.equal(updated.agent, null);
    assert.equal(store.cards.get(CARD).currentAgent, null);
    assert.equal(store.cards.get(CARD).currentModel, null);
    assert.equal(store.events.list({ cardId: CARD, kind: 'status_change' }).length, 1);
  });

  it('card_change status done снимает агента и модель', () => {
    runningCard();

    const updated = tools.update(CARD, { status: 'done' });

    assert.equal(updated.status, 'done');
    assert.equal(updated.agent, null);
    assert.equal(store.cards.get(CARD).currentAgent, null);
    assert.equal(store.cards.get(CARD).currentModel, null);
  });

  it('перенос не в Done агента не трогает', () => {
    runningCard();

    tools.move(CARD, 'Review', 'на ревью');

    const card = store.cards.get(CARD);
    assert.equal(card.columnId, 'review');
    assert.equal(card.status, 'running');
    assert.equal(card.currentAgent, AGENT);
    assert.equal(card.currentModel, MODEL);
  });
});
