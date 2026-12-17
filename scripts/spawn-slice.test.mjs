// k4579: spawn-slice - один запуск потока: бриф с изоляцией → замер → spawn-guard → dispatch.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SPAWN = path.join(ROOT, 'scripts', 'spawn-slice.mjs');
let dir = null;

const NL = 'String.fromCharCode(10)';

function writeStub(name, body) {
  fs.writeFileSync(path.join(dir, 'scripts', name), body, 'utf8');
}

/** Мини-проект: заглушки всех шагов пишут свои артефакты в tmp/ и tasks/. */
function makeProject({ guardCode = 0, guardText = 'запуск coder-x разрешён' } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-slice-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  writeStub('brief.mjs', `import fs from 'node:fs';
const argv = process.argv.slice(2);
const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : ''; };
fs.mkdirSync('tmp', { recursive: true });
fs.writeFileSync(get('out'), ['сгенерировано brief.mjs', '# Бриф', 'Гипотеза цикла: H1', ''].join(${NL}));
`);
  writeStub('agent-timer.mjs', `import fs from 'node:fs';
const argv = process.argv.slice(2);
const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : ''; };
fs.mkdirSync('tasks', { recursive: true });
fs.appendFileSync('tasks/metrics-raw.jsonl', JSON.stringify({ kind: 'start', agent: get('agent'), card: get('card'), model: get('model'), role: get('role'), brief: get('brief') }) + ${NL});
`);
  writeStub('spawn-guard.mjs', `console.log(${JSON.stringify(guardText)}); process.exit(${guardCode});`);
  writeStub('dispatch.mjs', `import fs from 'node:fs';
const argv = process.argv.slice(2);
const get = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : ''; };
fs.mkdirSync('tmp', { recursive: true });
fs.writeFileSync('tmp/dispatch-' + get('agent') + '.json', JSON.stringify({ agent: get('agent'), card: get('card'), brief: get('brief') }));
console.log('PROMPT для ' + get('agent'));
`);
  return dir;
}

const run = (args, dirOverride = dir) => {
  try {
    const out = execFileSync(process.execPath, [SPAWN, ...args], { cwd: dirOverride, encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
};

const baseArgs = ['--agent', 'coder-x', '--card', 'k1', '--model', 'test/model', '--worktree', 'D:/wt/x'];

const starts = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));

describe('spawn-slice.mjs', () => {
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('один вызов: бриф с изоляцией, открытый замер, dispatch и prompt', () => {
    makeProject();
    const r = run(baseArgs);
    expect(r.code).toBe(0);
    const brief = fs.readFileSync(path.join(dir, 'tmp', 'brief-coder-x.md'), 'utf8');
    expect(brief).toContain('Изоляция: worktree D:/wt/x');
    const started = starts();
    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({ kind: 'start', agent: 'coder-x', card: 'k1', model: 'test/model', role: 'coder' });
    expect(fs.existsSync(path.join(dir, 'tmp', 'dispatch-coder-x.json'))).toBe(true);
    expect(r.out).toContain('PROMPT для coder-x');
  });

  it('повторный вызов не плодит старты', () => {
    makeProject();
    expect(run(baseArgs).code).toBe(0);
    expect(run(baseArgs).code).toBe(0);
    expect(starts()).toHaveLength(1);
  });

  it('красный spawn-guard: отказ его текстом, dispatch не вызван', () => {
    makeProject({ guardCode: 1, guardText: '✗ нет открытого замера для coder-x' });
    const r = run(baseArgs);
    expect(r.code).toBe(1);
    expect(r.out).toContain('✗ нет открытого замера для coder-x');
    expect(fs.existsSync(path.join(dir, 'tmp', 'dispatch-coder-x.json'))).toBe(false);
  });

  it('--json отдаёт пути артефактов и prompt', () => {
    makeProject();
    const r = run([...baseArgs, '--json']);
    expect(r.code).toBe(0);
    const parsed = JSON.parse(r.out);
    expect(parsed).toMatchObject({
      agent: 'coder-x',
      card: 'k1',
      brief: path.join('tmp', 'brief-coder-x.md'),
      dispatch: path.join('tmp', 'dispatch-coder-x.json'),
      timer: 'started',
    });
    expect(parsed.prompt).toContain('PROMPT для coder-x');
  });

  it('без --model отказ до запуска шагов', () => {
    makeProject();
    const r = run(['--agent', 'coder-x', '--card', 'k1']);
    expect(r.code).toBe(2);
    expect(r.out).toContain('--model');
  });
});
