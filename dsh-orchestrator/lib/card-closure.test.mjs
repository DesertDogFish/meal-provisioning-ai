// k5946: общее правило закрытой карточки - Done/Archive по id или заголовку, момент закрытия.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cardClosedAt, closedColumnIds, isClosedCard } from './card-closure.mjs';

const card = (fields) => ({ id: 'k1', columnId: 'in_progress', status: 'running', doneAt: null, ...fields });
const event = (kind, ts, payload = {}) => ({ kind, ts, payload });
const fakeStore = (columns) => ({ columns: { list: () => columns } });

describe('card-closure: что считается закрытием', () => {
  it('done_at, статус done и колонки done/archive закрывают карточку', () => {
    assert.equal(isClosedCard(card({ doneAt: '2026-12-19T16:00:00.000Z' })), true);
    assert.equal(isClosedCard(card({ status: 'done' })), true);
    assert.equal(isClosedCard(card({ columnId: 'done' })), true);
    assert.equal(isClosedCard(card({ columnId: 'archive' })), true);
    assert.equal(isClosedCard(card()), false);
    assert.equal(isClosedCard(null), false);
  });

  it('заголовок колонки Done/Archive закрывает и легаси-колонку c4', () => {
    const ids = closedColumnIds(fakeStore([
      { id: 'c2', title: 'In Progress' },
      { id: 'c4', title: 'Done' },
      { id: 'c5', title: 'archive' },
    ]));
    assert.equal(isClosedCard(card({ columnId: 'c4' }), ids), true);
    assert.equal(isClosedCard(card({ columnId: 'c5' }), ids), true);
    assert.equal(isClosedCard(card({ columnId: 'c2' }), ids), false);
  });

  it('без store закрыты только семантические id', () => {
    const ids = closedColumnIds(null);
    assert.deepEqual([...ids].sort(), ['archive', 'done']);
  });
});

describe('card-closure: момент закрытия', () => {
  it('done_at важнее событий', () => {
    const at = cardClosedAt(card({ columnId: 'done', doneAt: '2026-12-19T15:00:00.000Z' }), [
      event('column_enter', '2026-12-19T16:00:00.000Z', { to: 'done' }),
    ]);
    assert.equal(at, Date.parse('2026-12-19T15:00:00.000Z'));
  });

  it('без done_at - позднейший done или вход в закрытую колонку', () => {
    const events = [
      event('column_enter', '2026-12-19T15:00:00.000Z', { to: 'done' }),
      event('column_enter', '2026-12-19T17:00:00.000Z', { to: 'archive' }),
      event('column_enter', '2026-12-19T18:00:00.000Z', { to: 'in_progress' }),
    ];
    assert.equal(cardClosedAt(card({ columnId: 'archive' }), events), Date.parse('2026-12-19T17:00:00.000Z'));
    assert.equal(cardClosedAt(card({ columnId: 'done' }), [event('done', '2026-12-19T16:30:00.000Z')]), Date.parse('2026-12-19T16:30:00.000Z'));
  });

  it('открытая карточка и закрытая без свидетельств - null', () => {
    assert.equal(cardClosedAt(card(), [event('done', '2026-12-19T16:00:00.000Z')]), null);
    assert.equal(cardClosedAt(card({ columnId: 'archive' }), []), null);
  });
});
