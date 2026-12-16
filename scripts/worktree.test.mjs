// Тесты scripts/worktree.mjs: изолированное дерево для второго кодера (H25).
// Изоляция — то, что спасает диффы от смешивания (ретро 37, 40, 42, 43). Если worktree
// создаётся без node_modules или не удаляется, агент не может гонять тесты, а дерево копится.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let base = null;
let repo = null;

function makeRepo() {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'wtbase-'));
  repo = path.join(base, 'proj');
  fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'node_modules', 'x.js'), 'module.exports = 1;\n', 'utf8');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'x\n', 'utf8');
  fs.writeFileSync(path.join(repo, '.env'), 'JWT_SECRET=t\n', 'utf8');
  copyScriptsFixture(repo, ['worktree.mjs', 'install-hooks.mjs', 'worktree-lease.mjs', 'coder-pool.mjs']);
  execFileSync('bash', ['-lc', 'git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m base'], { cwd: repo, encoding: 'utf8' });
  return repo;
}

/** origin (bare) + main, чтобы sync проверял настоящий fetch/merge, а не локальную ветку. */
function addOrigin() {
  const origin = path.join(base, 'origin.git');
  execFileSync('git', ['init', '--bare', '-q', origin], { cwd: base, encoding: 'utf8' });
  execFileSync('git', ['branch', '-M', 'main'], { cwd: repo, encoding: 'utf8' });
  execFileSync('git', ['remote', 'add', 'origin', origin], { cwd: repo, encoding: 'utf8' });
  execFileSync('git', ['push', '-q', '-u', 'origin', 'main'], { cwd: repo, encoding: 'utf8' });
  return origin;
}

function run(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/worktree.mjs', ...args], { cwd: repo, encoding: 'utf8', timeout: 90000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('worktree.mjs', () => {
  beforeEach(() => {
    base = null;
    repo = null;
  });
  afterEach(() => {
    if (base && fs.existsSync(base)) fs.rmSync(base, { recursive: true, force: true });
    base = null;
    repo = null;
  });

  it('add создаёт worktree, линкует node_modules и копирует .env', () => {
    makeRepo();
    const wt = path.join(base, 'wt-probe');
    const r = run(['add', 'probe']);
    expect(r.code).toBe(0);
    expect(fs.existsSync(wt)).toBe(true);
    expect(fs.existsSync(path.join(wt, 'node_modules'))).toBe(true);
    expect(fs.existsSync(path.join(wt, '.env'))).toBe(true);
    expect(fs.readFileSync(path.join(wt, '.env'), 'utf8')).toContain('JWT_SECRET');
  });

  it('в выводе есть строка для брифа «Изоляция: worktree»', () => {
    makeRepo();
    const r = run(['add', 'probe']);
    expect(r.out).toMatch(/Изоляция: worktree/);
  });

  it('remove удаляет worktree и ветку', () => {
    makeRepo();
    const wt = path.join(base, 'wt-probe');
    run(['add', 'probe']);
    expect(fs.existsSync(wt)).toBe(true);
    const r = run(['remove', 'probe']);
    expect(r.code).toBe(0);
    expect(fs.existsSync(wt)).toBe(false);
  });

  it('повторный add не падает (идемпотентность)', () => {
    makeRepo();
    expect(run(['add', 'probe']).code).toBe(0);
    expect(run(['add', 'probe']).code).toBe(0);
  });

  it('sync подтягивает origin/main в worktree', () => {
    makeRepo();
    addOrigin();
    run(['add', 'probe']);
    const wt = path.join(base, 'wt-probe');
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n', 'utf8');
    execFileSync('bash', ['-lc', 'git add -A && git commit -q --no-verify -m "main: later" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
    expect(fs.existsSync(path.join(wt, 'later.txt'))).toBe(false);
    const r = run(['sync', 'probe']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/отставание 1 -> 0/);
    expect(fs.existsSync(path.join(wt, 'later.txt'))).toBe(true);
  });

  it('sync делает fetch до расчёта: устаревший origin/main не даёт ложное «отставание 0»', () => {
    makeRepo();
    addOrigin();
    run(['add', 'probe']);
    const wt = path.join(base, 'wt-probe');
    const stale = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: wt, encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(repo, 'b.txt'), 'b\n', 'utf8');
    execFileSync('bash', ['-lc', 'git add -A && git commit -q --no-verify -m "main: b" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
    // откатываем remote-tracking ref назад: так выглядит worktree, который давно не делал fetch
    execFileSync('git', ['update-ref', 'refs/remotes/origin/main', stale], { cwd: wt, encoding: 'utf8' });
    const r = run(['sync', 'probe']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/отставание 1 -> 0/);
    expect(fs.existsSync(path.join(wt, 'b.txt'))).toBe(true);
  });

  it('sync отказывает при грязном дереве worktree и не мержит', () => {
    makeRepo();
    addOrigin();
    run(['add', 'probe']);
    const wt = path.join(base, 'wt-probe');
    fs.writeFileSync(path.join(wt, 'dirty.txt'), 'x\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n', 'utf8');
    execFileSync('bash', ['-lc', 'git add -A && git commit -q --no-verify -m "main: later" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
    const r = run(['sync', 'probe']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/отказ: .*незакоммиченных/);
    expect(fs.existsSync(path.join(wt, 'later.txt'))).toBe(false);
  });

  it('sync на актуальном worktree ничего не делает', () => {
    makeRepo();
    addOrigin();
    run(['add', 'probe']);
    const r = run(['sync', 'probe']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/отставание 0/);
  });

  it('sync без worktree - понятная ошибка', () => {
    makeRepo();
    const r = run(['sync', 'nope']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/worktree не найден/);
  });

  it('без имени печатает использование и не падает с ошибкой', () => {
    makeRepo();
    const r = run([]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/использование/);
  });
});
