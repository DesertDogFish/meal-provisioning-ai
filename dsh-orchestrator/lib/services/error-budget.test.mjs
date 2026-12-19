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
