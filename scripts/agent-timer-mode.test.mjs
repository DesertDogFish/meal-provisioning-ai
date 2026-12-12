// k2099: режимы среза пишутся в stage-запись metrics-raw (и не пишутся, если не заданы).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function project() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atm-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'tasks'));
  for (const f of ['agent-timer.mjs', 'blocked-reasons.mjs']) {
    fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'scripts', f));
  }
}

const run = (args) => execFileSync('node', ['scripts/agent-timer.mjs', ...args], { cwd: dir, encoding: 'utf8' });
const raw = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

describe('agent-timer stage: mode', () => {
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('--mode code,tests пишется массивом', () => {
    project();
    run(['stage', '--agent', 'a1', '--name', 'implement', '--sec', '60', '--mode', 'code,tests']);
    expect(raw()[0].mode).toEqual(['code', 'tests']);
  });

  it('без --mode поля нет (старый формат)', () => {
    project();
    run(['stage', '--agent', 'a1', '--name', 'implement', '--sec', '60']);
    expect('mode' in raw()[0]).toBe(false);
  });
});
