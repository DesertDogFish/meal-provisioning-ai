// k5904: spawn_request поднимает поток целиком - worktree+lease, замер, бриф, субагент; Done снимает всё.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createSpawnTools } from './spawn.mjs';
import { createCardTools } from './cards.mjs';
import { createFlowTools } from './flow.mjs';
import { createMeasurementLifecycle } from '../services/measurement-lifecycle.mjs';
import { resolveLeaseFile } from '../services/handover.mjs';
import { normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { tempDir } from '../../testlib/temp.mjs';
import { copyBaseRepo, commitRepo } from '../../testlib/repo-fixture.mjs';

const CARD = 'k7904';
const MODEL = 'test/subq';
const T0 = '2026-12-19T10:00:00.000Z';
const T1 = '2026-12-19T10:05:00.000Z';
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done']
  .map((id, position) => ({ id, title: id, position }));

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({
    id: CARD, columnId: 'todo', type: 'feat', title: 'Поток запускается сервисом',
    note: 'Задача: tasks/k7904.md\nСделай шаг запуска: SPAWN-NOTE-MARKER',
    tags: ['process'], complexity: 3, estimateMin: 120,
  });
  store.settings.set('pool.models', [{ model: MODEL, count: 1 }]);
  store.settings.set('role.soul.coder', 'СОУЛ-К-ЗАПУСКУ k7904');
  store.settings.set('role.insertions.coder', [
    { author: 'lead', text: 'ВСТАВКА-ЗАПУСК k7904', ts: T0 },
  ]);
  store.injects.add({
    id: 'inj-7904', text: 'ИНЖЕКТ-ЗАПУСК k7904', condition: { role: 'coder' },
    status: 'active', evidence: 'n=5', score: 2,
  });
  store.injects.add({
    id: 'inj-foreign', text: 'ЧУЖОЕ-ПРАВИЛО', condition: { role: 'reviewer' },
    status: 'active', evidence: 'n=5', score: 2,
  });
});

afterEach(() => {
  store?.close();
  store = null;
});

function makeRepo(tag) {
  const base = tempDir(tag + '-');
  const repo = path.join(base, 'repo');
  copyBaseRepo(repo, 'spawn-launch-base', (tpl) => {
    fs.writeFileSync(path.join(tpl, 'app.js'), 'export const a = 1;\n', 'utf8');
  });
  commitRepo(repo, 'base');
  return { base, repo };
}

const lifecycleOf = () => createMeasurementLifecycle({ store });
function registerChild(lifecycle, childId, name) {
  lifecycle.onSessionEvent({ id: 's-lead' }, {
    type: 'subagent/catalog', seq: 1, time: Date.parse(T0),
    data: { version: 3, childId, childCreatedAt: Date.parse(T0), mode: 'continuable', label: 'x', name },
  });
}

describe('spawn_request → запуск потока целиком (k5904)', () => {
  it('assigned: worktree+lease, открытый замер, бриф в store и авто-запуск субагента; Done всё снимает', async () => {
    const { base, repo } = makeRepo('spawn-launch');
    try {
      const started = [];
      let clock = new Date(T0);
      const spawn = createSpawnTools({
        store, actor: 'lead', root: repo, now: () => clock,
        liveAgents: {
          list: async () => [],
          send: async () => ({ messageId: 'm' }),
          start: async (spec) => {
            started.push(spec);
            return { name: spec.name, childId: 's-child-7904' };
          },
        },
      });

      const result = await spawn.spawnRequest({ card: CARD, role: 'coder' });

      assert.equal(result.decision, 'assigned');
      assert.equal(result.cardId, CARD);
      assert.equal(result.model, MODEL);
      assert.equal(result.slot, 'subq#1');
      assert.match(result.agent, /^coder-1s/);
      assert.equal(store.cards.get(CARD).columnId, 'in_progress');

      const expectedWorktree = path.join(base, 'wt-' + result.agent);
      assert.equal(normalizeWorktree(result.worktree), normalizeWorktree(expectedWorktree));
      assert.equal(fs.existsSync(result.worktree), true);
      const leaseFile = resolveLeaseFile(repo);
      const lease = readLeases(leaseFile).find((item) => normalizeWorktree(item.worktree) === normalizeWorktree(result.worktree));
      assert.ok(lease);
      assert.equal(lease.owner, result.agent);
      assert.equal(lease.card, CARD);
      const assignedEvent = store.events.list({ cardId: CARD, kind: 'spawn_assigned' })[0];
      assert.equal(normalizeWorktree(assignedEvent.payload.worktree), normalizeWorktree(result.worktree));

      const measurement = store.measurements.activeFor(result.agent);
      assert.ok(measurement, 'замер открыт назначением');
      assert.equal(measurement.cardId, CARD);
      assert.equal(measurement.model, MODEL);
      assert.equal(measurement.estimateMin, 120);
      assert.equal(measurement.complexity, 3);
      assert.equal(measurement.finishTs, null);

      const brief = store.briefs.current(CARD);
      assert.ok(brief, 'бриф сохранён версией в store');
      assert.equal(brief.text, result.launch.brief);
      assert.equal(brief.agent, result.agent);
      assert.match(brief.text, /Поток запускается сервисом/);
      assert.match(brief.text, /SPAWN-NOTE-MARKER/);
      assert.match(brief.text, /СОУЛ-К-ЗАПУСКУ k7904/);
      assert.match(brief.text, /ВСТАВКА-ЗАПУСК k7904/);
      assert.match(brief.text, /\[inj-7904\] ИНЖЕКТ-ЗАПУСК k7904/);
      assert.doesNotMatch(brief.text, /ЧУЖОЕ-ПРАВИЛО/);
      assert.match(brief.text, new RegExp('Изоляция: worktree ' + result.worktree.replace(/\\/g, '/')));
      assert.equal(result.launch.prompt, brief.text);
      assert.equal(result.launch.cwd, result.worktree);

      assert.equal(result.subagent.started, true);
      assert.equal(result.subagent.name, result.agent);
      assert.equal(result.subagent.childId, 's-child-7904');
      assert.equal(started.length, 1);
      assert.equal(started[0].provider, 'spawn');
      assert.equal(started[0].name, result.agent);
      assert.equal(started[0].cwd, result.worktree);
      assert.equal(started[0].prompt, brief.text);
      assert.deepEqual(started[0].agentOptions, { provider: 'test', model: 'subq' });

      // Завершение субагента — пауза (k5930): сегмент закрыт, замер открыт до Done.
      const lifecycle = lifecycleOf();
      registerChild(lifecycle, 's-child-7904', result.agent);
      const closed = lifecycle.onSubagentEnd({ id: 's-child-7904' }, T1);
      assert.ok(closed);
      assert.equal(closed.finishTs, null);
      const paused = store.measurements.activeFor(result.agent);
      assert.ok(paused);
      assert.equal(paused.segments.at(-1).endTs, T1);

      // Done: worktree, lease и ветка сняты сервисом.
      clock = new Date(T1);
      const cards = createCardTools({ store, actor: 'lead', root: repo });
      const done = cards.move(CARD, 'done', 'принято', { confirm: true });
      assert.equal(done.columnId, 'done');
      assert.equal(done.status, 'done');
      assert.equal(fs.existsSync(result.worktree), false);
      assert.equal(readLeases(leaseFile).some((item) => normalizeWorktree(item.worktree) === normalizeWorktree(expectedWorktree)), false);
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });

  it('без хост-API субагента возвращает launch.subagent; Done закрывает открытый замер и снимает worktree', () => {
    const { base, repo } = makeRepo('spawn-launch-fallback');
    try {
      const spawn = createSpawnTools({ store, actor: 'lead', root: repo, now: () => new Date(T0) });
      const result = spawn.spawnRequest({ card: CARD, role: 'coder' });

      assert.equal(result.decision, 'assigned');
      assert.equal(result.subagent, undefined);
      assert.match(result.launch.prompt, /SPAWN-NOTE-MARKER/);
      assert.equal(result.launch.subagent.name, result.agent);
      assert.equal(result.launch.subagent.cwd, result.worktree);
      assert.equal(result.launch.subagent.prompt, result.launch.brief);
      assert.ok(fs.existsSync(result.worktree));
      assert.ok(store.measurements.activeFor(result.agent));

      const cards = createCardTools({ store, actor: 'lead', root: repo });
      cards.move(CARD, 'done', 'принято', { confirm: true });

      assert.equal(fs.existsSync(result.worktree), false);
      assert.equal(store.measurements.activeFor(result.agent), null);
      assert.ok(store.measurements.list({ cardId: CARD })[0].finishTs);
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });

  it('сбой запуска субагента не теряет назначение: assigned + subagent.started=false и готовый launch', async () => {
    const { base, repo } = makeRepo('spawn-launch-fail');
    try {
      const spawn = createSpawnTools({
        store, actor: 'lead', root: repo, now: () => new Date(T0),
        liveAgents: {
          list: async () => [],
          send: async () => ({ messageId: 'm' }),
          start: async () => { throw new Error('провайдер spawn недоступен'); },
        },
      });

      const result = await spawn.spawnRequest({ card: CARD, role: 'coder' });

      assert.equal(result.decision, 'assigned');
      assert.equal(result.subagent.started, false);
      assert.match(result.subagent.error, /провайдер spawn недоступен/);
      assert.match(result.launch.prompt, /SPAWN-NOTE-MARKER/);
      assert.ok(fs.existsSync(result.worktree));
      assert.ok(store.measurements.activeFor(result.agent));
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });

  it('финальный переход flow_event в Done закрывает замер и снимает worktree/lease сервисом', () => {
    const { base, repo } = makeRepo('spawn-launch-flow-done');
    try {
      store.settings.set('flow.manualMode', true);
      const flow = createFlowTools({ store, actor: 'lead', root: repo });
      assert.equal(flow.flowEvent({ card: CARD, event: 'start' }).ok, true);
      const spawn = createSpawnTools({ store, actor: 'lead', root: repo, now: () => new Date(T0) });
      const result = spawn.spawnRequest({ card: CARD, role: 'coder' });
      assert.equal(result.decision, 'assigned');
      assert.ok(fs.existsSync(result.worktree));
      assert.ok(store.measurements.activeFor(result.agent));

      const leaseFile = resolveLeaseFile(repo);
      for (const event of ['accept', 'approve', 'complete']) {
        if (store.cards.get(CARD).columnId === 'done') break;
        const moved = flow.flowEvent({ card: CARD, event, decision: true });
        assert.equal(moved.ok, true, JSON.stringify(moved));
      }
      assert.equal(store.cards.get(CARD).columnId, 'done');
      assert.equal(store.cards.get(CARD).status, 'done');
      assert.equal(store.measurements.activeFor(result.agent), null);
      assert.ok(store.measurements.list({ cardId: CARD })[0].finishTs);
      assert.equal(fs.existsSync(result.worktree), false);
      assert.equal(readLeases(leaseFile).some((item) => normalizeWorktree(item.worktree) === normalizeWorktree(result.worktree)), false);
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });

  it('существующий контракт без root/store-репо не ломается: assigned синхронный, worktree null', () => {
    const spawn = createSpawnTools({ store });
    const result = spawn.spawnRequest({ card: CARD, role: 'coder' });
    assert.equal(result.decision, 'assigned');
    assert.equal(result.worktree, null);
    assert.match(result.launch.prompt, /SPAWN-NOTE-MARKER/);
  });
});
