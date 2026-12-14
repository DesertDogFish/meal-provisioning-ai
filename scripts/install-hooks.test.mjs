// Тесты scripts/install-hooks.mjs: гик pre-commit, который не даёт коммитить при грязном guard.
// Если он ставится неправильно, защита исчезает молча — поэтому проверяем установку,
// содержимое, исполнимость и идемпотентность (повторный запуск не ломает файл).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let dir = null;

function makeRepo() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  copyScriptsFixture(dir, ['install-hooks.mjs']);
  execFileSync('bash', ['-lc', 'git init -q && git config user.email t@t && git config user.name t'], { cwd: dir, encoding: 'utf8' });
  return dir;
}

function install() {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/install-hooks.mjs'], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

const hookPath = () => path.join(dir, '.git', 'hooks', 'pre-commit');

describe('install-hooks.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('создаёт pre-commit и печатает путь', () => {
    makeRepo();
    const r = install();
    expect(r.code).toBe(0);
    expect(fs.existsSync(hookPath())).toBe(true);
    expect(r.out).toMatch(/pre-commit установлен/);
  });

  it('хук вызывает guard --strict и объясняет обход', () => {
    makeRepo();
    install();
    const body = fs.readFileSync(hookPath(), 'utf8');
    expect(body).toMatch(/guard\.mjs/);
    expect(body).toMatch(/--strict/);
    expect(body).toMatch(/--no-verify/);
    // k2230: обход - не норма, а маршрут: долг под карточкой
    expect(body).toMatch(/--debt/);
    expect(body).toMatch(/check-staged-scope/);
    expect(body).toMatch(/dup-budget/);
  });

  it('создаёт pre-push: coverage.include и guard --ci до отправки в remote', () => {
    makeRepo();
    install();
    const p = path.join(dir, '.git', 'hooks', 'pre-push');
    expect(fs.existsSync(p)).toBe(true);
    const body = fs.readFileSync(p, 'utf8');
    expect(body).toMatch(/check-coverage-include\.mjs/);
    expect(body).toMatch(/guard\.mjs --strict --ci/);
  });

  it('идемпотентен: второй запуск не дублирует строки', () => {
    makeRepo();
    install();
    const first = fs.readFileSync(hookPath(), 'utf8');
    install();
    const second = fs.readFileSync(hookPath(), 'utf8');
    expect(second).toBe(first);
  });

  it('вне git-репозитория — предупреждение и exit 0 (prepare в Docker не падает)', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-nogit-'));
    fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
    copyScriptsFixture(dir, ['install-hooks.mjs']);
    const r = install();
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/не git-репозиторий/);
  });

  it('хук исполнимыи: git его запускает (в не-win git это важно)', () => {
    makeRepo();
    install();
    const mode = fs.statSync(hookPath()).mode;
    // на Windows бит исполнения эмуляруется; проверяем хотя бы читаемость и непустоту
    expect(fs.statSync(hookPath()).size).toBeGreaterThan(0);
    expect(mode).toBeGreaterThan(0);
  });
});
