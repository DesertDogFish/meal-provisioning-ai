// k3949: guard в worktree читает журнал замеров главного checkout - тот же, что пишет agent-timer.
// Своя копия журнала в ветке worktree устаревает, и «In Progress без открытого замера»
// блокировал коммит кодера при живом замере в главном checkout.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let main = null;
let wt = null;

const CARD = (id, columnId = 'c1') => ({ id, columnId, title: id, note: `Задача: tasks/${id}.md`, complexity: 2, estimateMinutes: 10, comments: [], images: [] });
const START = (card, agent, extra = {}) => ({
  kind: 'start', ts: new Date().toISOString(), card, agent, role: 'coder',
  model: 'provider/model', brief: `tmp/brief-${agent}.md`, estimate_min: 10, complexity: 2, ...extra,
});
const POOL = { size: 2, members: ['coder-1', 'coder-2'], approvedBy: 'owner', date: '2026-12-13', worktreePolicy: 'all-coders' };

function node(args, cwd) {
  try {
    return { code: 0, out: execFileSync('node', args, { cwd, encoding: 'utf8', timeout: 60000 }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}
const git = (args, cwd = main) => execFileSync('git', args, { cwd, encoding: 'utf8' });
const rawPath = (root) => path.join(root, 'tasks', 'metrics-raw.jsonl');
const appendRaw = (root, rec) => fs.appendFileSync(rawPath(root), JSON.stringify(rec) + '\n', 'utf8');

function makeProject({ cards = [CARD('k1')], statuses = {}, raw = [], pool = POOL } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wtjournal-'));
  main = path.join(base, 'main');
  wt = path.join(base, 'wt');
  fs.mkdirSync(path.join(main, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(main, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(main, 'src'), { recursive: true });
  copyScriptsFixture(main, [
    'guard.mjs', 'guard-test-stub.mjs', 'guard-test-stub-legacy.txt', 'iterations.mjs', 'hypotheses.mjs',
    'drift.mjs', 'metrics-report.mjs', 'feedback-verify.mjs', 'coder-pool.mjs', 'mode-guard.mjs',
    'process-budget.mjs', 'install-hooks.mjs', 'check-staged-scope.mjs', 'agent-timer.mjs', 'blocked-reasons.mjs',
  ]);
  fs.writeFileSync(path.join(main, '.dsh-kanban.json'), JSON.stringify({ schemaVersion: 6, completedColumnId: 'c4', columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }], labels: [], cards }), 'utf8');
  for (const c of cards) fs.writeFileSync(path.join(main, 'tasks', `${c.id}.md`), `Status: ${statuses[c.id] ?? 'READY'}\n`, 'utf8');
  if (pool) {
    fs.mkdirSync(path.join(main, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(main, 'tmp', 'coder-pool.json'), JSON.stringify(pool), 'utf8');
  }
  fs.writeFileSync(path.join(main, 'tasks', 'improvement-cycle.md'), '', 'utf8');
  fs.writeFileSync(path.join(main, 'tasks', 'retro-log.md'), '## Итерация 1 · k1\nx\n', 'utf8');
  fs.writeFileSync(path.join(main, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n', 'utf8');
  fs.writeFileSync(rawPath(main), raw.map((r) => JSON.stringify(r)).join('\n') + (raw.length ? '\n' : ''), 'utf8');
  fs.writeFileSync(path.join(main, 'scripts', 'inject-template.md'), 'Ревизия инжекта после итерации: 1\n', 'utf8');
  fs.writeFileSync(path.join(main, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  git(['init', '-q']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'k1: base']);
  execFileSync('node', ['scripts/install-hooks.mjs'], { cwd: main, encoding: 'utf8' });
  const t = new Date(Date.now() + 60_000);
  for (const f of ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md']) {
    try { fs.utimesSync(path.join(main, f), t, t); } catch { /* нет файла */ }
  }
  git(['worktree', 'add', '-q', '-b', 'wt', wt]);
}

describe('k3949: guard в worktree и журнал замеров главного checkout', () => {
  beforeEach(() => { main = null; wt = null; });
  afterEach(() => {
    if (main && fs.existsSync(path.dirname(main))) fs.rmSync(path.dirname(main), { recursive: true, force: true });
    main = null;
    wt = null;
  });

  it('старт в главном checkout не даёт ложного «In Progress без открытого замера»', () => {
    makeProject({ cards: [CARD('k1', 'c2')], statuses: { k1: 'IN_PROGRESS' } });
    appendRaw(main, START('k1', 'coder-1')); // так пишет agent-timer: журнал главного checkout
    const r = node(['scripts/guard.mjs'], wt);
    expect(r.out).not.toMatch(/In Progress без открытого замера/);
  });

  it('finish в главном checkout закрывает замер - guard снова краснеет', () => {
    makeProject({ cards: [CARD('k1', 'c2')], statuses: { k1: 'IN_PROGRESS' } });
    appendRaw(main, START('k1', 'coder-1'));
    appendRaw(main, { kind: 'finish', ts: new Date().toISOString(), agent: 'coder-1', card: 'k1', role: 'coder', outcome: 'PASS' });
    const r = node(['scripts/guard.mjs'], wt);
    expect(r.out).toMatch(/In Progress без открытого замера: k1/);
  });

  it('мёртвый старт без движения дольше порога блокируется и в worktree', () => {
    makeProject({ cards: [CARD('k1', 'c2')], statuses: { k1: 'IN_PROGRESS' } });
    appendRaw(main, START('k1', 'coder-1', { ts: new Date(Date.now() - 60 * 60000).toISOString() }));
    const r = node(['scripts/guard.mjs'], wt);
    expect(r.out).toMatch(/замеры без движения >15 мин/);
  });

  it('guard называет файл и mtime журнала, по которому судит замеры', () => {
    makeProject({ cards: [CARD('k1', 'c2')], statuses: { k1: 'IN_PROGRESS' } });
    appendRaw(main, START('k1', 'coder-1'));
    const r = node(['scripts/guard.mjs'], wt);
    expect(r.out).toContain(rawPath(main));
    expect(r.out).toMatch(/журнал замеров: .*metrics-raw\.jsonl \(mtime /);
  });

  it('устаревшая копия чужого файла задачи в worktree не даёт ложного расхождения доски', () => {
    makeProject({ cards: [CARD('k1', 'c2'), CARD('k2', 'c2')], statuses: { k1: 'IN_PROGRESS', k2: 'READY' } });
    // k2 обновили в главном checkout уже после ветвления worktree
    fs.writeFileSync(path.join(main, 'tasks', 'k2.md'), 'Status: IN_PROGRESS\n', 'utf8');
    appendRaw(main, START('k1', 'coder-1'));
    appendRaw(main, START('k2', 'coder-2'));
    const r = node(['scripts/guard.mjs'], wt);
    expect(r.out).not.toMatch(/колонка расходится[^\n]*k2/);
  });

  it('agent-timer в worktree пишет в журнал главного checkout, а не в свою копию', () => {
    makeProject({ cards: [CARD('k1', 'c2')], statuses: { k1: 'IN_PROGRESS' } });
    const beforeMain = fs.readFileSync(rawPath(main), 'utf8');
    const beforeWt = fs.readFileSync(rawPath(wt), 'utf8');
    const r = node(['scripts/agent-timer.mjs', 'start', '--card', 'k1', '--agent', 'coder-1', '--role', 'coder', '--model', 'provider/model', '--complexity', '2'], wt);
    expect(r.code).toBe(0);
    expect(fs.readFileSync(rawPath(main), 'utf8').length).toBeGreaterThan(beforeMain.length);
    expect(fs.readFileSync(rawPath(wt), 'utf8')).toBe(beforeWt);
  });
});
