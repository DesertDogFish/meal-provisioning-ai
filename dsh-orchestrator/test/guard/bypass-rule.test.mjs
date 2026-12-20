// k5949: ручка «без обходов» в guard - учтённый обход красный, выключенная ручка ничего не меняет.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { runGuard } from '../../lib/guard/run.mjs';
import { openStore } from '../../lib/store/index.mjs';

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Ретро из n итераций; маркер обхода - в итерации markerAt (1-based). */
function retro(n = 10, markerAt = null) {
  return Array.from({ length: n }, (_, i) => [
    '## Итерация ' + (i + 1) + ' · k' + (1000 + i),
    'Снято: 2026-12-18',
    '',
    markerAt === i + 1 ? 'коммит --no-verify' : 'шли по плану',
    '',
  ].join('\n')).join('\n');
}

/** Мини-проект вне репозитория: git-корень, журнал и store с ручкой. */
function project({ forbid = true, markerAt = 10 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-bypass-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro(10, markerAt), 'utf8');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  // Пустой коммит: guard не должен шуметь «ветка без коммитов» в тестовом выводе.
  execFileSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 't'], { cwd: dir });
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['commit', '-q', '-m', 'base'], { cwd: dir });
  const store = openStore({ root: dir });
  try {
    store.settings.set('gates.forbidBypass', forbid);
  } finally {
    store.close();
  }
  return dir;
}

const guard = (dir) => runGuard({ root: dir, write: () => {} });
const bypassProblems = (result) => result.problems.filter((problem) => problem.rule === 'обход');

describe('guard: ручка «без обходов» (k5949)', () => {
  it('включена и маркер в пороговом окне - правило «обход» красное с маркером и командой', () => {
    const result = guard(project({ forbid: true, markerAt: 10 }));
    const problems = bypassProblems(result);
    assert.equal(problems.length, 1);
    assert.match(problems[0].text, /gates\.forbidBypass=true/);
    assert.match(problems[0].text, /no-verify@10/);
    assert.match(problems[0].fix, /bypass-count\.mjs/);
    assert.equal(problems[0].section, 'process');
    assert.equal(result.ok.some((line) => line.startsWith('обходы:')), false);
  });

  it('включена, а маркер старше порогового окна - не красное, есть ok-строка', () => {
    const result = guard(project({ forbid: true, markerAt: 2 }));
    assert.deepEqual(bypassProblems(result), []);
    assert.equal(result.ok.some((line) => line.includes('gates.forbidBypass=true')), true);
  });

  it('выключена - прежнее поведение: маркер в окне не даёт правила «обход»', () => {
    const result = guard(project({ forbid: false, markerAt: 10 }));
    assert.deepEqual(bypassProblems(result), []);
    assert.equal(result.ok.some((line) => line.includes('gates.forbidBypass')), false);
  });

  it('worktree не прячет обход: журнал читается из главного checkout', () => {
    const main = project({ forbid: true, markerAt: 10 });
    const wt = path.join(path.dirname(main), path.basename(main) + '-wt');
    execFileSync('git', ['worktree', 'add', '-q', wt, '-b', 'coder-x'], { cwd: main });
    try {
      // Копия журнала в worktree устарела - маркера в ней нет, а обход был.
      fs.writeFileSync(path.join(wt, 'tasks', 'retro-log.md'), retro(10, null), 'utf8');
      const problems = bypassProblems(guard(wt));
      assert.equal(problems.length, 1);
      assert.match(problems[0].text, /no-verify@10/);
    } finally {
      try {
        execFileSync('git', ['worktree', 'remove', '--force', wt], { cwd: main, stdio: 'ignore' });
      } catch { /* дерево уже снято */ }
    }
  });
});
