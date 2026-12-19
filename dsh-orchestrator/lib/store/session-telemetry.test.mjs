// k5970: чекпойнты фактов сессии DSH (session_telemetry) - привязка session->agent,
// аддитивные счётчики/этапы и монотонный last_seq (идемпотентность/рестарт).
import assert from 'node:assert/strict';
import { beforeEach, afterEach, describe, it } from 'node:test';

import { openStore } from './index.mjs';

let store;
beforeEach(() => { store = openStore({ file: ':memory:' }); });
afterEach(() => { store?.close(); store = null; });

describe('sessionTelemetry repository', () => {
  it('mapSession идемпотентен и не затирает накопленные счётчики', () => {
    const mapped = store.sessionTelemetry.mapSession({ sessionId: 's1', agent: 'coder-1', at: '2026-12-19T10:00:00.000Z' });
    assert.equal(mapped.agent, 'coder-1');
    store.sessionTelemetry.checkpoint({
      sessionId: 's1', agent: 'coder-1', measurementId: 7, cardId: 'k1', model: 'm',
      lastSeq: 5, delta: { tokensIn: 100, tokensOut: 10, toolCalls: 2, stages: [{ name: 'study', sec: 30 }] },
      at: '2026-12-19T10:01:00.000Z',
    });
    const again = store.sessionTelemetry.mapSession({ sessionId: 's1', agent: 'coder-1', at: '2026-12-19T10:02:00.000Z' });
    assert.equal(again.tokensIn, 100);
    assert.equal(again.measurementId, 7);
    assert.deepEqual(again.stages, [{ name: 'study', sec: 30 }]);
  });

  it('checkpoint складывает дельты, last_seq только растёт, повтор с тем же seq не откатывает', () => {
    store.sessionTelemetry.checkpoint({
      sessionId: 's2', agent: 'coder-2', lastSeq: 10,
      delta: { tokensIn: 50, tokensOut: 5, rounds: 1, stages: [{ name: 'study', sec: 10 }] },
    });
    const added = store.sessionTelemetry.checkpoint({
      sessionId: 's2', lastSeq: 15,
      delta: { tokensIn: 25, tokensOut: 5, toolCalls: 3, stages: [{ name: 'implement', sec: 40 }] },
    });
    assert.equal(added.tokensIn, 75);
    assert.equal(added.tokensOut, 10);
    assert.equal(added.toolCalls, 3);
    assert.equal(added.rounds, 1);
    assert.equal(added.lastSeq, 15);
    assert.deepEqual(added.stages, [{ name: 'study', sec: 10 }, { name: 'implement', sec: 40 }]);
    const older = store.sessionTelemetry.checkpoint({ sessionId: 's2', lastSeq: 12, delta: {} });
    assert.equal(older.lastSeq, 15, 'last_seq не откатывается');
    assert.equal(store.sessionTelemetry.get('s2').agent, 'coder-2', 'пустой agent не затирает известного');
  });

  it('get неизвестной сессии - null, list отдаёт сохранённые строки', () => {
    assert.equal(store.sessionTelemetry.get('nope'), null);
    store.sessionTelemetry.mapSession({ sessionId: 's3', agent: 'review-1' });
    assert.equal(store.sessionTelemetry.list().length, 1);
    assert.equal(store.sessionTelemetry.list()[0].sessionId, 's3');
  });
});
