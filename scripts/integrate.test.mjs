// H93 (k4645 #20): integrate не отказывает, если список файлов карточки неполный, -
// он дополняет его фактическим диффом ветки и говорит об этом. Без этого кодер
// правил несуществующие пути в задаче лишь бы пройти гейт.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { afterEach, describe, expect, it } from 'vitest';

let dir = null;

const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
function run(args) {
  try {
    return { code: 0, out: execFileSync(process.execPath, ['scripts/integrate.mjs', ...args], { cwd: dir, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

function makeRepo({ files = 'src/a.ts tasks/k1.md' } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'integrate-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  copyScriptsFixture(dir, ['integrate.mjs', 'practices.mjs']);
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'k1.md'), `Status: IN_PROGRESS\nфайлы: ${files}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
    schemaVersion: 6, completedColumnId: 'c4',
    columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }], labels: [],
    cards: [{ id: 'k1', columnId: 'c2', title: 'срез', note: 'Задача: tasks/k1.md', comments: [], images: [] }],
  }), 'utf8');
  git(['init', '-q']);
  git(['symbolic-ref', 'HEAD', 'refs/heads/dev']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'k1: base']);
  return dir;
}

/** Ветка кодера с правкой src/a.ts и новым src/b.ts. */
function coderBranch() {
  git(['checkout', '-q', '-b', 'coder-1']);
  fs.appendFileSync(path.join(dir, 'src', 'a.ts'), '// правка\n');
  fs.writeFileSync(path.join(dir, 'src', 'b.ts'), 'export const b = 2;\n', 'utf8');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'feat(k1): срез']);
  git(['checkout', '-q', 'dev']);
}

describe('integrate.mjs: автосписок файлов среза (H93, k4645 #20)', () => {
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('неполный список карточки не мешает мержу: список дополняется из git diff', () => {
    makeRepo({ files: 'src/a.ts tasks/k1.md' });
    coderBranch();
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/дополнен из git diff coder-1: .*src\/b\.ts/);
    expect(fs.existsSync(path.join(dir, 'src', 'b.ts'))).toBe(true);
    expect(r.out).toMatch(/интегрировано: coder-1 -> dev/);
  });

  it('полный список - дополнения нет, мерж идёт как раньше', () => {
    makeRepo({ files: 'src/a.ts src/b.ts tasks/k1.md' });
    coderBranch();
    const r = run(['--card', 'k1', '--from', 'coder-1']);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/дополнен из git diff/);
    expect(fs.existsSync(path.join(dir, 'src', 'b.ts'))).toBe(true);
  });
});
