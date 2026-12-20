// k6004: явный override ожидания prev. Инструменты пишут manual_override {from,to,what}
// актором user/lead; spawn учитывает его только после последнего входа в колонку.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { ERROR_CODES as CARD_ERRORS, createCardTools } from '../tools/cards.mjs';
import { ERROR_CODES as FLOW_ERRORS, createFlowTools } from '../tools/flow.mjs';
import { appendManualOverride, PREV_WAIT_OVERRIDE } from './manual-override.mjs';
import { chooseForStage } from './spawn.mjs';

const CARD = 'k6004';
const PREV = 'k6003';
const NOW = new Date('2026-12-20T10:00:00.000Z');
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done', 'archive']
  .map((id, position) => ({ id, title: id, position }));

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.settings.set('pool.models', [{ model: 'sub/alpha', count: 2 }]);
  store.cards.create({ id: PREV, columnId: 'todo', title: 'Предыдущая карточка' });
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Карточка с prev', type: 'process', prevId: PREV });
});

afterEach(() => {
  store?.close();
  store = null;
});

const cards = (actor = 'lead', agent = null) => createCardTools({ store, actor, ...(agent ? { agent } : {}) });
const flow = (actor = 'lead', agent = null) => createFlowTools({ store, actor, ...(agent ? { agent } : {}) });
const spawnCoder = () => chooseForStage(store.cards.get(CARD), 'coder', { store, now: NOW });
const overrides = () => store.events.list({ cardId: CARD, kind: 'manual_override' });
const eventsOf = (kind) => store.events.list({ cardId: CARD, kind });

describe('k6004: prev_wait без override', () => {
  it('prev в todo держит кодера в prev_wait', () => {
    assert.equal(spawnCoder().idle.reason, 'prev_wait');
  });

  it('prev в pre_release пускает без override', () => {
    store.cards.move(PREV, 'pre_release');
    assert.ok(spawnCoder().assigned);
  });

  it('card_move без overridePrev пишет manual_move, но не manual_override - spawn ждёт prev', () => {
    cards().move(CARD, 'in_progress', 'старт');

    assert.equal(overrides().length, 0);
    assert.equal(spawnCoder().idle.reason, 'prev_wait');
  });

  it('flow_event start без overridePrev не пишет manual_override - spawn ждёт prev', () => {
    const result = flow().flowEvent({ card: CARD, event: 'start' });

    assert.equal(result.ok, true);
    assert.equal(overrides().length, 0);
    assert.equal(spawnCoder().idle.reason, 'prev_wait');
  });
});

describe('k6004: card_move с overridePrev', () => {
  it('lead: manual_override {from,to,what} после column_enter, spawn назначает кодера', () => {
    cards().move(CARD, 'in_progress', 'старт', { overridePrev: true });

    const [event] = overrides();
    assert.equal(event.actor, 'lead');
    assert.equal(event.agent, null);
    assert.deepEqual(event.payload, { from: 'todo', to: 'in_progress', what: PREV_WAIT_OVERRIDE });
    const enter = eventsOf('column_enter')[0];
    assert.ok(event.id > enter.id, 'override записан после входа в колонку');
    const assigned = spawnCoder().assigned;
    assert.ok(assigned);
    assert.equal(assigned.model, 'sub/alpha');
    assert.equal(store.cards.get(CARD).columnId, 'in_progress');
  });

  it('user: override пишется актором user и тоже открывает спавн', () => {
    cards('user').move(CARD, 'in_progress', 'старт', { overridePrev: true });

    assert.equal(overrides()[0].actor, 'user');
    assert.ok(spawnCoder().assigned);
  });

  it('перенос в текущую колонку с overridePrev пишет только manual_override', () => {
    cards().move(CARD, 'todo', 'подтвердить обход prev', { overridePrev: true });

    const [event] = overrides();
    assert.equal(event.actor, 'lead');
    assert.deepEqual(event.payload, { from: 'todo', to: 'todo', what: PREV_WAIT_OVERRIDE });
    assert.equal(eventsOf('manual_move').length, 0);
    assert.ok(spawnCoder().assigned);
  });

  for (const [actor, agent] of [['agent', 'coder-1'], ['system', null]]) {
    it(actor + ': overridePrev запрещён - MANUAL_OVERRIDE_FORBIDDEN, карточка и журнал не тронуты', () => {
      const before = store.cards.get(CARD);
      assert.throws(() => cards(actor, agent).move(CARD, 'in_progress', 'старт', { overridePrev: true }), (error) => {
        assert.equal(error.code, CARD_ERRORS.MANUAL_OVERRIDE_FORBIDDEN);
        return true;
      });
      assert.deepEqual(store.cards.get(CARD), before);
      assert.equal(store.events.list({ cardId: CARD }).length, 0);
    });
  }

  it('overridePrev не boolean - TypeError без записей', () => {
    assert.throws(() => cards().move(CARD, 'in_progress', 'старт', { overridePrev: 'yes' }), /overridePrev/);
    assert.equal(store.cards.get(CARD).columnId, 'todo');
    assert.equal(store.events.list({ cardId: CARD }).length, 0);
  });
});

describe('k6004: flow_event с overridePrev', () => {
  it('lead: переход и manual_override в одной операции, spawn назначает кодера', () => {
    const result = flow().flowEvent({ card: CARD, event: 'start', overridePrev: true });

    assert.equal(result.ok, true);
    assert.equal(store.cards.get(CARD).columnId, 'in_progress');
    const [event] = overrides();
    assert.equal(event.actor, 'lead');
    assert.equal(event.agent, null);
    assert.deepEqual(event.payload, { from: 'todo', to: 'in_progress', what: PREV_WAIT_OVERRIDE });
    const enter = eventsOf('column_enter')[0];
    assert.ok(event.id > enter.id, 'override записан после входа в колонку');
    assert.ok(spawnCoder().assigned);
  });

  it('повтор уже применённого start с overridePrev пишет override и открывает спавн', () => {
    assert.equal(flow().flowEvent({ card: CARD, event: 'start' }).ok, true);
    assert.equal(overrides().length, 0);

    const repeated = flow().flowEvent({ card: CARD, event: 'start', overridePrev: true });

    assert.equal(repeated.ok, true);
    assert.equal(overrides().length, 1);
    assert.deepEqual(overrides()[0].payload, { from: 'todo', to: 'in_progress', what: PREV_WAIT_OVERRIDE });
    assert.ok(spawnCoder().assigned);
  });

  it('agent: overridePrev запрещён - MANUAL_OVERRIDE_FORBIDDEN, перехода и override нет', () => {
    const result = flow('agent', 'coder-1').flowEvent({ card: CARD, event: 'start', overridePrev: true });

    assert.equal(result.ok, false);
    assert.ok(String(result.reason).startsWith(FLOW_ERRORS.MANUAL_OVERRIDE_FORBIDDEN + ':'), result.reason);
    assert.equal(store.cards.get(CARD).columnId, 'todo');
    assert.equal(overrides().length, 0);
    assert.equal(eventsOf('flow_transition').length, 0);
  });

  it('overridePrev не boolean - INVALID_ARGUMENT без записей', () => {
    const result = flow().flowEvent({ card: CARD, event: 'start', overridePrev: 'yes' });

    assert.equal(result.ok, false);
    assert.ok(String(result.reason).startsWith(FLOW_ERRORS.INVALID_ARGUMENT + ':'), result.reason);
    assert.equal(store.cards.get(CARD).columnId, 'todo');
    assert.equal(store.events.list({ cardId: CARD }).length, 0);
  });

  it('block с overridePrev отклоняется - override относится только к переходу', () => {
    const result = flow().flowEvent({ card: CARD, event: 'block', overridePrev: true });

    assert.equal(result.ok, false);
    assert.ok(String(result.reason).startsWith(FLOW_ERRORS.INVALID_ARGUMENT + ':'), result.reason);
    assert.equal(overrides().length, 0);
  });
});

describe('k6004: что учитывает spawn', () => {
  it('только manual_override актора user/lead с what=prev_wait', () => {
    for (const actor of ['agent', 'system']) {
      store.events.append({
        kind: 'manual_override', cardId: CARD, actor,
        payload: { from: 'todo', to: 'in_progress', what: PREV_WAIT_OVERRIDE },
      });
    }
    store.events.append({
      kind: 'manual_override', cardId: CARD, actor: 'lead',
      payload: { from: 'todo', to: 'in_progress', what: 'other_gate' },
    });

    assert.equal(spawnCoder().idle.reason, 'prev_wait');

    store.events.append({
      kind: 'manual_override', cardId: CARD, actor: 'user',
      payload: { from: 'todo', to: 'in_progress', what: PREV_WAIT_OVERRIDE },
    });
    assert.ok(spawnCoder().assigned);
  });

  it('новый вход в колонку после override снова включает ожидание prev', () => {
    cards().move(CARD, 'in_progress', 'старт', { overridePrev: true });
    cards().move(CARD, 'todo', 'вернуть в работу');

    assert.equal(overrides().length, 1);
    assert.equal(spawnCoder().idle.reason, 'prev_wait');
  });

  it('appendManualOverride не пишет без права актора и с пустыми полями', () => {
    const base = { store, cardId: CARD, from: 'todo', to: 'in_progress', actor: 'lead' };
    assert.throws(() => appendManualOverride({ ...base, actor: 'agent' }), /актор|actor/i);
    assert.throws(() => appendManualOverride({ ...base, from: '' }), /from/);
    assert.throws(() => appendManualOverride({ ...base, to: ' ' }), /to/);
    assert.throws(() => appendManualOverride({ ...base, what: '' }), /what/);
    assert.equal(overrides().length, 0);
  });
});
