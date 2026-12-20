// k6006: card_change со статусом пишет status_change (пауза/возобновление из панели видно в журнале),
// а не только card_updated. Смена статуса без фактического изменения и патчи без status молчат.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createCardTools } from './cards.mjs';

const CARD = 'k6006';

let store;
let tools;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
  store.cards.create({ id: CARD, columnId: 'in_progress', title: 'Пауза из панели' });
  tools = createCardTools({ store, actor: 'user', rulesVersion: 'test-rules' });
});

afterEach(() => {
  store?.close();
  store = null;
});

const events = (kind) => store.events.list({ cardId: CARD, kind });

describe('card_change и status_change (k6006)', () => {
  it('пауза: status_change с from/to/reason пишется рядом с card_updated', () => {
    store.cards.update(CARD, { status: 'running' });

    tools.update(CARD, { status: 'suspended', statusReason: 'manual' });

    assert.equal(store.cards.get(CARD).status, 'suspended');
    assert.equal(store.cards.get(CARD).statusReason, 'manual');
    const changes = events('status_change');
    assert.equal(changes.length, 1);
    assert.deepEqual(changes[0].payload, { from: 'running', to: 'suspended', reason: 'manual' });
    assert.equal(changes[0].actor, 'user');
    assert.equal(changes[0].rulesVersion, 'test-rules');
    assert.equal(events('card_updated').length, 1);
  });

  it('возобновление: status running и причина null', () => {
    store.cards.update(CARD, { status: 'suspended', statusReason: 'manual' });

    tools.update(CARD, { status: 'running', statusReason: null });

    const [change] = events('status_change');
    assert.deepEqual(change.payload, { from: 'suspended', to: 'running', reason: null });
    assert.equal(store.cards.get(CARD).statusReason, null);
  });

  it('status не изменился: card_updated есть, status_change нет', () => {
    store.cards.update(CARD, { status: 'running' });

    tools.update(CARD, { status: 'running' });

    assert.equal(events('status_change').length, 0);
    assert.equal(events('card_updated').length, 1);
  });

  it('патч без status: status_change нет', () => {
    tools.update(CARD, { title: 'Новое имя' });

    assert.equal(events('status_change').length, 0);
    assert.equal(events('card_updated').length, 1);
  });
});