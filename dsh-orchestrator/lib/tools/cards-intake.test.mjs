// k5954: board.intakeOpen=false закрывает приём новых карточек в первой колонке.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { CardToolError, ERROR_CODES, createCardTools } from './cards.mjs';

let store = null;
afterEach(() => {
  store?.close();
  store = null;
});

function setup() {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'triage', title: 'Triage', position: 1 });
  store.columns.save({ id: 'todo', title: 'Todo', position: 2 });
  return createCardTools({ store, actor: 'lead', rulesVersion: 'test-rules' });
}

const isIntakeClosed = (error) => error instanceof CardToolError && error.code === ERROR_CODES.INTAKE_CLOSED;

describe('board.intakeOpen в card_create', () => {
  it('по умолчанию приём открыт - карточка в Triage создаётся', () => {
    const tools = setup();
    const card = tools.create({ title: 'Новая задача', column: 'triage' });
    assert.equal(card.columnId, 'triage');
  });

  it('intakeOpen=false - отказ INTAKE_CLOSED в Triage, вне приёма с оценкой создать можно', () => {
    const tools = setup();
    store.settings.set('board.intakeOpen', false);
    assert.throws(() => tools.create({ title: 'Закрыто', column: 'triage' }), isIntakeClosed);
    const card = tools.create({ title: 'С оценкой', column: 'todo', complexity: 2, estimateMinutes: 15 });
    assert.equal(card.columnId, 'todo');
    assert.equal(store.cards.list().length, 1);
  });
});
