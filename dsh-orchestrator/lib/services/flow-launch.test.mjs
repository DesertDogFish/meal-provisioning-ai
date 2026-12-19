// k5904: сервис запуска потока - бриф из store (Соул/вставки/инжект), worktree+lease, снос при Done.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { createWorktreeTools } from '../tools/worktree.mjs';
import { tempDir } from '../../testlib/temp.mjs';
import { copyBaseRepo, commitRepo } from '../../testlib/repo-fixture.mjs';
import { resolveLeaseFile } from './handover.mjs';
import { normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { buildFlowLaunch, cleanupCardWorktrees, modelAgentOptions } from './flow-launch.mjs';
import { coderBriefProblems, processStepsInBrief } from '../process/coder-brief.mjs';

const CARD = 'k6904';
const MODEL = 'test/subq';
const COLUMNS = ['todo', 'in_progress', 'review', 'done'].map((id, position) => ({ id, title: id, position }));

let store;

beforeEach(() => {
  store = openStore({ file: ':memory:' });
  for (const column of COLUMNS) store.columns.save(column);
  store.cards.create({
    id: CARD, columnId: 'todo', type: 'feat', title: 'Запуск потока k6904',
    note: 'Задача: tasks/k6904.md\nСделай шаг запуска потока: STORE-NOTE-MARKER',
    tags: ['process'], complexity: 3, estimateMin: 120,
  });
  store.settings.set('role.soul.coder', 'СОУЛ-МАРКЕР k6904: работай по карточке.');
  store.settings.set('role.insertions.coder', [
    { author: 'lead', text: 'ВСТАВКА-МАРКЕР k6904', ts: '2026-12-19T10:00:00.000Z' },
  ]);
  store.injects.add({
    id: 'inj-6904', text: 'ИНЖЕКТ-МАРКЕР k6904: проверь срез.',
    condition: { role: 'coder', type: 'feat' }, status: 'active', evidence: 'n=5', score: 2,
  });
  store.injects.add({
    id: 'inj-foreign', text: 'ЧУЖОЙ-МАРКЕР: только ревьюеру.',
    condition: { role: 'reviewer' }, status: 'active', evidence: 'n=5', score: 2,
  });
});

afterEach(() => {
  store?.close();
  store = null;
});

function makeRepo(tag) {
  const base = tempDir(tag + '-');
  const repo = path.join(base, 'repo');
  copyBaseRepo(repo, 'flow-launch-base', (tpl) => {
    fs.writeFileSync(path.join(tpl, 'app.js'), 'export const a = 1;\n', 'utf8');
  });
  commitRepo(repo, 'base');
  return { base, repo };
}

describe('buildFlowLaunch', () => {
  it('бриф содержит note, Соул, вставки и активный инжект по условию; чужое не попадает', () => {
    const launch = buildFlowLaunch({
      store, cardId: CARD, role: 'coder', agent: 'coder-1s', model: MODEL,
      worktree: 'D:/wt/coder-1s', pendingAck: ['c-pending'], now: new Date('2026-12-19T10:00:00.000Z'),
    });

    assert.match(launch.brief, /Запуск потока k6904/);
    assert.match(launch.brief, /STORE-NOTE-MARKER/);
    assert.match(launch.brief, /СОУЛ-МАРКЕР k6904/);
    assert.match(launch.brief, /ВСТАВКА-МАРКЕР k6904/);
    assert.match(launch.brief, /\[inj-6904\] ИНЖЕКТ-МАРКЕР k6904/);
    assert.doesNotMatch(launch.brief, /ЧУЖОЙ-МАРКЕР/);
    assert.deepEqual(launch.markers, ['inj-6904']);
    assert.match(launch.brief, /Изоляция: worktree D:\/wt\/coder-1s/);
    assert.match(launch.brief, /ветка: coder-1s/);
    assert.match(launch.brief, /c-pending/);
    assert.equal(launch.cwd, 'D:/wt/coder-1s');
    assert.equal(launch.prompt, launch.brief);
    assert.deepEqual(launch.subagent.agentOptions, { provider: 'test', model: 'subq' });
    assert.equal(launch.subagent.cwd, 'D:/wt/coder-1s');
    assert.equal(launch.subagent.name, 'coder-1s');

    const saved = store.briefs.current(CARD);
    assert.ok(saved);
    assert.equal(saved.id, launch.briefId);
    assert.equal(saved.version, 1);
    assert.equal(saved.agent, 'coder-1s');
    assert.equal(saved.text, launch.brief);
  });

  it('роль reviewer берёт свой Соул и не видит coder-правила', () => {
    store.settings.set('role.soul.reviewer', 'СОУЛ-РЕВЬЮЕРА k6904');
    const launch = buildFlowLaunch({
      store, cardId: CARD, role: 'reviewer', agent: 'review-1s', model: MODEL,
      worktree: 'D:/wt/review-1s',
    });
    assert.match(launch.brief, /СОУЛ-РЕВЬЮЕРА k6904/);
    assert.match(launch.brief, /ЧУЖОЙ-МАРКЕР|inj-foreign/);
    assert.doesNotMatch(launch.brief, /ИНЖЕКТ-МАРКЕР k6904/);
  });

  it('k5966: бриф кодера - только код: границы, тесты среза, отчёт и никакой обвязки', () => {
    const launch = buildFlowLaunch({
      store, cardId: CARD, role: 'coder', agent: 'coder-1s', model: MODEL,
      worktree: 'D:/wt/coder-1s', testCommands: 'npm run test -- lib/process/coder-brief.test.mjs',
    });

    assert.match(launch.brief, /чужие файлы не трогай/);
    assert.match(launch.brief, /тесты среза: npm run test -- lib\/process\/coder-brief\.test\.mjs/);
    assert.match(launch.brief, /ничего не коммить/);
    assert.match(launch.brief, /отчёт:/);
    assert.doesNotMatch(launch.brief, /срез коммить в свою ветку/);
    assert.deepEqual(coderBriefProblems(launch.brief), []);
    assert.deepEqual(processStepsInBrief(launch.brief), []);
  });

  it('k5966: бриф кодера без команды в карточке не выдумывает прогон', () => {
    const launch = buildFlowLaunch({ store, cardId: CARD, role: 'coder', agent: 'coder-2s', worktree: 'D:/wt/coder-2s' });
    assert.match(launch.brief, /тесты среза: не заданы в карточке/);
  });

  it('k5966: ревьюер не получает контракт кодера', () => {
    const launch = buildFlowLaunch({ store, cardId: CARD, role: 'reviewer', agent: 'review-1s', worktree: 'D:/wt/review-1s' });
    assert.doesNotMatch(launch.brief, /ничего не коммить/);
    assert.doesNotMatch(launch.brief, /тесты среза:/);
    assert.match(launch.brief, /срез коммить в свою ветку/);
  });

  it('modelAgentOptions режет provider/model по первому слэшу', () => {
    assert.deepEqual(modelAgentOptions('tokenrouter/deepseek/deepseek-v4.1-flash'), {
      provider: 'tokenrouter', model: 'deepseek/deepseek-v4.1-flash',
    });
    assert.equal(modelAgentOptions('без-слэша'), undefined);
  });
});

describe('cleanupCardWorktrees', () => {
  it('Done-очистка снимает worktree, lease и ветку карточки', () => {
    const { base, repo } = makeRepo('flow-launch-clean');
    try {
      const tools = createWorktreeTools({ root: repo, store, actor: 'lead' });
      const added = tools.worktreeAdd({ agent: 'coder-1s', card: CARD });
      assert.ok(fs.existsSync(added.path));
      const leaseFile = resolveLeaseFile(repo);
      assert.ok(readLeases(leaseFile).some((lease) => normalizeWorktree(lease.worktree) === normalizeWorktree(added.path) && lease.card === CARD));

      const result = cleanupCardWorktrees({ store, root: repo, cardId: CARD, now: new Date('2026-12-19T12:00:00.000Z') });

      assert.equal(result.ok, true);
      assert.equal(result.removed.length, 1);
      assert.equal(normalizeWorktree(result.removed[0].worktree), normalizeWorktree(added.path));
      assert.equal(result.removed[0].branch, 'coder-1s');
      assert.equal(result.warnings.length, 0);
      assert.equal(fs.existsSync(added.path), false);
      assert.equal(readLeases(leaseFile).some((lease) => normalizeWorktree(lease.worktree) === normalizeWorktree(added.path)), false);
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });

  it('грязный worktree не удаляется молча: событие worktree_cleanup_failed', () => {
    const { base, repo } = makeRepo('flow-launch-dirty');
    try {
      const tools = createWorktreeTools({ root: repo, store, actor: 'lead' });
      const added = tools.worktreeAdd({ agent: 'coder-2s', card: CARD });
      fs.writeFileSync(path.join(added.path, 'dirty.js'), 'export const dirty = 1;\n', 'utf8');

      const result = cleanupCardWorktrees({ store, root: repo, cardId: CARD, now: new Date('2026-12-19T12:00:00.000Z') });

      assert.equal(result.ok, false);
      assert.equal(result.removed.length, 0);
      assert.equal(result.warnings.length, 1);
      assert.equal(result.warnings[0].code, 'WORKTREE_DIRTY');
      assert.equal(fs.existsSync(added.path), true);
      const failed = store.events.list({ cardId: CARD, kind: 'worktree_cleanup_failed' });
      assert.equal(failed.length, 1);
      assert.equal(normalizeWorktree(failed[0].payload.worktree), normalizeWorktree(added.path));
    } finally {
      try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* temp tracker */ }
    }
  });
});
