// k5931: штатный перехват зависшего потока - признак «завис» и handover в том же worktree.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { collectAgentStatus } from './live-status.mjs';
import { busyAgents } from './spawn.mjs';
import { tick } from './tick.mjs';
import { openTimerSummary } from '../guard/rules/timer-journal.mjs';
import { tempDir } from '../../testlib/temp.mjs';
import { copyBaseRepo, commitRepo } from '../../testlib/repo-fixture.mjs';
import { acquireLease, leaseFileIn, normalizeWorktree, readLeases } from '../worktree-lease.mjs';
import { readLiveAgentsSnapshot, writeLiveAgentsSnapshot } from '../live-agents-snapshot.mjs';
import {
  DEFAULT_STALL_MIN, HandoverError, detectStalled, handover, resolveLeaseFile, stallMinOf, worktreeStatus,
} from './handover.mjs';

const CARD = 'k8001';
const OLD = 'coder-2d-5';
const MODEL = 'sub/model';
const T0 = '2026-12-19T10:00:00.000Z';
const T1 = '2026-12-19T10:30:00.000Z';
const COLUMNS = ['todo', 'in_progress', 'review', 'done']
  .map((id, position) => ({ id, title: id, position }));

let store;
const dirs = [];

function makeStore() {
  const s = openStore({ file: ':memory:' });
  for (const column of COLUMNS) s.columns.save(column);
  s.cards.create({
    id: CARD, columnId: 'in_progress', title: 'Зависший поток', createdAt: T0,
    currentAgent: OLD, currentModel: MODEL, status: 'running', complexity: 3, estimateMin: 45,
  });
  s.agents.register({ name: OLD, baseName: 'coder-2d', model: MODEL, createdAt: T0 });
  return s;
}

/** Временный репозиторий с worktree и lease старого агента. */
function makeRepo() {
  const base = tempDir('handover-');
  dirs.push(base);
  const repo = path.join(base, 'repo');
  copyBaseRepo(repo, 'handover-base', (tpl) => {
    fs.mkdirSync(path.join(tpl, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tpl, 'src', 'app.js'), 'export const a = 1;\n', 'utf8');
  });
  commitRepo(repo, 'base');
  const wt = path.join(base, 'wt-coder-2d-5');
  execFileSync('git', ['worktree', 'add', '-b', 'coder-2d-5', wt], { cwd: repo, encoding: 'utf8' });
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: repo, encoding: 'utf8' }).trim();
  const leaseFile = leaseFileIn(path.resolve(repo, common));
  acquireLease({ file: leaseFile, worktree: wt, owner: OLD, card: CARD, now: new Date(T0) });
  return { base, repo, wt, leaseFile };
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

beforeEach(() => { store = makeStore(); });
afterEach(() => {
  try { store?.close(); } catch { /* уже закрыт */ }
  store = null;
  while (dirs.length) {
    const dir = dirs.pop();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp tracker доберёт */ }
  }
});

describe('detectStalled: признак «завис»', () => {
  it('карточка running без активности дольше agents.stallMin - зависла', () => {
    store.measurements.add({ cardId: CARD, agent: OLD, model: MODEL, startTs: T0, estimateMin: 45, complexity: 3 });
    const stalls = detectStalled({ store, now: new Date(Date.parse(T0) + 30 * 60000), settings: { 'agents.stallMin': 20 } });

    assert.equal(stalls.length, 1);
    assert.equal(stalls[0].agent, OLD);
    assert.equal(stalls[0].cardId, CARD);
    assert.equal(stalls[0].minutes, 30);
    assert.equal(stalls[0].stallMin, 20);
    assert.equal(stalls[0].reason, 'no_activity_files_report');
    assert.equal(stallMinOf(store, { 'agents.stallMin': 20 }), 20);
    assert.equal(stallMinOf(store, {}), DEFAULT_STALL_MIN);
  });

  it('пауза/стоп и короткая тишина не считаются зависанием', () => {
    store.measurements.add({ cardId: CARD, agent: OLD, model: MODEL, startTs: T0 });
    const now = new Date(Date.parse(T0) + 30 * 60000);
    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 20 } }).length, 1);
    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 45 } }), []);
    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 20, 'board.stop': true } }), []);

    store.cards.update(CARD, { status: 'suspended', statusReason: 'manual' });
    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 20 } }), []);
    store.cards.update(CARD, { status: 'blocked' });
    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 20 } }), []);
  });

  it('свежие события/действия агента снимают зависание; retired не считается', () => {
    store.measurements.add({ cardId: CARD, agent: OLD, model: MODEL, startTs: T0 });
    const now = new Date(Date.parse(T0) + 30 * 60000);
    store.events.append({ kind: 'stage', ts: new Date(Date.parse(T0) + 15 * 60000).toISOString(), cardId: CARD, agent: OLD, payload: { stage: 'study' } });
    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 20 } }), []);

    store.agents.retire(OLD, T1);
    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 20 } }), []);
  });

  it('свежее изменение файла worktree снимает зависание (lease указывает worktree)', () => {
    const { wt, leaseFile } = makeRepo();
    const file = path.join(wt, 'src', 'app.js');
    fs.writeFileSync(file, 'export const a = 2;\n', 'utf8');
    fs.utimesSync(file, new Date(Date.parse(T0) + 25 * 60000), new Date(Date.parse(T0) + 25 * 60000));
    store.measurements.add({ cardId: CARD, agent: OLD, model: MODEL, startTs: T0 });
    const now = new Date(Date.parse(T0) + 30 * 60000);

    assert.deepEqual(detectStalled({ store, now, settings: { 'agents.stallMin': 20 }, leaseFile }), []);
    fs.utimesSync(file, new Date(T0), new Date(T0));
    const stalls = detectStalled({ store, now, settings: { 'agents.stallMin': 20 }, leaseFile });
    assert.equal(stalls.length, 1);
    assert.equal(normalizeWorktree(stalls[0].worktree), normalizeWorktree(wt));
    assert.ok(stalls[0].files.includes('src/app.js'));
    assert.ok(stalls[0].lastFileChangeAt);
  });
});

describe('handover: перехват в том же worktree без потери работы', () => {
  it('переназначает карточку, переводит lease, закрывает старые замеры и сохраняет оценку/файлы', () => {
    const { repo, wt, leaseFile } = makeRepo();
    fs.writeFileSync(path.join(wt, 'src', 'new-file.js'), 'export const b = 2;\n', 'utf8');
    fs.writeFileSync(path.join(wt, 'src', 'app.js'), 'export const a = 3;\n', 'utf8');
    const m1 = store.measurements.add({
      cardId: CARD, agent: OLD, model: MODEL, startTs: T0, estimateMin: 45, complexity: 3,
      stages: [{ name: 'study', sec: 120 }], stagesSource: 'hooks',
    });
    const m2 = store.measurements.add({ cardId: CARD, agent: OLD, model: MODEL, startTs: T0 });
    writeLiveAgentsSnapshot({ root: repo, rows: [{ name: OLD, status: 'running' }, { name: 'other', status: 'running' }], now: Date.parse(T0) });

    const result = handover({
      store, cardId: CARD, reason: 'нет действий 30 минут', root: repo, now: T1, actor: 'lead', stopSession: true,
    });

    assert.equal(result.ok, true);
    assert.equal(result.fromAgent, OLD);
    assert.equal(result.toAgent, 'coder-2d-6');
    assert.equal(normalizeWorktree(result.worktree), normalizeWorktree(wt));
    assert.equal(result.branch, 'coder-2d-5');
    assert.equal(result.measurementId > 0, true);
    assert.deepEqual(result.closedMeasurementIds.sort((a, b) => a - b), [m1.id, m2.id]);
    assert.ok(result.files.includes('src/app.js'));
    assert.ok(result.files.includes('src/new-file.js'));

    const card = store.cards.get(CARD);
    assert.equal(card.currentAgent, 'coder-2d-6');
    assert.equal(card.currentModel, MODEL);
    assert.equal(card.status, 'running');
    assert.equal(card.columnId, 'in_progress');

    assert.ok(store.agents.get(OLD).retiredAt);
    assert.equal(store.agents.get(OLD).status, 'retired');
    assert.equal(store.agents.get('coder-2d-6').retiredAt, null);

    assert.equal(store.measurements.activeFor(OLD), null);
    const closed1 = store.measurements.get(m1.id);
    assert.equal(closed1.finishTs, T1);
    assert.deepEqual(closed1.stages, [{ name: 'study', sec: 120 }]);
    assert.equal(store.measurements.get(m2.id).finishTs, T1);
    const open = store.measurements.list({ cardId: CARD, open: true });
    assert.equal(open.length, 1);
    assert.equal(open[0].agent, 'coder-2d-6');
    assert.equal(open[0].id, result.measurementId);
    assert.equal(open[0].estimateMin, 45);
    assert.equal(open[0].complexity, 3);
    assert.equal(open[0].startTs, T1);
    assert.deepEqual(busyAgents(store).map((item) => item.name), ['coder-2d-6']);
    const liveReport = collectAgentStatus({ store, now: new Date(T1) });
    assert.deepEqual(liveReport.agents.map((item) => item.name), ['coder-2d-6']);
    assert.deepEqual(liveReport.failures, []);

    const leases = readLeases(leaseFile);
    const lease = leases.find((entry) => normalizeWorktree(entry.worktree) === normalizeWorktree(wt));
    assert.equal(lease.owner, 'coder-2d-6');
    assert.equal(lease.card, CARD);
    assert.equal(lease.heartbeat, T1);

    assert.equal(fs.readFileSync(path.join(wt, 'src', 'app.js'), 'utf8'), 'export const a = 3;\n');
    assert.equal(fs.existsSync(path.join(wt, 'src', 'new-file.js')), true);
    assert.equal(git(['rev-parse', '--abbrev-ref', 'HEAD'], wt), 'coder-2d-5');

    const handoverFile = path.join(repo, 'tmp', 'handover-' + CARD + '.md');
    assert.equal(result.handoverFile, handoverFile);
    const text = fs.readFileSync(handoverFile, 'utf8');
    assert.match(text, /coder-2d-5 → coder-2d-6/);
    assert.match(text, /wt-coder-2d-5/);
    assert.match(text, /src\/new-file\.js/);
    assert.match(text, /нет действий 30 минут/);

    const events = store.events.list({ cardId: CARD, kind: 'agent_handover' });
    assert.equal(events.length, 1);
    assert.equal(events[0].agent, 'coder-2d-6');
    assert.equal(events[0].payload.fromAgent, OLD);
    assert.equal(events[0].payload.toAgent, 'coder-2d-6');
    assert.equal(normalizeWorktree(events[0].payload.worktree), normalizeWorktree(wt));
    assert.equal(events[0].payload.reason, 'нет действий 30 минут');
    assert.deepEqual(events[0].payload.files.sort(), ['src/app.js', 'src/new-file.js']);
    assert.deepEqual(events[0].payload.closedMeasurementIds.sort((a, b) => a - b), [m1.id, m2.id]);
    assert.equal(events[0].payload.measurementId, result.measurementId);
    assert.equal(events[0].payload.handoverFile, handoverFile);
    assert.equal(events[0].payload.stopSession, true);

    assert.deepEqual([...readLiveAgentsSnapshot({ root: repo, now: Date.parse(T1) })], ['other']);
  });

  it('wipCommit создаёт WIP-коммит в той же ветке и не теряет файлы', () => {
    const { repo, wt } = makeRepo();
    fs.writeFileSync(path.join(wt, 'src', 'wip.js'), 'export const wip = true;\n', 'utf8');

    const result = handover({ store, cardId: CARD, reason: 'wip', root: repo, now: T1, wipCommit: true });

    assert.match(result.wipCommit, /^[0-9a-f]{40}$/);
    assert.equal(git(['status', '--porcelain'], wt), '');
    assert.equal(git(['rev-parse', '--abbrev-ref', 'HEAD'], wt), 'coder-2d-5');
    assert.match(git(['log', '-1', '--format=%s'], wt), /chore\(k8001\): wip handover from coder-2d-5/);
    assert.equal(fs.readFileSync(path.join(wt, 'src', 'wip.js'), 'utf8'), 'export const wip = true;\n');
    const event = store.events.list({ cardId: CARD, kind: 'agent_handover' })[0];
    assert.equal(event.payload.wipCommit, result.wipCommit);
    assert.ok(result.handoverText.includes('WIP-коммит'));
  });

  it('после перехвата новый агент коммитит в ту же ветку, старый не живой', () => {
    const { repo, wt } = makeRepo();
    fs.writeFileSync(path.join(wt, 'src', 'app.js'), 'export const a = 7;\n', 'utf8');
    const result = handover({ store, cardId: CARD, reason: 'завис', root: repo, now: T1 });
    const before = git(['rev-parse', 'HEAD'], wt);
    fs.writeFileSync(path.join(wt, 'src', 'done.js'), 'export const done = true;\n', 'utf8');
    git(['add', '-A'], wt);
    git(['commit', '-m', 'feat(k8001): done by new agent'], wt);
    assert.notEqual(git(['rev-parse', 'HEAD'], wt), before);
    assert.equal(git(['rev-parse', '--abbrev-ref', 'HEAD'], wt), 'coder-2d-5');
    assert.equal(git(['status', '--porcelain'], wt), '');
    assert.equal(fs.readFileSync(path.join(wt, 'src', 'done.js'), 'utf8'), 'export const done = true;\n');
    assert.equal(store.cards.get(CARD).currentAgent, result.toAgent);
    assert.ok(store.agents.get(OLD).retiredAt);
    const report = collectAgentStatus({ store, now: new Date(T1) });
    assert.ok(!report.agents.some((item) => item.name === OLD));
    assert.ok(!report.failures.some((item) => item.agent === OLD));
  });

  it('отказы: закрытая карточка, нет агента, сам себе, чужой worktree, лишний агент', () => {
    const failCode = (fn) => {
      try { fn(); } catch (error) { assert.ok(error instanceof HandoverError, String(error)); return error.code; }
      return 'OK';
    };
    assert.equal(failCode(() => handover({ store, cardId: 'nope' })), 'CARD_NOT_FOUND');
    assert.equal(failCode(() => handover({ store, cardId: CARD, toAgent: OLD })), 'HANDOVER_SELF');

    store.cards.update(CARD, { currentAgent: null });
    assert.equal(failCode(() => handover({ store, cardId: CARD })), 'NO_ACTIVE_AGENT');
    store.cards.update(CARD, { currentAgent: OLD });

    const { repo, wt } = makeRepo();
    fs.writeFileSync(path.join(wt, 'x.txt'), 'x', 'utf8');
    assert.equal(failCode(() => handover({ store, cardId: CARD, root: repo, worktree: path.join(repo, 'no-such') })), 'WORKTREE_NOT_FOUND');

    store.cards.create({
      id: 'k8002', columnId: 'in_progress', title: 'Другая', currentAgent: 'coder-other', status: 'running',
    });
    assert.equal(failCode(() => handover({ store, cardId: CARD, root: repo, toAgent: 'coder-other' })), 'AGENT_BUSY');

    store.cards.move(CARD, 'done');
    assert.equal(failCode(() => handover({ store, cardId: CARD, root: repo })), 'CARD_NOT_ACTIVE');
  });

  it('resolveLeaseFile находит lease общего git-каталога; worktreeStatus видит diff', () => {
    const { repo, wt, leaseFile } = makeRepo();
    assert.equal(resolveLeaseFile(repo), leaseFile);
    fs.writeFileSync(path.join(wt, 'src', 'app.js'), 'export const a = 9;\n', 'utf8');
    const status = worktreeStatus(wt);
    assert.equal(status.ok, true);
    assert.equal(status.branch, 'coder-2d-5');
    assert.ok(status.files.some((file) => file.path === 'src/app.js' && file.status === 'M'));
    assert.match(status.diffStat, /src\/app\.js/);
  });
});
describe('tick: зависание видно в тике', () => {
  it('пишет agent_stall раз в окно порога и не пишет для паузы', () => {
    store.measurements.add({ cardId: CARD, agent: OLD, model: MODEL, startTs: T0 });
    const now = new Date(Date.parse(T0) + 30 * 60000);
    const first = tick({ store, now, config: { settings: { 'agents.stallMin': 20 } } })
      .filter((event) => event.kind === 'agent_stall');
    assert.equal(first.length, 1);
    assert.equal(first[0].agent, OLD);
    assert.equal(first[0].cardId, CARD);
    assert.equal(first[0].payload.stallMin, 20);
    assert.equal(first[0].payload.minutes, 30);

    const second = tick({ store, now: new Date(now.getTime() + 60000), config: { settings: { 'agents.stallMin': 20 } } })
      .filter((event) => event.kind === 'agent_stall');
    assert.equal(second.length, 0);

    store.cards.update(CARD, { status: 'suspended', statusReason: 'manual' });
    const paused = tick({ store, now: new Date(now.getTime() + 30 * 60000), config: { settings: { 'agents.stallMin': 20 } } })
      .filter((event) => event.kind === 'agent_stall');
    assert.equal(paused.length, 0);
  });
});

describe('guard/drift: старый агент после перехвата не мёртвый старт', () => {
  it('закрывает открытый start в tasks/metrics-raw.jsonl finish-записью', () => {
    const { repo, wt } = makeRepo();
    fs.mkdirSync(path.join(repo, 'tasks'), { recursive: true });
    const rawFile = path.join(repo, 'tasks', 'metrics-raw.jsonl');
    const rawStart = { kind: 'start', agent: OLD, card: CARD, ts: T0, role: 'coder', model: MODEL, estimate_min: 45, complexity: 3 };
    fs.writeFileSync(rawFile, JSON.stringify(rawStart) + '\n', 'utf8');
    writeLiveAgentsSnapshot({ root: repo, rows: [{ name: OLD, status: 'running' }], now: Date.parse(T0) });
    store.measurements.add({ cardId: CARD, agent: OLD, model: MODEL, startTs: T0, estimateMin: 45, complexity: 3 });

    const result = handover({ store, cardId: CARD, reason: 'завис', root: repo, now: T1 });

    assert.equal(result.legacyRawClosed, 1);
    const records = fs.readFileSync(rawFile, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
    const finish = records.find((record) => record.kind === 'finish');
    assert.ok(finish);
    assert.equal(finish.start_ts, T0);
    assert.equal(finish.agent, OLD);
    assert.equal(finish.card, CARD);
    assert.equal(finish.total_min, 30);
    assert.equal(finish.estimate_min, 45);
    assert.equal(finish.complexity, 3);

    const summary = openTimerSummary(records, { staleMin: 15, now: Date.parse(T1), activeAgents: new Set() });
    assert.equal(summary.open, 0);
    assert.equal(summary.live, 0);
    assert.equal(summary.stale, 0);
    assert.deepEqual(readLeases(leaseFileIn(path.join(repo, '.git'))).map((lease) => lease.owner), ['coder-2d-6']);
    assert.equal(fs.existsSync(wt), true);
  });
});
