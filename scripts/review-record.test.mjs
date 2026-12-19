import { test, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { approveProblems, recordReview, validate } from './review-record.mjs';
import { sealTree, unsealTree, writeReviewManifest } from './lib/review-readonly.mjs';
import { cleanupAll } from '../dsh-orchestrator/testlib/temp.mjs';

const fresh = () => join(mkdtempSync(join(tmpdir(), 'review-')), 'reviews.jsonl');
const lines = (file) => readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);

const sealed = [];
const snapshot = ({ card = 'k1', commit = 'abc' } = {}) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'review-snap-')), 'snap');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  writeReviewManifest(dir, { card, commit, reviewer: 'review-1' });
  sealTree(dir);
  sealed.push(dir);
  return dir;
};
const metrics = (records = []) => {
  const file = join(mkdtempSync(join(tmpdir(), 'review-metrics-')), 'metrics.jsonl');
  writeFileSync(file, records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : ''));
  return file;
};
const cli = (args) => spawnSync(process.execPath, ['scripts/review-record.mjs', ...args], { encoding: 'utf8' });

/** k4328: коммит-фикстура в temp git-репозитории (review-record читает файлы коммита из git). */
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const repo = ({ files = ['src/a.ts'] } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'review-repo-'));
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 't@t');
  git(dir, 'config', 'user.name', 't');
  for (const f of files) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), 'x\n');
  }
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'test: commit');
  return { dir, commit: git(dir, 'rev-parse', 'HEAD') };
};

/** k4328: evidence-фикстура того же формата, что пишет scripts/review-tests.mjs. */
const evidence = (over = {}) => ({
  version: 1,
  card: 'k1',
  commit: 'a'.repeat(40),
  at: new Date().toISOString(),
  source: 'D:/repo',
  sides: ['frontend'],
  runs: [{
    side: 'frontend', command: 'npm run test', exitCode: 0, timedOut: false, durationSec: 6,
    testFiles: 315, tests: 2485, passed: 2485, failed: 0, skipped: 0,
  }],
  ok: true,
  ...over,
});
const evidenceFile = (ev) => {
  const file = join(mkdtempSync(join(tmpdir(), 'review-ev-')), 'evidence.json');
  writeFileSync(file, typeof ev === 'string' ? ev : JSON.stringify(ev), 'utf8');
  return file;
};

afterEach(() => {
  for (const dir of sealed.splice(0)) { try { unsealTree(dir); } catch { /* уже снят */ } }
  // k5921: свежие temp-каталоги теста (review-*, review-snap-*, review-repo-*) убираются сразу, не до afterAll.
  cleanupAll();
});

const requireExists = (file) => {
  try { readFileSync(file); return true; } catch { return false; }
};


test('approve пишется одной JSONL-строкой', () => {
  const file = fresh();
  const r = recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', notes: 'ок', commit: 'abc' });
  assert.equal(r.written, true);
  assert.equal(lines(file).length, 1);
  assert.equal(JSON.parse(lines(file)[0]).verdict, 'approve');
});

test('block пишется', () => {
  const file = fresh();
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'block', notes: 'нет', commit: 'abc' });
  assert.equal(JSON.parse(lines(file)[0]).verdict, 'block');
});

test('идемпотентность по card+commit', () => {
  const file = fresh();
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', commit: 'abc' });
  const second = recordReview({ file, card: 'k1', reviewer: 'r2', verdict: 'block', commit: 'abc' });
  assert.equal(second.written, false);
  assert.equal(lines(file).length, 1);
});

test('другой commit пишется отдельно', () => {
  const file = fresh();
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', commit: 'abc' });
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', commit: 'def' });
  assert.equal(lines(file).length, 2);
});

test('k4328: tests пишется в строку журнала', () => {
  const file = fresh();
  recordReview({ file, card: 'k1', reviewer: 'r1', verdict: 'approve', commit: 'abc', tests: { sides: ['frontend'] } });
  assert.deepEqual(JSON.parse(lines(file)[0]).tests, { sides: ['frontend'] });
});

test('валидация ловит плохой verdict', () => {
  assert.equal(validate({ card: 'k1', reviewer: 'r1', verdict: 'maybe', commit: 'abc' }).length, 1);
});

test('валидация требует card и commit', () => {
  assert.equal(validate({ reviewer: 'r1', verdict: 'approve' }).length, 2);
});

test('CLI без --card завершается кодом 1', () => {
  assert.throws(() => execFileSync(process.execPath, ['scripts/review-record.mjs', '--verdict', 'approve'], { stdio: 'pipe' }));
});

test('approveProblems: без снимка и evidence approve не проходит, с целым снимком и evidence - проходит', () => {
  const commit = 'a'.repeat(40);
  const rec = { card: 'k1', reviewer: 'review-1', verdict: 'approve', commit };
  const first = approveProblems({ rec }).join(' ');
  assert.match(first, /--review-dir/);
  assert.match(first, /--tests/);
  assert.deepEqual(approveProblems({
    rec: { ...rec, reviewDir: 'snap', testsFile: 'ev.json' },
    snapshot: { ok: true, manifest: { commit } },
    testEvidence: evidence({ commit }),
    changedFiles: ['src/a.ts'],
  }), []);
});

test('approveProblems: ревьюер, стартовавший кодером по карточке, approve не даёт', () => {
  const commit = 'a'.repeat(40);
  const rec = { card: 'k1', reviewer: 'review-1', verdict: 'approve', commit, reviewDir: 'snap', testsFile: 'ev.json' };
  const problems = approveProblems({
    rec,
    snapshot: { ok: true, manifest: { commit } },
    coderStarts: [{ card: 'k1', agent: 'review-1' }],
    testEvidence: evidence({ commit }),
    changedFiles: ['src/a.ts'],
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /уже кодил/);
});

test('approveProblems: коммит трогает backend, а evidence только frontend - отказ', () => {
  const commit = 'a'.repeat(40);
  const problems = approveProblems({
    rec: { card: 'k1', reviewer: 'review-1', verdict: 'approve', commit, reviewDir: 'snap', testsFile: 'ev.json' },
    snapshot: { ok: true, manifest: { commit } },
    testEvidence: evidence({ commit }),
    changedFiles: ['backend/src/main/java/A.java'],
  });
  assert.match(problems.join(' '), /нет стороны backend/);
});

test('CLI: approve без --review-dir отклоняется и не пишется', () => {
  const file = fresh();
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', 'abc', '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--review-dir/);
  assert.equal(requireExists(file), false);
});

test('CLI: approve из изменённого снимка отклоняется', () => {
  const file = fresh();
  const dir = snapshot();
  const target = join(dir, 'a.txt');
  chmodSync(target, 0o666);
  writeFileSync(target, 'hack\n');
  chmodSync(target, 0o444);
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', 'abc', '--review-dir', dir, '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /изменилось/);
  assert.equal(requireExists(file), false);
});

test('CLI: approve от того, кто стартовал кодером, отклоняется', () => {
  const file = fresh();
  const { dir: source, commit } = repo();
  const dir = snapshot({ commit });
  const m = metrics([{ kind: 'start', card: 'k1', agent: 'review-1', role: 'coder' }]);
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', commit, '--review-dir', dir, '--tests', evidenceFile(evidence({ commit })), '--from', source, '--out', file, '--metrics', m]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /уже кодил/);
  assert.equal(requireExists(file), false);
});

test('CLI: approve из целого снимка пишется с evidence (reviewDir, treeHash, tests)', () => {
  const file = fresh();
  const { dir: source, commit } = repo();
  const dir = snapshot({ commit });
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', commit, '--review-dir', dir, '--tests', evidenceFile(evidence({ commit })), '--from', source, '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(lines(file)[0]);
  assert.equal(rec.verdict, 'approve');
  assert.ok(rec.reviewDir);
  assert.match(rec.treeHash, /^[0-9a-f]{64}$/);
  assert.deepEqual(rec.tests.sides, ['frontend']);
  assert.equal(rec.tests.runs[0].passed, 2485);
});

test('CLI: approve без evidence отклоняется', () => {
  const file = fresh();
  const { dir: source, commit } = repo();
  const dir = snapshot({ commit });
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', commit, '--review-dir', dir, '--from', source, '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--tests/);
  assert.equal(requireExists(file), false);
});

test('CLI: approve с evidence чужого коммита отклоняется', () => {
  const file = fresh();
  const { dir: source, commit } = repo();
  const dir = snapshot({ commit });
  const foreign = evidenceFile(evidence({ commit: 'b'.repeat(40) }));
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', commit, '--review-dir', dir, '--tests', foreign, '--from', source, '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /evidence по коммиту/);
  assert.equal(requireExists(file), false);
});

test('CLI: approve с мусорным evidence отклоняется', () => {
  const file = fresh();
  const { dir: source, commit } = repo();
  const dir = snapshot({ commit });
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', commit, '--review-dir', dir, '--tests', evidenceFile('не json'), '--from', source, '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /evidence не прочитан/);
  assert.equal(requireExists(file), false);
});

test('CLI: approve с красным прогоном в evidence отклоняется', () => {
  const file = fresh();
  const { dir: source, commit } = repo();
  const dir = snapshot({ commit });
  const red = evidence({
    commit,
    ok: false,
    runs: [{ side: 'frontend', command: 'npm run test', exitCode: 1, timedOut: false, durationSec: 6, testFiles: 315, tests: 2485, passed: 2484, failed: 1, skipped: 0 }],
  });
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', commit, '--review-dir', dir, '--tests', evidenceFile(red), '--from', source, '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ok ≠ true|красный/);
  assert.equal(requireExists(file), false);
});

test('CLI: block принимается без evidence (гейт только для approve)', () => {
  const file = fresh();
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'block', '--commit', 'abc', '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(lines(file)[0]).verdict, 'block');
});
