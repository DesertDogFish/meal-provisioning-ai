// k2099: режимы среза в метрике итерации - запись/чтение mode, агрегация, старый формат.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function project(raw) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'tasks'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'metric.mjs'), path.join(dir, 'scripts', 'metric.mjs'));
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
}

function run(args = []) {
  execFileSync('node', ['scripts/metric.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  return fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8');
}

const START = { kind: 'start', ts: '2026-12-12T10:00:00Z', agent: 'a1', card: 'k1' };

describe('metric.mjs: режимы среза', () => {
  beforeEach(() => { dir = null; });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('mode строкой и массивом: минуты складываются, массив делится поровну', () => {
    project([
      START,
      { kind: 'stage', ts: '2026-12-12T10:05:00Z', agent: 'a1', name: 'implement', mode: ['code', 'plan'], sec: 600 },
      { kind: 'stage', ts: '2026-12-12T10:10:00Z', agent: 'a1', name: 'tests', mode: 'tests', sec: 300 },
      { kind: 'stage', ts: '2026-12-12T10:12:00Z', agent: 'a1', name: 'blocked', sec: 120 },
    ]);
    const line = run(['--card', 'k1']);
    expect(line).toContain('[режимы: code 5 · plan 5 · tests 5 · unknown 2]');
  });

  it('старый формат без mode не ломается: unknown', () => {
    project([START, { kind: 'stage', ts: '2026-12-12T10:10:00Z', agent: 'a1', name: 'implement', sec: 600 }]);
    expect(run(['--card', 'k1'])).toContain('[режимы: unknown 10]');
  });

  it('--stages-na: явное «не применимо»', () => {
    project([START]);
    expect(run(['--card', 'k1', '--stages-na'])).toContain('[режимы: не применимо]');
  });
});
