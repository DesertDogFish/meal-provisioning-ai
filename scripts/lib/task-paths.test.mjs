// Тесты scripts/lib/task-paths.mjs (k4892): сверка путей «файлы:» файла задачи с диском.
// Главные кейсы: путь есть - тишина; опечатка - предупреждение с кандидатом и исправленной
// строкой; --strict - отказ (exit 1).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { checkTaskPaths, closestPath, formatTaskPathProblems, pathCandidates } from './task-paths.mjs';

const MODULE = path.join(process.cwd(), 'scripts', 'lib', 'task-paths.mjs');
let dir = null;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-paths-'));
});
afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

const touch = (rel) => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'x\n', 'utf8');
};
const taskWith = (line) => `# Задача\n\nФайлы среза\n${line}\n`;
const runCli = (args) => {
  // spawnSync, а не execFileSync: на exit 0 предупреждения уходят в stderr, и их тоже надо видеть.
  const r = spawnSync(process.execPath, [MODULE, ...args], { cwd: dir, encoding: 'utf8' });
  return { code: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}` };
};

describe('checkTaskPaths', () => {
  it('путь на диске есть → тишина', () => {
    touch('scripts/lib/a.mjs');
    const r = checkTaskPaths(taskWith('файлы: scripts/lib/a.mjs'), { root: dir, tracked: [] });
    expect(r.problems).toEqual([]);
    expect(r.checked).toEqual(['scripts/lib/a.mjs']);
  });

  it('каталог с хвостовым слэшем проверяется как каталог', () => {
    touch('skills/dsh-orchestrator/SKILL.md');
    expect(checkTaskPaths(taskWith('файлы: skills/dsh-orchestrator/'), { root: dir, tracked: [] }).problems).toEqual([]);
  });

  it('опечатка → проблема с кандидатом, номером строки и исправленной строкой', () => {
    touch('scripts/lib/task-paths.mjs');
    const r = checkTaskPaths(taskWith('файлы: scripts/lib/task-paths.mj'), { root: dir, tracked: ['scripts/lib/task-paths.mjs'] });
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatchObject({ path: 'scripts/lib/task-paths.mj', suggestion: 'scripts/lib/task-paths.mjs', line: 4 });
    expect(r.problems[0].fixedLine).toContain('файлы: scripts/lib/task-paths.mjs');
  });

  it('кейс k4844: dsh-orchestrator/ подсказывается как skills/dsh-orchestrator/', () => {
    const r = checkTaskPaths(taskWith('файлы: dsh-orchestrator/'), {
      root: dir,
      tracked: ['skills/dsh-orchestrator/references/ptc.md'],
    });
    expect(r.problems[0].suggestion).toBe('skills/dsh-orchestrator');
    expect(r.problems[0].fixedLine).toContain('файлы: skills/dsh-orchestrator/');
  });

  it('глоб не сверяется с диском: это не один путь', () => {
    touch('scripts/lib/x.mjs');
    const r = checkTaskPaths(taskWith('файлы: *.md scripts/lib/'), { root: dir, tracked: [] });
    expect(r.checked).toEqual(['scripts/lib/']);
    expect(r.skipped).toEqual(['*.md']);
    expect(r.problems).toEqual([]);
  });

  it('несколько строк «файлы:» и несколько путей в строке', () => {
    touch('a.mjs');
    const r = checkTaskPaths('файлы: a.mjs b.mjs\n\nфайлы: c.mjs', { root: dir, tracked: [] });
    expect(r.problems.map((p) => p.path)).toEqual(['b.mjs', 'c.mjs']);
    expect(r.problems.map((p) => p.line)).toEqual([1, 3]);
  });

  it('без кандидатов проблема остаётся, suggestion null', () => {
    const r = checkTaskPaths(taskWith('файлы: scripts/nope.mjs'), { root: dir, tracked: [] });
    expect(r.problems[0].suggestion).toBeNull();
    expect(r.problems[0].fixedLine).toBeNull();
  });
});

describe('closestPath', () => {
  it('предпочитает ближайший каталог при том же имени', () => {
    const candidates = pathCandidates(['scripts/lib/x.mjs', 'scripts/x.mjs', 'docs/x.md']);
    expect(closestPath('scripts/lib/x.mj', candidates)).toBe('scripts/lib/x.mjs');
  });

  it('ничего близкого → null', () => {
    expect(closestPath('foo/bar.mjs', pathCandidates(['src/app.ts']))).toBeNull();
  });
});

describe('formatTaskPathProblems', () => {
  it('печатает путь, кандидата и один раз исправленную строку', () => {
    const lines = formatTaskPathProblems([
      { path: 'a/b.mj', line: 2, suggestion: 'a/b.mjs', fixedLine: 'файлы: a/b.mjs c/d.mj' },
      { path: 'c/d.mj', line: 2, suggestion: null, fixedLine: 'файлы: a/b.mjs c/d.mj' },
    ], { taskFile: 'tasks/t.md' });
    expect(lines[0]).toContain('a/b.mj');
    expect(lines[0]).toContain('похоже на a/b.mjs');
    expect(lines[1]).toBe('  исправленная строка: файлы: a/b.mjs c/d.mj');
    expect(lines.filter((l) => l.startsWith('  исправленная'))).toHaveLength(1);
  });
});

describe('CLI', () => {
  it('--strict: несуществующий путь → exit 1', () => {
    fs.writeFileSync(path.join(dir, 'task.md'), taskWith('файлы: scripts/missing.mjs'), 'utf8');
    const r = runCli(['--task', 'task.md', '--root', dir, '--strict']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/scripts\/missing\.mjs/);
  });

  it('без --strict: предупреждение, но exit 0', () => {
    fs.writeFileSync(path.join(dir, 'task.md'), taskWith('файлы: scripts/missing.mjs'), 'utf8');
    const r = runCli(['--task', 'task.md', '--root', dir]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/не существует/);
  });

  it('все пути на месте → exit 0 без предупреждений', () => {
    touch('scripts/here.mjs');
    fs.writeFileSync(path.join(dir, 'task.md'), taskWith('файлы: scripts/here.mjs'), 'utf8');
    const r = runCli(['--task', 'task.md', '--root', dir, '--strict']);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/не существует/);
    expect(r.out).toMatch(/1 проверено, 0 не найдено/);
  });
});
