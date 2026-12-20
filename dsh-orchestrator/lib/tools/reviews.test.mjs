// k6009: review_fix - правка/удаление вердикта по id с аудитом и правами.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createReviewTools } from './reviews.mjs';

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Срез' });
  store.cards.create({ id: 'k2', columnId: 'todo', title: 'Другой' });
});

afterEach(() => {
  store?.close();
  store = null;
});

const toolset = (options = {}) => createReviewTools({ store, root: process.cwd(), actor: 'lead', commitExists: () => true, ...options });
const verdict = (card = 'k1', payload = { verdict: 'approve' }) => store.events.append({ kind: 'review_verdict', cardId: card, agent: 'lead', payload });
const audits = () => store.events.list({ kind: 'review_row_changed', limit: 10 });

describe('review_fix', () => {
  it('правит commitRef по id события и пишет аудит', () => {
    const event = verdict();
    const value = toolset().reviewFix({ card: 'k1', eventId: event.id, commitRef: 'abc1234' });
    assert.equal(value.action, 'update');
    assert.equal(store.reviews.list({ card: 'k1' })[0].commit, 'abc1234');
    const [audit] = audits();
    assert.equal(audit.payload.reviewEventId, event.id);
    assert.equal(audit.payload.after.commit, 'abc1234');
  });

  it('удаляет вердикт по id', () => {
    const event = verdict();
    const value = toolset().reviewFix({ card: 'k1', eventId: event.id, remove: true });
    assert.equal(value.action, 'remove');
    assert.deepEqual(store.reviews.list({ card: 'k1' }), []);
    assert.equal(audits()[0].payload.action, 'remove');
  });

  it('агенту запрещено, чужая карточка - отказ, store не меняется', () => {
    const event = verdict();
    assert.throws(() => toolset({ actor: 'agent' }).reviewFix({ card: 'k1', eventId: event.id, commitRef: 'abc1234' }), /оркестратор или владелец/);
    assert.throws(() => toolset().reviewFix({ card: 'k2', eventId: event.id, commitRef: 'abc1234' }), /принадлежит карточке k1/);
    assert.equal(audits().length, 0);
    assert.equal(store.reviews.list({ card: 'k1' })[0].commit, '');
  });

  it('ровно один из commitRef/remove', () => {
    const event = verdict();
    assert.throws(() => toolset().reviewFix({ card: 'k1', eventId: event.id }), /нужен commitRef/);
    assert.throws(() => toolset().reviewFix({ card: 'k1', eventId: event.id, commitRef: 'abc1234', remove: true }), /вместе/);
  });
});
