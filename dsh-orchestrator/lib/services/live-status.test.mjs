// k5946: мёртвый агент без открытой работы не провал - agent_fail пишется только когда
// потеряна реальная работа (открытый замер на незакрытой карточке). Остальных тик тихо
// отставляет, чтобы история закрытых карточек после рестарта хоста не портила бюджет.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { applyLiveStatus, collectAgentStatus } from './live-status.mjs';

const NOW = new Date('2026-12-19T22:00:00.000Z');
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const kindOf = (events, kind) => events.filter((event) => event.kind === kind);

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
  store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
  store.columns.save({ id: 'done', title: 'Done', position: 3 });
});

afterEach(() => {
  store?.close();
  store = null;
});

const collect = (options = {}) => collectAgentStatus({ store, now: NOW, ...options });
const apply = (report, options = {}) => applyLiveStatus({
  store, report, now: NOW, recordLive: store.agents.recordLive, ...options,
});

describe('live-status: мёртвый агент без открытой работы (k5946)', () => {
  it('закрытая карточка: нет провала, тихий retire без agent_fail', () => {
    store.cards.create({ id: 'k1', columnId: 'done', title: 'k1', currentAgent: 'coder-old', doneAt: ago(120) });
    store.agents.register({ name: 'coder-old', baseName: 'coder-old', model: 'm1', createdAt: ago(180) });
    const report = collect();
    assert.equal(report.agents.find((agent) => agent.name === 'coder-old').status, 'dead');
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.retirees, ['coder-old']);

    const result = apply(report);
    assert.deepEqual(kindOf(store.events.list({ limit: 100 }), 'agent_fail'), []);
    assert.ok(store.agents.get('coder-old').retiredAt);
    assert.equal(store.agents.get('coder-old').status, 'retired');
    assert.equal(result.failed, 0);
    assert.equal(result.retired, 1);
  });

  it('нет карточки и открытого замера: нет провала, тихий retire', () => {
    store.agents.register({ name: 'coder-ghost', baseName: 'coder-ghost', model: 'm1', createdAt: ago(300) });
    const report = collect();
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.retirees, ['coder-ghost']);
  });

  it('открытый замер на закрытой карточке: нет провала', () => {
    store.cards.create({ id: 'k1', columnId: 'done', title: 'k1', currentAgent: 'coder-old', doneAt: ago(120) });
    store.agents.register({ name: 'coder-old', baseName: 'coder-old', model: 'm1', createdAt: ago(180) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-old', startTs: ago(150) });
    const report = collect();
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.retirees, ['coder-old']);
  });

  it('сессия закрыта на живой карточке без замера: нет провала', () => {
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'k1', currentAgent: 'coder-idle' });
    store.agents.register({ name: 'coder-idle', baseName: 'coder-idle', model: 'm1', createdAt: ago(30) });
    const report = collect({ sessions: { 'coder-idle': { status: 'closed', lastSeenAt: ago(2) } } });
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.retirees, ['coder-idle']);
  });
});

describe('live-status: реальная потеря работы остаётся провалом', () => {
  it('открытый замер на живой карточке: agent_fail(timeout), карточка в событии', () => {
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'k1', currentAgent: 'coder-work' });
    store.agents.register({ name: 'coder-work', baseName: 'coder-work', model: 'm1', createdAt: ago(180) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-work', startTs: ago(150) });
    const report = collect();
    assert.equal(report.failures.length, 1);
    assert.deepEqual(report.retirees, []);
    assert.equal(report.failures[0].reason, 'timeout');
    assert.equal(report.failures[0].cardId, 'k1');

    apply(report);
    const [event] = store.events.list({ kind: 'agent_fail', limit: 1 });
    assert.equal(event.cardId, 'k1');
    assert.equal(event.agent, 'coder-work');
    assert.equal(event.payload.reason, 'timeout');
    assert.ok(store.agents.get('coder-work').retiredAt);
  });

  it('живой агент не отставляется и провалом не считается', () => {
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'k1', currentAgent: 'coder-live' });
    store.agents.register({ name: 'coder-live', baseName: 'coder-live', model: 'm1', createdAt: ago(10) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-live', startTs: ago(8) });
    const report = collect({ leases: [{ owner: 'coder-live', heartbeat: ago(1) }] });
    assert.equal(report.agents.find((agent) => agent.name === 'coder-live').status, 'running');
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.retirees, []);
  });
});


describe('live-status: возобновляемая inactive-сессия (k5950)', () => {
  it('resumable-сессия не dead: ни провала, ни retire, статус idle', () => {
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'k1', currentAgent: 'coder-work' });
    store.agents.register({ name: 'coder-work', baseName: 'coder-work', model: 'm1', createdAt: ago(180) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-work', startTs: ago(150) });

    const report = collect({ resumable: ['coder-work'] });

    assert.equal(report.agents.find((agent) => agent.name === 'coder-work').status, 'idle');
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.retirees, []);
    apply(report);
    assert.equal(store.agents.get('coder-work').retiredAt, null);
    assert.equal(store.agents.get('coder-work').status, 'idle');
    assert.equal(store.events.list({ kind: 'agent_fail' }).length, 0);
  });

  it('явно closed/unavailable сессия сильнее resumable: провал остаётся', () => {
    store.cards.create({ id: 'k1', columnId: 'in_progress', title: 'k1', currentAgent: 'coder-work' });
    store.agents.register({ name: 'coder-work', baseName: 'coder-work', model: 'm1', createdAt: ago(180) });
    store.measurements.add({ cardId: 'k1', agent: 'coder-work', startTs: ago(150) });

    const report = collect({
      resumable: ['coder-work'],
      sessions: { 'coder-work': { status: 'closed', lastSeenAt: ago(2) } },
    });

    assert.equal(report.failures.length, 1);
    assert.equal(report.failures[0].reason, 'crashed');
  });
});
