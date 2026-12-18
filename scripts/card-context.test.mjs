// Тесты scripts/card-context.mjs: контекст карточки до запуска агента.
// Главное, что заменяет ручную «карту файлов» (H11): извлечение путей из файла задачи,
// соседи по тому же файлу задачи и предупреждение «k-id уже встречался в коде».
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

function makeProject({ cards, taskFiles = {}, codeFiles = {} }) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctx-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'card-context.mjs'), path.join(dir, 'scripts', 'card-context.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'board.mjs'), path.join(dir, 'scripts', 'lib', 'board.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'session-files.mjs'), path.join(dir, 'scripts', 'lib', 'session-files.mjs'));
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards }), 'utf8');
  for (const [name, body] of Object.entries(taskFiles)) fs.writeFileSync(path.join(dir, 'tasks', name), body, 'utf8');
  for (const [name, body] of Object.entries(codeFiles)) {
    const full = path.join(dir, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
  sh('git init -q && git config user.email t@t && git config user.name t && git add -A && git commit -q -m "k1: base"', dir);
  return dir;
}

function run(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/card-context.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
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

describeBash('card-context.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('извлекает пути src/ из файла задачи — это и есть карта файлов', () => {
    makeProject({
      cards: [{ id: 'k1', columnId: 'c2', title: 't', note: 'Задача: tasks/t.md' }],
      taskFiles: { 't.md': 'Status: READY\nправить `src/api/foo.ts` и src/pages/Bar.tsx, ещё backend/src/main/X.java\n' },
    });
    const r = run(['--card', 'k1', '--json']);
    expect(r.json, `не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.taskStatus).toBe('READY');
    expect(r.json.pathHits).toContain('src/api/foo.ts');
    expect(r.json.pathHits).toContain('src/pages/Bar.tsx');
    expect(r.json.pathHits).toContain('backend/src/main/X.java');
  });

  it('без путей в задаче pathHits пуст (честно, а не выдуманные файлы)', () => {
    makeProject({
      cards: [{ id: 'k1', columnId: 'c2', title: 't', note: 'Задача: tasks/t.md' }],
      taskFiles: { 't.md': 'Status: READY\nникаких путей\n' },
    });
    const j = run(['--card', 'k1', '--json']).json;
    expect(j.pathHits).toEqual([]);
  });

  it('находит соседей по тому же файлу задачи (пачка багов)', () => {
    makeProject({
      cards: [
        { id: 'k1', columnId: 'c2', title: 'a', note: 'Задача: tasks/t.md' },
        { id: 'k2', columnId: 'c1', title: 'b', note: 'Задача: tasks/t.md' },
        { id: 'k3', columnId: 'c1', title: 'c', note: 'Задача: tasks/other.md' },
      ],
      taskFiles: { 't.md': 'Status: READY\n', 'other.md': 'Status: READY\n' },
    });
    const j = run(['--card', 'k1', '--json']).json;
    expect(j.siblings.join(' ')).toContain('k2');
    expect(j.siblings.join(' ')).not.toContain('k3');
  });

  it('предупреждает, если k-id уже встречается в коде задачи', () => {
    makeProject({
      cards: [{ id: 'k777', columnId: 'c2', title: 't', note: 'Задача: tasks/t.md' }],
      taskFiles: { 't.md': 'Status: READY\nsrc/api/foo.ts\n' },
      codeFiles: { 'src/api/foo.ts': '// см. k777 — уже частично сделано\nexport const a = 1;\n' },
    });
    const j = run(['--card', 'k777', '--json']).json;
    expect(j.cardMentionedInCode.length).toBeGreaterThan(0);
  });

  it('карточки нет в доске: exit 3 и понятное сообщение', () => {
    makeProject({ cards: [{ id: 'k1', columnId: 'c2', title: 't', note: 'Задача: tasks/t.md' }], taskFiles: { 't.md': 'Status: READY\n' } });
    const r = run(['--card', 'k404']);
    expect(r.code).not.toBe(0);
    expect(r.raw).toMatch(/нет в доске/);
  });
});
