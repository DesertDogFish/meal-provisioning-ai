// k2099: режимы среза пишутся в stage-запись metrics-raw (и не пишутся, если не заданы).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { afterEach, describe, expect, it } from 'vitest';

let dir = null;

function project() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atm-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'tasks'));
  copyScriptsFixture(dir, ['agent-timer.mjs', 'blocked-reasons.mjs', 'mode-guard.mjs', 'process-budget.mjs']);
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

  // k3007: бриф объявил режимы среза - этап без режима портит журнал для ВСЕХ итераций
  // (guard видит его при каждом закрытии), поэтому запись отклоняется сразу.
  it('бриф объявил режимы: stage без --mode отклоняется, с --mode и blocked пишутся', () => {
    project();
    fs.mkdirSync(path.join(dir, 'tmp'));
    fs.writeFileSync(path.join(dir, 'tmp', 'brief.md'), '## Режим среза: code\n', 'utf8');
    run(['start', '--card', 'k1', '--agent', 'a1', '--brief', 'tmp/brief.md', '--complexity', '2']);
    expect(() => run(['stage', '--agent', 'a1', '--name', 'implement', '--sec', '60'])).toThrow();
    expect(raw().filter((r) => r.kind === 'stage')).toEqual([]);
    run(['stage', '--agent', 'a1', '--name', 'implement', '--sec', '60', '--mode', 'code']);
    run(['stage', '--agent', 'a1', '--name', 'blocked', '--reason', 'docker', '--sec', '30']);
    const stages = raw().filter((r) => r.kind === 'stage');
    expect(stages.map((r) => [r.name, r.mode])).toEqual([['implement', ['code']], ['blocked', undefined]]);
  });
});
