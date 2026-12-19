// k5809: lite с карточкой - реальный прогон brief → agent-timer → spawn-guard → slice commit
// на временном git-репозитории и временной ветке; живая доска проекта не трогается.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openScriptsFixture } from './lib/test-fixtures.mjs';
import { seedBoardStore } from './tests/seed-board-store.mjs';

let dir = null;

function git(args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
}

function run(script, args = []) {
  const r = spawnSync(process.execPath, [path.join('scripts', script), ...args], { cwd: dir, encoding: 'utf8', timeout: 180000 });
  return { code: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}` };
}

const fixture = openScriptsFixture({ id: import.meta.url, files: ['brief.mjs', 'agent-timer.mjs', 'spawn-guard.mjs', 'slice.mjs', 'guard.mjs', 'coder-pool.mjs', 'process-budget.mjs', 'mode-guard.mjs', 'blocked-reasons.mjs'] });
function makeProject() {
  dir = fixture.reset('lite-card').dir;
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scripts', 'process-config.json'), JSON.stringify({
    pool: { branch: 'main' },
    liteWork: { enabled: true, skipPlan: true, skipReview: true, brief: 'minimal', nonUiOnly: true, maxFiles: 6, maxLines: 400 },
  }), 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), '# инжект без маркеров\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'a.mjs'), 'export const a = 1;\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'k1.md'), 'Status: IN_PROGRESS\nфайлы: scripts/a.mjs\n', 'utf8');
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
    labels: [],
    cards: [{ id: 'k1', columnId: 'c2', title: 'lite с карточкой', note: 'Задача: tasks/k1.md', complexity: 2, estimateMinutes: 20, comments: [], images: [] }],
  }), 'utf8');
  seedBoardStore({ boardFile: path.join(dir, '.dsh-kanban.json'), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
  git(['init', '-q']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  git(['config', 'commit.gpgsign', 'false']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'chore: base']);
  git(['checkout', '-q', '-b', 'coder-1']);
}

describe('lite с карточкой (k5809)', () => {
  beforeEach(() => makeProject());
  afterEach(() => {
    if (dir && dir !== fixture.dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    dir = null;
  });

  it('стартует по карточке, метрика на её id, slice status не врёт про done', () => {
    const brief = run('brief.mjs', ['--lite', '--card', 'k1', '--agent', 'probe', '--out', 'tmp/brief.md', '--lines', '20']);
    expect(brief.code, brief.out).toBe(0);
    const briefText = fs.readFileSync(path.join(dir, 'tmp', 'brief.md'), 'utf8');
    expect(briefText).toContain('scripts/a.mjs');
    expect(briefText).not.toContain('k1');
    expect(briefText).not.toContain('skills/');

    const start = run('agent-timer.mjs', ['start', '--card', 'k1', '--agent', 'probe', '--model', 'test/model', '--brief', 'tmp/brief.md', '--complexity', '2', '--estimate', '20', '--worktree', dir]);
    expect(start.code, start.out).toBe(0);

    const guard = run('spawn-guard.mjs', ['--lite', '--card', 'k1', '--agent', 'probe', '--brief', 'tmp/brief.md', '--worktree', dir]);
    expect(guard.code, guard.out).toBe(0);
    expect(guard.out).toContain('разрешён по карточке k1');

    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// правка\n');
    const commit = run('slice.mjs', ['commit', '--lite', '--card', 'k1', '--agent', 'probe', '--brief', 'tmp/brief.md']);
    expect(commit.code, commit.out).toBe(0);
    expect(git(['log', '-1', '--pretty=%s'])).toContain('k1');

    const guardRun = run('guard.mjs', []);
    expect(guardRun.out).not.toMatch(/In Progress без открытого замера: k1/);

    const finish = run('agent-timer.mjs', ['finish', '--agent', 'probe', '--card', 'k1', '--outcome', 'PASS']);
    expect(finish.code, finish.out).toBe(0);

    const journal = fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    expect(journal.filter((r) => r.kind === 'start').at(-1).card).toBe('k1');
    expect(journal.filter((r) => r.kind === 'finish').at(-1).card).toBe('k1');

    const status = run('slice.mjs', ['status', '--card', 'k1']);
    expect(status.code, status.out).toBe(0);
    expect(status.out).not.toMatch(/✓ done/);
  }, 180000);
});
