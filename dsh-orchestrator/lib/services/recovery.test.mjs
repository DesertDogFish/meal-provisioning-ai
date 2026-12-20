// k5950: восстановление агентов после рестарта DSH - план по store-модели и исполнение через порты.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { tempDir } from '../../testlib/temp.mjs';
import { acquireLease, normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { planRecovery, recoverAgents, recoverFromPlans, shortResumeMessage } from './recovery.mjs';

const CARD = 'k7001';
const AGENT = 'coder-2d-5';
const MODEL = 'sub/model';
const T0 = '2026-12-19T10:00:00.000Z';
const NOW = new Date('2026-12-19T10:30:00.000Z');
const COLUMNS = ['todo', 'in_progress', 'review', 'done']
  .map((id, position) => ({ id, title: id, position }));
const dirs = [];

function makeStore() {
  const store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({
    id: CARD, columnId: 'in_progress', title: 'Поток после рестарта', createdAt: T0,
    currentAgent: AGENT, currentModel: MODEL, status: 'running', complexity: 3, estimateMin: 45,
  });
  store.agents.register({ name: AGENT, baseName: 'coder-2d', model: MODEL, createdAt: T0 });
  return store;
}

const openMeasurement = (store, startTs = T0) => store.measurements.add({
  cardId: CARD, agent: AGENT, model: MODEL, startTs, estimateMin: 45, complexity: 3,
});

const makeLeaseFile = () => {
  const dir = tempDir('recovery-');
  dirs.push(dir);
  const file = path.join(dir, 'worktree-leases.json');
  const worktree = path.join(dir, 'wt-coder-2d-5');
  acquireLease({ file, worktree, owner: AGENT, card: CARD, now: new Date(T0) });
  return { file, worktree };
};

let store;
beforeEach(() => { store = makeStore(); });
afterEach(() => {
  try { store?.close(); } catch { /* уже закрыт */ }
  store = null;
  while (dirs.length) {
    const dir = dirs.pop();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp tracker доберёт */ }
  }
});

describe('planRecovery: store-модель', () => {
  it('inactive-сессия + открытый замер -> resume-план', () => {
    const measurement = openMeasurement(store);
    const { file: leaseFile, worktree } = makeLeaseFile();

    const plans = planRecovery({
      store, now: NOW, leaseFile,
      sessions: [{ name: AGENT, status: 'inactive', sessionId: 's-2d-5' }],
    });

    assert.equal(plans.length, 1);
    assert.deepEqual(plans[0], {
      cardId: CARD, title: 'Поток после рестарта', agent: AGENT, model: MODEL, role: 'coder',
      action: 'resume', sessionId: 's-2d-5', measurementId: measurement.id,
      worktree: normalizeWorktree(worktree), reason: null,
    });
  });

  it('закрытый замер -> плана нет', () => {
    const measurement = openMeasurement(store);
    store.measurements.finish(measurement.id, { finishTs: '2026-12-19T10:20:00.000Z' });

    const plans = planRecovery({
      store, now: NOW, sessions: [{ name: AGENT, status: 'inactive', sessionId: 's-2d-5' }],
    });

    assert.deepEqual(plans, []);
  });

  it('сессия running -> агент уже работает, плана нет', () => {
    openMeasurement(store);

    const plans = planRecovery({
      store, now: NOW, sessions: [{ name: AGENT, status: 'running', sessionId: 's-2d-5' }],
    });

    assert.deepEqual(plans, []);
  });

  it('сессии нет -> handover-план с причиной', () => {
    openMeasurement(store);

    const plans = planRecovery({ store, now: NOW, sessions: [] });

    assert.equal(plans.length, 1);
    assert.equal(plans[0].action, 'handover');
    assert.equal(plans[0].sessionId, null);
    assert.match(plans[0].reason, /не найдена/);
  });

  it('retired-агент, пауза и не-In Progress карточка кандидатами не являются', () => {
    openMeasurement(store);
    store.agents.retire(AGENT, '2026-12-19T10:10:00.000Z');
    assert.deepEqual(planRecovery({ store, now: NOW, sessions: [] }), []);

    store.agents.revive(AGENT);
    store.cards.setStatus(CARD, 'suspended', 'manual');
    assert.deepEqual(planRecovery({ store, now: NOW, sessions: [] }), []);

    store.cards.setStatus(CARD, 'running');
    store.cards.update(CARD, { columnId: 'review' });
    assert.deepEqual(planRecovery({ store, now: NOW, sessions: [] }), []);
  });

  it('свежий heartbeat другой живой сессии -> чужого агента не трогаем', () => {
    openMeasurement(store);
    store.agentLive.beat({ name: AGENT, owner: 'other-root', status: 'inactive', result: 'ignored', now: T0 });

    const foreign = planRecovery({ store, now: new Date(Date.parse(T0) + 60000), owner: 'our-root', sessions: [] });
    assert.deepEqual(foreign, []);

    // Тот же владелец: сессии в дереве нет - это fallback handover, а не «чужой».
    const ours = planRecovery({ store, now: new Date(Date.parse(T0) + 60000), owner: 'other-root', sessions: [] });
    assert.equal(ours.length, 1);
    assert.equal(ours[0].action, 'handover');
  });
});

describe('shortResumeMessage', () => {
  it('короткое сообщение с карточкой и worktree, без брифа', () => {
    const message = shortResumeMessage({ cardId: CARD, worktree: 'D:/wt/coder-2d-5' });

    assert.match(message, /Продолжай с текущего места/);
    assert.match(message, /k7001/);
    assert.match(message, /D:\/wt\/coder-2d-5/);
    assert.ok(message.length < 400, 'сообщение короткое: ' + message.length);
    assert.ok(!/бриф|brief|Гипотеза цикла/i.test(message));
  });
});

describe('recoverFromPlans: возобновление и fallback', () => {
  it('resume: send в ту же сессию, lease и heartbeat продлены, событие agent_resume', async () => {
    const measurement = openMeasurement(store);
    const { file: leaseFile, worktree } = makeLeaseFile();
    const sent = [];
    const beats = [];

    const outcome = await recoverAgents({
      store, now: NOW, leaseFile, owner: 'root-1', actor: 'lead', rulesVersion: 'v1',
      sessions: [{ name: AGENT, status: 'inactive', sessionId: 's-2d-5' }],
      send: async (plan, message) => {
        sent.push({ plan, message });
        return { messageId: 'msg-1' };
      },
      beat: async ({ plan, sessionId }) => {
        beats.push({ agent: plan.agent, sessionId });
        return { name: plan.agent, owner: 'root-1', seenAt: NOW.toISOString() };
      },
      handoverCard: async () => { throw new Error('handover не должен вызываться'); },
      startFlow: async () => { throw new Error('spawn не должен вызываться'); },
    });

    assert.equal(sent.length, 1);
    assert.equal(sent[0].plan.agent, AGENT);
    assert.match(sent[0].message, /Продолжай с текущего места/);
    assert.equal(sent[0].message.length, outcome.results[0].messageChars);
    assert.deepEqual(beats, [{ agent: AGENT, sessionId: 's-2d-5' }]);
    assert.deepEqual(outcome.counts, { plans: 1, resumed: 1, handedOver: 0, failed: 0 });
    assert.equal(outcome.results[0].resumed, true);
    assert.equal(outcome.results[0].messageId, 'msg-1');
    assert.equal(outcome.results[0].lease.touched, 1);

    // Тот же агент, тот же замер, карточка не пересоздана.
    assert.equal(store.cards.get(CARD).currentAgent, AGENT);
    assert.equal(store.measurements.list({ cardId: CARD, open: true })[0].id, measurement.id);
    assert.equal(store.agents.list().filter((item) => item.name === AGENT).length, 1);
    const leases = readLeases(leaseFile);
    assert.equal(leases.find((lease) => lease.owner === AGENT).heartbeat, NOW.toISOString());
    assert.equal(leases.find((lease) => lease.owner === AGENT).worktree, normalizeWorktree(worktree));

    const events = store.events.list({ cardId: CARD, kind: 'agent_resume' });
    assert.equal(events.length, 1);
    assert.equal(events[0].payload.outcome, 'resumed');
    assert.equal(events[0].payload.sessionId, 's-2d-5');
    assert.equal(events[0].payload.messageId, 'msg-1');
    assert.equal(events[0].payload.measurementId, measurement.id);
    assert.equal(events[0].payload.messageChars, sent[0].message.length);
    assert.ok(outcome.durationMs >= 0);
  });

  it('ошибка send -> fallback handover и запуск нового потока (reused)', async () => {
    openMeasurement(store);
    const handovers = [];
    const starts = [];

    const outcome = await recoverAgents({
      store, now: NOW, actor: 'lead', owner: 'root-1',
      sessions: [{ name: AGENT, status: 'inactive', sessionId: 's-2d-5' }],
      send: async () => { throw new Error('subagent is unavailable'); },
      handoverCard: async ({ plan, reason }) => {
        handovers.push({ plan, reason });
        return { fromAgent: AGENT, toAgent: 'coder-2d-6', worktree: '/wt/coder-2d-5', handoverFile: 'tmp/handover-k7001.md', measurementId: 99, closedMeasurementIds: [1], eventId: 5 };
      },
      startFlow: async ({ cardId, role, handover }) => {
        starts.push({ cardId, role, toAgent: handover.toAgent });
        return { decision: 'assigned', cardId, agent: 'coder-2d-6', model: MODEL, reused: true, subagent: { started: true } };
      },
    });

    assert.equal(handovers.length, 1);
    assert.match(handovers[0].reason, /недоступна/);
    assert.deepEqual(starts, [{ cardId: CARD, role: 'coder', toAgent: 'coder-2d-6' }]);
    assert.equal(outcome.counts.handedOver, 1);
    assert.equal(outcome.counts.resumed, 0);
    assert.equal(outcome.results[0].fallback, 'handover');
    assert.equal(outcome.results[0].toAgent, 'coder-2d-6');
    assert.equal(outcome.results[0].started.reused, true);
    const [event] = store.events.list({ cardId: CARD, kind: 'agent_resume' });
    assert.equal(event.payload.outcome, 'handover');
    assert.equal(event.payload.toAgent, 'coder-2d-6');
    assert.match(event.payload.error, /unavailable/);
  });

  it('сессии нет -> handover без попытки send', async () => {
    openMeasurement(store);
    let sends = 0;
    const outcome = await recoverAgents({
      store, now: NOW, actor: 'lead', sessions: [],
      send: async () => { sends += 1; return { messageId: 'x' }; },
      handoverCard: async () => ({ fromAgent: AGENT, toAgent: 'coder-2d-6', worktree: '/wt', handoverFile: 'h.md', measurementId: 2, closedMeasurementIds: [1], eventId: 3 }),
      startFlow: async ({ cardId }) => ({ decision: 'assigned', cardId, agent: 'coder-2d-6', model: MODEL, reused: true }),
    });

    assert.equal(sends, 0);
    assert.equal(outcome.counts.handedOver, 1);
  });

  it('handover упал -> ok=false и событие outcome=failed', async () => {
    openMeasurement(store);
    const outcome = await recoverAgents({
      store, now: NOW, actor: 'lead', sessions: [],
      handoverCard: async () => { throw new Error('worktree не найден'); },
    });

    assert.equal(outcome.counts.failed, 1);
    assert.equal(outcome.results[0].ok, false);
    assert.match(outcome.results[0].error, /worktree/);
    const [event] = store.events.list({ cardId: CARD, kind: 'agent_resume' });
    assert.equal(event.payload.outcome, 'failed');
  });

  it('dryRun: только план, без send, handover и событий', async () => {
    openMeasurement(store);
    let calls = 0;
    const outcome = await recoverAgents({
      store, now: NOW, dryRun: true,
      sessions: [{ name: AGENT, status: 'inactive', sessionId: 's-2d-5' }],
      send: async () => { calls += 1; return { messageId: 'x' }; },
      handoverCard: async () => { calls += 1; return {}; },
      startFlow: async () => { calls += 1; return {}; },
    });

    assert.equal(calls, 0);
    assert.equal(outcome.dryRun, true);
    assert.equal(outcome.results[0].dryRun, true);
    assert.equal(outcome.results[0].action, 'resume');
    assert.deepEqual(store.events.list({ cardId: CARD, kind: 'agent_resume' }), []);
  });

  it('allowHandover:false: нет сессии -> плана нет (авто-режим не спавнит)', () => {
    openMeasurement(store);

    assert.deepEqual(planRecovery({ store, now: NOW, sessions: [], allowHandover: false }), []);
  });

  it('allowHandover:false: ошибка resume не делает handover и не спавнит', async () => {
    openMeasurement(store);
    let handovers = 0;
    let starts = 0;
    const outcome = await recoverAgents({
      store, now: NOW, actor: 'lead', allowHandover: false,
      sessions: [{ name: AGENT, status: 'inactive', sessionId: 's-2d-5' }],
      send: async () => { throw new Error("Cannot read properties of undefined (reading 'throwIfAborted')"); },
      handoverCard: async () => { handovers += 1; return {}; },
      startFlow: async () => { starts += 1; return {}; },
    });

    assert.equal(handovers, 0);
    assert.equal(starts, 0);
    assert.equal(outcome.counts.plans, 1);
    assert.equal(outcome.counts.handedOver, 0);
    assert.equal(outcome.counts.failed, 1);
    assert.equal(outcome.results[0].handoverSkipped, true);
    assert.deepEqual(store.events.list({ cardId: CARD, kind: 'agent_resume' }), []);
    assert.equal(store.cards.get(CARD).currentAgent, AGENT);
  });

  it('нет API доставки (send=null) при resume-плане -> fallback handover', async () => {
    openMeasurement(store);
    let handovers = 0;
    const outcome = await recoverAgents({
      store, now: NOW, actor: 'lead',
      sessions: [{ name: AGENT, status: 'inactive', sessionId: 's-2d-5' }],
      send: null,
      handoverCard: async () => { handovers += 1; return { fromAgent: AGENT, toAgent: 'coder-2d-6', worktree: '/wt', handoverFile: 'h.md', measurementId: 2, closedMeasurementIds: [], eventId: 3 }; },
    });

    assert.equal(handovers, 1);
    assert.equal(outcome.counts.handedOver, 1);
    assert.equal(outcome.results[0].handover.toAgent, 'coder-2d-6');
  });
});

describe('recoverFromPlans: проверка входа', () => {
  it('без store с events.append - TypeError', async () => {
    await assert.rejects(() => recoverFromPlans({ store: null, plans: [] }), /recoverFromPlans\.store/);
  });
});
