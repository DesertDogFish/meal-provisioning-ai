// Тесты scripts/worktree.mjs: изолированное дерево для второго кодера (H25).
// Изоляция — то, что спасает диффы от смешивания (ретро 37, 40, 42, 43). Если worktree
// создаётся без node_modules или не удаляется, агент не может гонять тесты, а дерево копится.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from '../../testlib/fixtures.mjs';
import { afterEach, beforeEach, it } from 'node:test';
import { expect } from '../../testlib/expect.mjs';

import { bashPath, describeBash } from '../../testlib/test-bash.mjs';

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
  copyScriptsFixture(repo, ['worktree.mjs', 'install-hooks.mjs', 'worktree-lease.mjs', 'coder-pool.mjs', 'review-checkout.mjs']);
  execFileSync(bashPath(), ['-lc', 'git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m base'], { cwd: repo, encoding: 'utf8' });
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

describeBash('worktree.mjs', () => {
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
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q --no-verify -m "main: later" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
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
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q --no-verify -m "main: b" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
    // откатываем remote-tracking ref назад: так выглядит worktree, который давно не делал fetch
    execFileSync('git', ['update-ref', 'refs/remotes/origin/main', stale], { cwd: wt, encoding: 'utf8' });
    const r = run(['sync', 'probe']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/отставание 1 -> 0/);
    expect(fs.existsSync(path.join(wt, 'b.txt'))).toBe(true);
  });

  it('sync отказывает при грязном tracked-файле worktree и не мержит', () => {
    makeRepo();
    addOrigin();
    run(['add', 'probe']);
    const wt = path.join(base, 'wt-probe');
    fs.appendFileSync(path.join(wt, 'a.txt'), 'dirty\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n', 'utf8');
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q --no-verify -m "main: later" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
    const r = run(['sync', 'probe']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/отказ: .*незакоммиченных/);
    expect(fs.existsSync(path.join(wt, 'later.txt'))).toBe(false);
  });

  it('k4645 #16: sync паркует untracked в tmp/parked вместо отказа и мержит', () => {
    makeRepo();
    addOrigin();
    run(['add', 'probe']);
    const wt = path.join(base, 'wt-probe');
    fs.writeFileSync(path.join(wt, 'черновик отчёта.txt'), 'keep me\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n', 'utf8');
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q --no-verify -m "main: later" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
    const r = run(['sync', 'probe']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/запаркован: черновик отчёта\.txt/);
    expect(fs.existsSync(path.join(wt, 'черновик отчёта.txt'))).toBe(false);
    expect(fs.existsSync(path.join(wt, 'later.txt'))).toBe(true);
    const parkedRoot = path.join(wt, 'tmp', 'parked');
    const stamp = fs.readdirSync(parkedRoot)[0];
    expect(fs.readFileSync(path.join(parkedRoot, stamp, 'черновик отчёта.txt'), 'utf8')).toBe('keep me\n');
  });

  it('k4645 #16: sync --keep-untracked оставляет untracked на месте и мержит', () => {
    makeRepo();
    addOrigin();
    run(['add', 'probe']);
    const wt = path.join(base, 'wt-probe');
    fs.writeFileSync(path.join(wt, 'kept.txt'), 'kept\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'later.txt'), 'later\n', 'utf8');
    execFileSync(bashPath(), ['-lc', 'git add -A && git commit -q --no-verify -m "main: later" && git push -q --no-verify origin main'], { cwd: repo, encoding: 'utf8' });
    const r = run(['sync', 'probe', '--keep-untracked']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/оставлены на месте/);
    expect(fs.existsSync(path.join(wt, 'kept.txt'))).toBe(true);
    expect(fs.existsSync(path.join(wt, 'later.txt'))).toBe(true);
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

/* ---------- k4413: prune - уборка worktree, снимков ревью и tmp ---------- */

/** Junction node_modules: на Windows - junction, иначе симлинк на каталог. */
function linkNodeModules(dir, target) {
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(target, path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
}

/** Состарить файл/каталог на days - возраст в prune читается по mtime. */
function setAge(target, days) {
  const t = new Date(Date.now() - days * 86400000);
  fs.utimesSync(target, t, t);
}

const gitRun = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const releaseLease = (dir, owner) => execFileSync('node', ['scripts/worktree-lease.mjs', 'release', '--worktree', dir, '--owner', owner], { cwd: repo, encoding: 'utf8' });

/** Каталог-сирота с junction node_modules на основное дерево. */
function orphanDir(name) {
  const dir = path.join(base, name);
  linkNodeModules(dir, path.join(repo, 'node_modules'));
  fs.writeFileSync(path.join(dir, 'kept.txt'), 'x\n');
  return dir;
}

describeBash('worktree.mjs prune (k4413)', () => {
  beforeEach(() => {
    base = null;
    repo = null;
  });
  afterEach(() => {
    if (base && fs.existsSync(base)) fs.rmSync(base, { recursive: true, force: true });
    base = null;
    repo = null;
  });

  it('--dry-run ничего не удаляет: каталог и junction остаются, цель цела', () => {
    makeRepo();
    const orphan = orphanDir('wt-orphan');
    const r = run(['prune', '--dry-run']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/dry-run/);
    expect(r.out).toMatch(/было бы удалено 1 worktree/);
    expect(fs.existsSync(orphan)).toBe(true);
    expect(fs.lstatSync(path.join(orphan, 'node_modules')).isSymbolicLink()).toBe(true);
    expect(fs.existsSync(path.join(repo, 'node_modules', 'x.js'))).toBe(true);
  });

  it('удаляет брошенный каталог: снимает junction, не трогает цель, повтор - 0', () => {
    makeRepo();
    const orphan = orphanDir('wt-orphan');
    const r = run(['prune']);
    expect(r.code).toBe(0);
    expect(fs.existsSync(orphan)).toBe(false);
    expect(fs.existsSync(path.join(repo, 'node_modules', 'x.js'))).toBe(true);
    expect(r.out).toMatch(/main node_modules: 1 до -> 1 после/);
    const again = run(['prune']);
    expect(again.code).toBe(0);
    expect(again.out).toMatch(/удалено 0 worktree/);
  });

  it('живой lease защищает каталог, протухший - нет', () => {
    makeRepo();
    const orphan = orphanDir('wt-orphan');
    const leaseFile = path.join(repo, '.git', 'worktree-leases.json');
    const writeLease = (heartbeat) => fs.writeFileSync(leaseFile, JSON.stringify({ leases: [{ worktree: orphan.replace(/\\/g, '/'), owner: 'probe', card: '', heartbeat }] }), 'utf8');
    writeLease(new Date().toISOString());
    const kept = run(['prune']);
    expect(kept.code).toBe(0);
    expect(fs.existsSync(orphan)).toBe(true);
    expect(kept.out).toMatch(/живой lease probe/);
    writeLease(new Date(Date.now() - 2 * 3600 * 1000).toISOString());
    const gone = run(['prune']);
    expect(gone.code).toBe(0);
    expect(fs.existsSync(orphan)).toBe(false);
  });

  it('живой замер агента защищает его дерево', () => {
    makeRepo();
    const orphan = orphanDir('wt-coder-live');
    fs.mkdirSync(path.join(repo, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({ kind: 'start', ts: new Date().toISOString(), agent: 'coder-live', card: 'k1', worktree: orphan.replace(/\\/g, '/') }) + '\n', 'utf8');
    const r = run(['prune']);
    expect(r.code).toBe(0);
    expect(fs.existsSync(orphan)).toBe(true);
    expect(r.out).toMatch(/живой замер coder-live/);
  });

  it('зарегистрированный worktree удаляется только при влитой ветке', () => {
    makeRepo();
    fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules/\n.env\n', 'utf8');
    gitRun(repo, ['add', '-A']);
    gitRun(repo, ['commit', '-q', '-m', 'ignore']);
    gitRun(repo, ['branch', '-M', 'main']);
    expect(run(['add', 'merged']).code).toBe(0);
    expect(run(['add', 'open']).code).toBe(0);
    const mergedWt = path.join(base, 'wt-merged');
    const openWt = path.join(base, 'wt-open');
    for (const [wt, name] of [[mergedWt, 'merged'], [openWt, 'open']]) {
      fs.writeFileSync(path.join(wt, name + '.txt'), name + '\n', 'utf8');
      gitRun(wt, ['add', '-A']);
      gitRun(wt, ['commit', '-q', '--no-verify', '-m', name]);
    }
    gitRun(repo, ['merge', '--no-edit', 'merged']);
    releaseLease(mergedWt, 'merged');
    releaseLease(openWt, 'open');
    const r = run(['prune']);
    expect(r.code).toBe(0);
    expect(fs.existsSync(mergedWt)).toBe(false);
    expect(fs.existsSync(openWt)).toBe(true);
    expect(r.out).toMatch(/ветка open не влита/);
  });

  it('снимок ревью удаляется по возрасту, свежий - нет', () => {
    makeRepo();
    const manifest = (dir, createdAt) => {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, '.review-manifest.json'), JSON.stringify({ version: 1, card: 'k1', commit: 'abc1234', reviewer: 'r', createdAt, files: 1, treeHash: 'x' }));
      fs.writeFileSync(path.join(dir, 'f.txt'), 'x\n');
    };
    const oldSnap = path.join(base, 'wt-review-k1');
    const freshSnap = path.join(base, 'wt-review-k2');
    manifest(oldSnap, new Date(Date.now() - 10 * 86400000).toISOString());
    manifest(freshSnap, new Date().toISOString());
    const r = run(['prune']);
    expect(r.code).toBe(0);
    expect(fs.existsSync(oldSnap)).toBe(false);
    expect(fs.existsSync(freshSnap)).toBe(true);
    expect(r.out).toMatch(/свежий/);
  });

  it('tmp: старый dispatch удаляется, свежий, flow-план и dispatch живого агента остаются', () => {
    makeRepo();
    const tmp = path.join(repo, 'tmp');
    fs.mkdirSync(path.join(tmp, 'flow'), { recursive: true });
    const put = (rel, days) => {
      const p = path.join(tmp, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, 'x');
      setAge(p, days);
    };
    put('dispatch-ghost.json', 10);
    put('brief-ghost.md', 10);
    put('dispatch-new.json', 0);
    put('plan-k777.md', 10);
    fs.writeFileSync(path.join(tmp, 'flow', 'k777.json'), JSON.stringify({ phase: 'plan_approved', planFile: 'tmp/plan-k777.md' }), 'utf8');
    put('dispatch-coder-live.json', 10);
    fs.mkdirSync(path.join(repo, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'tasks', 'metrics-raw.jsonl'), JSON.stringify({ kind: 'start', ts: new Date().toISOString(), agent: 'coder-live', card: 'k8', worktree: '' }) + '\n', 'utf8');
    const r = run(['prune']);
    expect(r.code).toBe(0);
    expect(fs.existsSync(path.join(tmp, 'dispatch-ghost.json'))).toBe(false);
    expect(fs.existsSync(path.join(tmp, 'brief-ghost.md'))).toBe(false);
    expect(fs.existsSync(path.join(tmp, 'dispatch-new.json'))).toBe(true);
    expect(fs.existsSync(path.join(tmp, 'plan-k777.md'))).toBe(true);
    expect(fs.existsSync(path.join(tmp, 'dispatch-coder-live.json'))).toBe(true);
    expect(r.out).toMatch(/удалено 0 worktree, 0 снимков, 2 tmp-файлов/);
  });
});
