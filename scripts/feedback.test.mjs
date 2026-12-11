// Тесты scripts/feedback.mjs: сводный реестр советов агентов.
// Важное поведение: одинаковые советы сливаются (а не дублируются), повторяющиеся всплывают
// наверх со счётчиком, закрытие меняет статус, а не удаляет запись.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function makeProject() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'feedback.mjs'), path.join(dir, 'scripts', 'feedback.mjs'));
  return dir;
}

function run(args) {
  let out = '';
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/feedback.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

const rows = () => fs.readFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), 'utf8');

describe('feedback.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('создаёт реестр при первом add', () => {
    makeProject();
    run(['add', '--text', 'нужен doctor для стенда', '--agent', 'coder-x', '--card', 'k1']);
    expect(rows()).toMatch(/нужен doctor для стенда/);
    expect(rows()).toMatch(/\| открыт \|/);
  });

  it('одинаковые советы сливаются, а не дублируются', () => {
    makeProject();
    run(['add', '--text', 'нужен doctor для стенда', '--agent', 'coder-a', '--card', 'k1']);
    run(['add', '--text', 'нужен doctor для стенда', '--agent', 'coder-b', '--card', 'k2']);
    const text = rows();
    const occurrences = (text.match(/нужен doctor для стенда/g) || []).length;
    expect(occurrences).toBe(1);
    // счётчик совпадений стал 2
    expect(text).toMatch(/\|\s*2\s*\|/);
  });

  it('закрытие меняет статус, а не удаляет запись', () => {
    makeProject();
    run(['add', '--text', 'совет номер один', '--agent', 'a', '--card', 'k1']);
    const text = rows();
    const m = text.match(/^\|\s*(\d+)\s*\|/m);
    expect(m).not.toBeNull();
    const id = m[1];
    run(['close', '--id', id, '--status', 'применён']);
    const after = rows();
    expect(after).toMatch(/совет номер один/);
    expect(after).toMatch(/применён/);
  });

  it('list печатает реестр и не падает на пустом', () => {
    makeProject();
    const r = run(['list']);
    expect(r.code).toBe(0);
  });
});
