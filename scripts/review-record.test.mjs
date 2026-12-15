import { test, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { approveProblems, recordReview, validate } from './review-record.mjs';
import { sealTree, unsealTree, writeReviewManifest } from './lib/review-readonly.mjs';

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

afterEach(() => {
  for (const dir of sealed.splice(0)) { try { unsealTree(dir); } catch { /* уже снят */ } }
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

test('валидация ловит плохой verdict', () => {
  assert.equal(validate({ card: 'k1', reviewer: 'r1', verdict: 'maybe', commit: 'abc' }).length, 1);
});

test('валидация требует card и commit', () => {
  assert.equal(validate({ reviewer: 'r1', verdict: 'approve' }).length, 2);
});

test('CLI без --card завершается кодом 1', () => {
  assert.throws(() => execFileSync(process.execPath, ['scripts/review-record.mjs', '--verdict', 'approve'], { stdio: 'pipe' }));
});
test('approveProblems: без снимка approve не проходит, с целым - проходит', () => {
  const rec = { card: 'k1', reviewer: 'review-1', verdict: 'approve', commit: 'abc' };
  assert.match(approveProblems({ rec }).join(' '), /--review-dir/);
  assert.deepEqual(approveProblems({ rec: { ...rec, reviewDir: 'snap' }, snapshot: { ok: true } }), []);
});

test('approveProblems: ревьюер, стартовавший кодером по карточке, approve не даёт', () => {
  const rec = { card: 'k1', reviewer: 'review-1', verdict: 'approve', commit: 'abc', reviewDir: 'snap' };
  const problems = approveProblems({ rec, snapshot: { ok: true }, coderStarts: [{ card: 'k1', agent: 'review-1' }] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /уже кодил/);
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
  const dir = snapshot();
  const m = metrics([{ kind: 'start', card: 'k1', agent: 'review-1', role: 'coder' }]);
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', 'abc', '--review-dir', dir, '--out', file, '--metrics', m]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /уже кодил/);
  assert.equal(requireExists(file), false);
});

test('CLI: approve из целого снимка пишется с evidence (reviewDir, treeHash)', () => {
  const file = fresh();
  const dir = snapshot();
  const r = cli(['--card', 'k1', '--reviewer', 'review-1', '--verdict', 'approve', '--commit', 'abc', '--review-dir', dir, '--out', file, '--metrics', metrics()]);
  assert.equal(r.status, 0);
  const rec = JSON.parse(lines(file)[0]);
  assert.equal(rec.verdict, 'approve');
  assert.ok(rec.reviewDir);
  assert.match(rec.treeHash, /^[0-9a-f]{64}$/);
});
