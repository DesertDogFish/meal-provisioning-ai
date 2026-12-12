import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function makeProject() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  for (const f of ['agent-timer.mjs', 'blocked-reasons.mjs']) {
    fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'scripts', f));
  }
  return dir;
}
function run(args) {
  return execFileSync('node', ['scripts/agent-timer.mjs', ...args], { cwd: dir, encoding: 'utf8' });
}
const records = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l));

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('agent-timer: branch/worktree ревьюемого (k2089)', () => {
  it('start сохраняет ветку и worktree, finish переносит их в замер', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'rev-1', '--role', 'reviewer', '--branch', 'feat/x', '--worktree', '../wt-x']);
    run(['finish', '--agent', 'rev-1', '--outcome', 'PASS']);
    const [start, finish] = records();
    expect(start).toMatchObject({ kind: 'start', branch: 'feat/x', worktree: '../wt-x' });
    expect(finish).toMatchObject({ kind: 'finish', branch: 'feat/x', worktree: '../wt-x' });
  });

  it('без флагов - пустые строки, а не undefined', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'coder-1']);
    expect(records()[0]).toMatchObject({ branch: '', worktree: '' });
  });
});
