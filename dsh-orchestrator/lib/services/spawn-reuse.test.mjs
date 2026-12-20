// k5954: agent.reuse управляет переиспользованием агента при спавне.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { chooseForStage } from './spawn.mjs';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const LATER = new Date('2026-12-19T10:05:00.000Z');
let store = null;

afterEach(() => {
  store?.close();
  store = null;
});

function setup() {
  store = openStore({ file: ':memory:' });
  for (const [position, id] of ['todo', 'in_progress', 'review'].entries()) {
    store.columns.save({ id, title: id, position });
  }
  store.settings.set('pool.models', [{ model: 'sub/alpha', count: 2 }]);
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Задача' });
  return store;
}

describe('agent.reuse', () => {
  it('по умолчанию агент карточки переиспользуется', () => {
    const s = setup();
    const first = chooseForStage(s.cards.get('k1'), 'coder', { store: s, now: NOW });
    const second = chooseForStage(s.cards.get('k1'), 'coder', { store: s, now: LATER });
    assert.equal(second.assigned.agent, first.assigned.agent);
    assert.equal(second.assigned.reused, true);
  });

  it('agent.reuse=false - новый агент, а не тот же', () => {
    const s = setup();
    const first = chooseForStage(s.cards.get('k1'), 'coder', { store: s, now: NOW });
    s.settings.set('agent.reuse', false);
    const second = chooseForStage(s.cards.get('k1'), 'coder', { store: s, now: LATER });
    assert.equal(second.assigned.reused, false);
    assert.notEqual(second.assigned.agent, first.assigned.agent);
  });
});
