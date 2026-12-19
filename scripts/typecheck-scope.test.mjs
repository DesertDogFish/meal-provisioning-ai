// Тесты scripts/typecheck-scope.mjs: СВОЙ срез файлов, а не всё дерево.
// Проверяем именно отбор файлов (это то, где были дефекты), без запуска настоящего tsc:
// tsc в песочнице медленный и зависит от node_modules. Для отбора достаточно --json
// в окружении, где включается флаг "только список" через отсутствие tsconfig — но надёжнее
// проверить чистое поведение: пустой срез, отбор по расширению, отсев node_modules/tmp/dist.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { bashPath, describeBash } from './lib/test-bash.mjs';

const ROOT = process.cwd();
let dir = null;

function sh(cmd, cwd) {
  return execFileSync(bashPath(), ['-lc', cmd], { cwd, encoding: 'utf8' });
}

/** Мини-репозиторий: git init + файлы, чтобы git diff/ls-files работали как в проекте. */
function makeRepo(files) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scope-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'typecheck-scope.mjs'), path.join(dir, 'scripts', 'typecheck-scope.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(dir, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(dir, 'scripts', 'lib', 'session-files.mjs'));
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
  sh('git init -q && git config user.email t@t && git config user.name t', dir);
  fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, jsx: 'react-jsx', moduleResolution: 'bundler', module: 'ESNext', target: 'ES2020', skipLibCheck: true }, include: ['src'] }, null, 2));
  sh('git add -A && git commit -q -m base', dir);
  for (const [rel, body] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
  return dir;
}

function run(args = ['--json']) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/typecheck-scope.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  let json;
  try {
    json = JSON.parse(out);
  } catch {
    json = null;
  }
  return { code, json, raw: out };
}

describeBash('typecheck-scope.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('пустой срез: нет изменённых .ts — проверять нечего, exit 0', () => {
    makeRepo({});
    const r = run();
    expect(r.json, `не JSON: ${r.raw.slice(0, 200)}`).not.toBeNull();
    expect(r.json.scope).toEqual([]);
    expect(r.json.ok).toBe(true);
    expect(r.code).toBe(0);
  });

  it('берёт только .ts/.tsx и игнорирует node_modules, dist, tmp, coverage, provisions', () => {
    makeRepo({
      'src/a.ts': 'export const a = 1;\n',
      'src/b.tsx': 'export const b = 2;\n',
      'src/notes.md': '# не код\n',
      'node_modules/pkg/x.ts': 'nope\n',
      'dist/y.ts': 'nope\n',
      'tmp/z.ts': 'nope\n',
      'coverage/w.ts': 'nope\n',
      'provisions/orchestrator-panel-app/src/panel.ts': 'nope\n',
    });
    const r = run();
    expect(r.json, `не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    const scope = r.json.scope.map((f) => f.replace(/\\/g, '/'));
    expect(scope).toContain('src/a.ts');
    expect(scope).toContain('src/b.tsx');
    expect(scope.some((f) => f.includes('node_modules'))).toBe(false);
    expect(scope.some((f) => f.includes('dist/'))).toBe(false);
    expect(scope.some((f) => f.includes('tmp/'))).toBe(false);
    expect(scope.some((f) => f.includes('provisions/'))).toBe(false);
    expect(scope.some((f) => f.endsWith('.md'))).toBe(false);
  });

  it('--card без путей в задаче честно говорит, что сузить нечем', () => {
    makeRepo({ 'src/a.ts': 'export const a = 1;\n' });
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 't.md'), '# задача\n\nбез путей\n', 'utf8');
    fs.writeFileSync(
      path.join(dir, '.dsh-kanban.json'),
      JSON.stringify({ cards: [{ id: 'k1', columnId: 'c2', title: 't', note: 'Задача: tasks/t.md' }] }),
      'utf8',
    );
    const r = run(['--json', '--card', 'k1']);
    expect(r.json, `не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.source).toMatch(/нет путей файлов|сузить нечем/);
  });
});
