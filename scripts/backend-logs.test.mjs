// Тесты scripts/backend.mjs logs: агент должен ЧИТАТЬ лог стенда, а не ждать вслепую.
// Проверяем хвост по строкам, --tail, отсутствующий и пустой файл, BACKEND_LOG.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function makeProject({ log = null } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blogs-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'backend.mjs'), path.join(dir, 'scripts', 'backend.mjs'));
  if (log !== null) fs.writeFileSync(path.join(dir, 'tmp', 'backend.log'), log, 'utf8');
  return dir;
}

function logs(args = [], env = {}) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/backend.mjs', 'logs', ...args], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 30000,
      env: { ...process.env, BACKEND_PORT: '59995', ...env },
    });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('backend.mjs logs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('печатает путь и хвост из N строк', () => {
    makeProject({ log: 'a\nb\nc\nd\n' });
    const r = logs(['--tail', '2']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/backend\.log/);
    expect(r.out).toContain('c\nd');
    expect(r.out).not.toContain('a\nb');
  });

  it('по умолчанию хвост 50 строк (60 строк → первых 10 нет)', () => {
    makeProject({ log: Array.from({ length: 60 }, (_, i) => 'line-' + i).join('\n') + '\n' });
    const r = logs();
    expect(r.out).toContain('line-59');
    expect(r.out).toContain('line-10');
    expect(r.out).not.toContain('line-9\n');
  });

  it('файла нет → печатает путь и что делать, без падения', () => {
    makeProject();
    const r = logs();
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/backend\.log/);
    expect(r.out).toMatch(/файла нет/);
    expect(r.out).toMatch(/backend\.mjs up/);
  });

  it('пустой файл → явное «лог пуст» и причина, а не тишина', () => {
    makeProject({ log: '' });
    const r = logs();
    expect(r.out).toMatch(/\(лог пуст\)/);
    expect(r.out).toMatch(/файл пуст/);
  });

  it('BACKEND_LOG переопределяет путь', () => {
    makeProject();
    const other = path.join(dir, 'other.log');
    fs.writeFileSync(other, 'из другого лога\n', 'utf8');
    const r = logs([], { BACKEND_LOG: other });
    expect(r.out).toMatch(/other\.log/);
    expect(r.out).toContain('из другого лога');
  });
});
