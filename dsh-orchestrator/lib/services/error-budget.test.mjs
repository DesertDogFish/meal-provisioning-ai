// k5938/k5939: errorBudget считает красные КАРТОЧКИ окна (agent_fail/ci_red/integrate_refusal), guard_hit не в бюджете.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store/index.mjs';
import { errorBudget } from './spawn.mjs';

describe('errorBudget: карточка один раз (k5938)', () => {
  it('несколько agent_fail на одной карточке считаются как 1; guard_hit не красный', () => {
    const store = openStore({ file: ':memory:' });
    try {
      store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
      for (const id of ['k1', 'k2']) store.cards.create({ id, columnId: 'in_progress', title: id, type: 'bug' });
      for (let i = 0; i < 5; i += 1) store.events.append({ kind: 'agent_fail', cardId: 'k1', payload: {} });
      store.events.append({ kind: 'agent_fail', cardId: 'k2', payload: {} });
      const b = errorBudget(store, { windowCards: 20 });
      assert.equal(b.cards, 2);
      assert.equal(b.redEvents, 2);
      assert.equal(b.redPct, 100);
      for (let i = 0; i < 18; i += 1) store.cards.create({ id: 'c' + i, columnId: 'todo', title: 'c' + i, type: 'feat' });
      for (let i = 0; i < 5; i += 1) store.events.append({ kind: 'guard_hit', cardId: 'c0', payload: { rule: 'агенты' } });
      const b2 = errorBudget(store, { windowCards: 20 });
      assert.equal(b2.cards, 20);
      assert.equal(b2.redEvents, 2);
      assert.equal(b2.redPct, 10);
    } finally { store.close(); }
  });
});

describe('errorBudget: red-события только до закрытия карточки (k5946)', () => {
  const withStore = (fn) => {
    const store = openStore({ file: ':memory:' });
    try {
      store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      store.columns.save({ id: 'in_progress', title: 'In Progress', position: 1 });
      store.columns.save({ id: 'done', title: 'Done', position: 2 });
      store.columns.save({ id: 'archive', title: 'Archive', position: 3 });
      fn(store);
    } finally { store.close(); }
  };
  const DONE_AT = '2026-12-19T16:00:00.000Z';
  const red = (store, cardId, ts, kind = 'agent_fail') => store.events.append({ kind, ts, cardId, payload: {} });

  it('agent_fail после done_at не считается, до - считается', () => {
    withStore((store) => {
      store.cards.create({ id: 'k1', columnId: 'done', title: 'k1', doneAt: DONE_AT });
      store.cards.create({ id: 'k2', columnId: 'done', title: 'k2', doneAt: DONE_AT });
      red(store, 'k1', '2026-12-19T19:44:58.665Z');
      red(store, 'k2', '2026-12-19T15:00:00.000Z');
      const budget = errorBudget(store, { windowCards: 20 });
      assert.equal(budget.redEvents, 1);
      assert.equal(budget.redPct, 50);
    });
  });

  it('граница: событие ровно в момент закрытия ещё относится к карточке', () => {
    withStore((store) => {
      store.cards.create({ id: 'k1', columnId: 'done', title: 'k1', doneAt: DONE_AT });
      red(store, 'k1', DONE_AT, 'integrate_refusal');
      assert.equal(errorBudget(store, { windowCards: 20 }).redEvents, 1);
    });
  });

  it('закрытие по колонке: событие после входа в Archive не считается', () => {
    withStore((store) => {
      store.cards.create({ id: 'k1', columnId: 'archive', title: 'k1' });
      store.events.append({
        kind: 'column_enter', ts: '2026-12-19T15:00:00.000Z', cardId: 'k1', payload: { from: 'done', to: 'archive' },
      });
      red(store, 'k1', '2026-12-19T16:00:00.000Z');
      assert.equal(errorBudget(store, { windowCards: 20 }).redEvents, 0);
    });
  });

  it('закрытие событием done без done_at: позднее red-событие не считается', () => {
    withStore((store) => {
      store.cards.create({ id: 'k1', columnId: 'done', title: 'k1' });
      store.events.append({ kind: 'done', ts: '2026-12-19T15:00:00.000Z', cardId: 'k1', payload: {} });
      red(store, 'k1', '2026-12-19T16:00:00.000Z');
      assert.equal(errorBudget(store, { windowCards: 20 }).redEvents, 0);
    });
  });

  it('открытая карточка: red-событие считается как раньше', () => {
    withStore((store) => {
      store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'k1' });
      red(store, 'k1', '2026-12-19T19:44:58.665Z');
      assert.equal(errorBudget(store, { windowCards: 20 }).redEvents, 1);
    });
  });
});
