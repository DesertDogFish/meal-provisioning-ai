// k5984: ворота CI-пуша в бандле - те же правила, что у продуктового pre-push (k4373):
// красный CI запрещает пуш, кроме пуша с CI-фиксом; чужая ветка не судится.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { commitsInRange, gate, resolvePushRange } from './ci-gate.mjs';

const RED = {
  red: true, conclusion: 'failure', jobs: ['Frontend Tests', 'Process Guard'],
  sha: 'a'.repeat(40), at: new Date().toISOString(),
};
const GREEN = { ...RED, red: false, conclusion: 'success', jobs: [] };

let dir = null;
const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const commit = (message) => {
  fs.appendFileSync(path.join(dir, 'file.txt'), message + '\n');
  git('add', '.');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
};
const pushLine = (local, remote, branch = 'dev') => `refs/heads/${branch} ${local} refs/heads/${branch} ${remote}`;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-gate-'));
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  fs.writeFileSync(path.join(dir, 'file.txt'), 'x\n');
  git('add', '.');
  git('commit', '-q', '-m', 'chore: init');
  git('checkout', '-q', '-b', 'dev');
});

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('ci-gate: диапазон пуша', () => {
  it('refs чужой ветки - пропуск, своей - remote..local', () => {
    const head = git('rev-parse', 'HEAD');
    assert.match(resolvePushRange({ refsInput: pushLine(head, head, 'main'), branch: 'dev', cwd: dir }).skip, /не в ветку цикла dev/);
    const range = resolvePushRange({ refsInput: pushLine(head, head), branch: 'dev', cwd: dir });
    assert.equal(range.localSha, head);
    assert.equal(range.remoteSha, head);
  });

  it('ручной прогон: судится текущая ветка цикла, иначе пропуск', () => {
    const gitStub = (args) => (args[0] === 'rev-parse' && args[1] === '--abbrev-ref' ? 'dev' : 'sha');
    assert.deepEqual(resolvePushRange({ branch: 'dev', cwd: dir, git: gitStub }), { remoteSha: 'sha', localSha: 'sha' });
    const other = (args) => (args[1] === '--abbrev-ref' ? 'feature' : 'sha');
    assert.match(resolvePushRange({ branch: 'dev', cwd: dir, git: other }).skip, /не ветка цикла dev/);
  });

  it('коммиты диапазона: sha и сообщение, пустой диапазон - пусто', () => {
    const base = git('rev-parse', 'HEAD');
    const next = commit('fix(k1): правка');
    const commits = commitsInRange(base, next, dir);
    assert.equal(commits.length, 1);
    assert.equal(commits[0].sha, next);
    assert.match(commits[0].message, /fix\(k1\): правка/);
    assert.deepEqual(commitsInRange(next, next, dir), []);
    assert.equal(commitsInRange('', next, dir), null);
  });
});

describe('ci-gate: решение по статусу', () => {
  it('красный CI без фикса - exit 1 и упавшие job-ы в тексте', () => {
    const head = git('rev-parse', 'HEAD');
    const r = gate({ refsInput: pushLine(head, head), cwd: dir, branch: 'dev', status: { ...RED, sha: head } });
    assert.equal(r.code, 1);
    assert.match(r.lines.join('\n'), /Frontend Tests/);
    assert.match(r.lines.join('\n'), /ci-red/);
  });

  it('красный CI + коммит ci-red в диапазоне - exit 0', () => {
    const base = git('rev-parse', 'HEAD');
    const fix = commit('fix(k4373): ci-red: гейт pre-push');
    const r = gate({ refsInput: pushLine(fix, base), cwd: dir, branch: 'dev', status: { ...RED, sha: base } });
    assert.equal(r.code, 0);
    assert.match(r.lines.join('\n'), /CI-фикс/);
  });

  it('зелёный статус и отсутствие статуса - exit 0', () => {
    const head = git('rev-parse', 'HEAD');
    assert.equal(gate({ refsInput: pushLine(head, head), cwd: dir, branch: 'dev', status: { ...GREEN, sha: head } }).code, 0);
    const none = gate({ refsInput: pushLine(head, head), cwd: dir, branch: 'dev', status: null });
    assert.equal(none.code, 0);
    assert.match(none.lines.join('\n'), /не блокирует/);
  });

  it('статус от другого коммита - exit 0 (мягко)', () => {
    const head = git('rev-parse', 'HEAD');
    assert.equal(gate({ refsInput: pushLine(head, head), cwd: dir, branch: 'dev', status: { ...RED, sha: 'f'.repeat(40) } }).code, 0);
  });
});
