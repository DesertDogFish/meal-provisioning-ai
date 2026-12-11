// Тесты scripts/tools-map.mjs: карта инструментов должна описывать скрипты осмысленно и
// не терять их. Главная регрессия, которую эти тесты ловят: в карту попадали внутренние
// комментарии («Правила: { match…») вместо описания, и --apply молча не менял AGENTS.md
// (скобки в маркере трактовались как группа захвата RegExp).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir;

function makeProject(files, agentsContent) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmap-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'tools-map.mjs'), path.join(dir, 'scripts', 'tools-map.mjs'));
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'scripts', name), body, 'utf8');
  if (agentsContent !== undefined) fs.writeFileSync(path.join(dir, 'AGENTS.md'), agentsContent, 'utf8');
}

function run(args = []) {
  try {
    return { code: 0, out: execFileSync('node', ['scripts/tools-map.mjs', ...args], { cwd: dir, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

const GUARD = '// Инъектор косяков: проверяет обязательные вещи.\n//\n// Зачем: помнить невозможно.\nimport fs from "node:fs";\n';
const BRIEF = '// Генератор брифа сабагента: собирает инжект и скилы.\n//\n//   node scripts/brief.mjs --card k1\nconst x = 1;\n';

describe('tools-map.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('берёт описание из шапки, а не внутренний комментарий', () => {
    makeProject({ 'guard.mjs': GUARD, 'brief.mjs': BRIEF }, '# x\n');
    const out = run().out;
    expect(out).toContain('Инъектор косяков: проверяет обязательные вещи');
    expect(out).toContain('Генератор брифа сабагента: собирает инжект и скилы');
    // регресс: в карту попадали служебные строки
    expect(out).not.toMatch(/\| `node scripts\/guard\.mjs` \| Зачем/);
  });

  it('--check краснеет, если скрипт не упомянут в AGENTS.md', () => {
    makeProject({ 'guard.mjs': GUARD }, '# AGENTS\nничего про скрипты\n');
    const r = run(['--check']);
    expect(r.code).toBe(1);
    expect(r.out).toContain('guard.mjs');
  });

  it('--check зелёный, когда упомянуты ВСЕ существующие процессные скрипты', () => {
    // tools-map.mjs входит в список PROCESS (он тоже инструмент) и проверяет сам себя,
    // поэтому в AGENTS.md должны быть оба существующих скрипта.
    makeProject({ 'guard.mjs': GUARD }, '# AGENTS\nзапусти scripts/guard.mjs и scripts/tools-map.mjs\n');
    const r = run(['--check']);
    expect(r.code).toBe(0);
  });

  it('--apply идемпотентен и заменяет блок (скобки в маркере не ломают замену)', () => {
    const withSection = '# AGENTS\n\n## Пинки вместо памяти\n\nтекст\n\n## Проверки\n\nдальше\n';
    makeProject({ 'guard.mjs': GUARD }, withSection);
    expect(run(['--apply']).code).toBe(0);
    const first = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    expect(first).toContain('tools-map:begin');
    expect(first).toContain('Инъектор косяков');
    // второй прогон не должен продублировать блок
    expect(run(['--apply']).code).toBe(0);
    const second = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    expect(second.match(/tools-map:begin/g).length).toBe(1);
    expect(second).toContain('## Проверки'); // соседние разделы целы
  });
});
