// k6008: agent_stop освобождает поток - замер закрыт, карточка снята с running,
// повторный spawn_request поднимает новый замер/поток, а не переиспользует остановленный.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createSpawnTools } from './spawn.mjs';

const CARD = 'k6008';
const MODEL = 'test/subq';
const COLUMNS = ['triage', 'todo', 'in_progress', 'review', 'testing', 'done']
  .map((id, position) => ({ id, title: id, position }));

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({ id: CARD, columnId: 'todo', title: 'Остановка агента освобождает поток' });
  store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
});

afterEach(() => {
  store?.close();
  store = null;
});

/** Инструменты с живым адаптером: stop пишет вызовы, start собирает запуски. */
function makeTools({ clock = () => new Date(), stopResult = { accepted: true, sessionId: 's-1' } } = {}) {
  const started = [];
  const stopped = [];
  const tools = createSpawnTools({
    store,
    now: clock,
    liveAgents: {
      list: async () => [{ name: 'coder-1s', status: 'running', sessionId: 's-1' }],
      send: async () => ({ messageId: 'm' }),
      stop: async (name) => {
        stopped.push(name);
        return stopResult;
      },
      start: async (spec) => {
        started.push(spec);
        return { name: spec.name, childId: 'child-' + started.length };
      },
    },
  });
  return { tools, started, stopped };
}

describe('agent_stop освобождает поток (k6008)', () => {
  it('после stop замер закрыт, карточка ждёт, повторный spawn - новый агент и замер', async () => {
    let clock = new Date('2026-12-20T10:00:00.000Z');
    const { tools, started, stopped } = makeTools({ clock: () => clock });

    const first = await tools.spawnRequest({ card: CARD, role: 'coder' });
    assert.equal(first.decision, 'assigned');
    assert.equal(first.reused, false);
    const firstMeasurement = store.measurements.activeFor(first.agent);
    assert.ok(firstMeasurement, 'замер открыт назначением');

    clock = new Date('2026-12-20T10:05:00.000Z');
    const result = await tools.agentStop({ agent: first.agent, reason: 'завис' });

    assert.equal(result.accepted, true);
    assert.deepEqual(stopped, [first.agent]);
    assert.equal(store.measurements.activeFor(first.agent), null, 'замер закрыт, а не поставлен на паузу');
    assert.ok(store.measurements.get(firstMeasurement.id).finishTs);
    const card = store.cards.get(CARD);
    assert.equal(card.status, 'waiting', 'карточка не остаётся running без агента');
    assert.equal(card.currentAgent, null);
    assert.equal(card.currentModel, null);
    assert.ok(store.agents.get(first.agent).retiredAt, 'остановленный агент выведен из пула');
    const statusAfter = await tools.agentStatus({ card: CARD });
    assert.deepEqual(statusAfter.agents, [], 'agent_status не показывает остановленного как running');

    clock = new Date('2026-12-20T10:10:00.000Z');
    const second = await tools.spawnRequest({ card: CARD, role: 'coder' });

    assert.equal(second.decision, 'assigned');
    assert.equal(second.reused, false, 'остановленный агент не переиспользован');
    assert.notEqual(second.agent, first.agent);
    const open = store.measurements.list({ cardId: CARD, open: true });
    assert.equal(open.length, 1);
    assert.notEqual(open[0].id, firstMeasurement.id, 'повторный запуск - новый замер');
    assert.equal(open[0].agent, second.agent);
    assert.equal(started.length, 2, 'оба запуска реально стартовали');
  });

  it('не принятый interrupt ничего не освобождает: замер и карточка остаются', async () => {
    const { tools } = makeTools({ stopResult: { accepted: false, sessionId: 's-1' } });
    const first = await tools.spawnRequest({ card: CARD, role: 'coder' });
    const measurement = store.measurements.activeFor(first.agent);

    const result = await tools.agentStop({ agent: first.agent });

    assert.equal(result.accepted, false);
    assert.equal(store.measurements.activeFor(first.agent)?.id, measurement.id);
    assert.equal(store.cards.get(CARD).status, 'running');
    assert.equal(store.cards.get(CARD).currentAgent, first.agent);
    assert.equal(store.agents.get(first.agent).retiredAt, null);
  });
});
