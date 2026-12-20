// Тесты scripts/ci-local.mjs: локальный повтор CI-шагов.
// Главное - бюджет lint берётся из package.json (меняется бюджет - меняется проверка),
// а не хардкод; красный шаг останавливает прогон с именем шага, --e2e добавляет e2e.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { budgetLine, budgetReserve, lintBudget, parseEslintSummary } from './ci-local.mjs';

describe('ci-local: бюджет lint из package.json', () => {
  it('читает --max-warnings из scripts.lint (оба написания)', () => {
    expect(lintBudget({ scripts: { lint: 'eslint . --max-warnings 192' } })).toBe(192);
    expect(lintBudget({ scripts: { lint: 'eslint . --max-warnings=7' } })).toBe(7);
  });

  it('нет бюджета - ошибка, а не «0 предупреждений»', () => {
    expect(() => lintBudget({ scripts: { lint: 'eslint .' } })).toThrow(/max-warnings/);
    expect(() => lintBudget({})).toThrow(/max-warnings/);
  });
});

describe('ci-local: разбор итога eslint', () => {
  it('строка проблем: warnings и errors', () => {
    expect(parseEslintSummary('\n✖ 5 problems (1 error, 4 warnings)\n')).toEqual({ problems: 5, errors: 1, warnings: 4 });
    expect(parseEslintSummary('✖ 1 problem (1 error, 0 warnings)')).toEqual({ problems: 1, errors: 1, warnings: 0 });
  });

  it('нет строки - null (0 проблем eslint ничего не печатает)', () => {
    expect(parseEslintSummary('')).toBeNull();
    expect(parseEslintSummary('что-то другое')).toBeNull();
  });

  it('запас бюджета: положительный, нулевой, превышение', () => {
    expect(budgetReserve(177, 192)).toBe(15);
    expect(budgetReserve(192, 192)).toBe(0);
    expect(budgetReserve(193, 192)).toBe(-1);
    expect(budgetLine(177, 192)).toBe('lint: warnings 177 из 192 (запас 15)');
    expect(budgetLine(193, 192)).toBe('lint: warnings 193 из 192 (превышение на 1)');
  });
});

describe('ci-local: прогон шагов в мини-проекте', () => {
  let dir = null;

  const makeProject = ({ budget = 3, lintScript, lintFail = false } = {}) => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-local-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules'), { recursive: true });
    fs.copyFileSync(path.join(process.cwd(), 'scripts', 'ci-local.mjs'), path.join(dir, 'scripts', 'ci-local.mjs'));
    // k4579: ci-local импортирует общий Git-bash PATH-хелпер - в мини-проекте он тоже нужен.
    fs.copyFileSync(path.join(process.cwd(), 'scripts', 'git-bash-path.mjs'), path.join(dir, 'scripts', 'git-bash-path.mjs'));
    // заглушки шагов: guard зелёный, тест ничего не делает, e2e отмечается файлом
    fs.mkdirSync(path.join(dir, 'dsh-orchestrator', 'lib', 'guard'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'dsh-orchestrator', 'lib', 'guard', 'cli.mjs'), 'process.exit(0);\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'scripts', 'lint-stub.mjs'),
      "console.log(String.fromCharCode(0x2716) + ' 3 problems (0 errors, 3 warnings)');\n" + (lintFail ? 'process.exit(1);\n' : ''), 'utf8');
    fs.writeFileSync(path.join(dir, 'scripts', 'test-stub.mjs'), 'process.exit(0);\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'scripts', 'e2e-stub.mjs'), "import fs from 'node:fs';\nfs.writeFileSync('e2e-ran.txt', '1');\n", 'utf8');
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
      name: 'fixture',
      version: '1.0.0',
      private: true,
      scripts: {
        lint: lintScript ?? `node scripts/lint-stub.mjs --max-warnings ${budget}`,
        test: 'node scripts/test-stub.mjs',
        'test:e2e': 'node scripts/e2e-stub.mjs',
      },
    }, null, 2), 'utf8');
    return dir;
  };

  const run = (args = []) => {
    let out;
    let code = 0;
    try {
      out = execFileSync('node', ['scripts/ci-local.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    } catch (e) {
      code = e.status ?? 1;
      out = `${e.stdout || ''}${e.stderr || ''}`;
    }
    return { code, out };
  };

  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('зелёный прогон печатает запас бюджета', () => {
    makeProject({ budget: 3 });
    const r = run();
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/lint: warnings 3 из 3 \(запас 0\)/);
    expect(r.out).toMatch(/ci-local: зелёное/);
  });

  it('тот же lint при бюджете 2 падает: бюджет берётся из package.json', () => {
    makeProject({ budget: 2 });
    const r = run();
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/КРАСНЫЙ ШАГ - lint/);
    expect(r.out).toMatch(/превышение на 1/);
  });

  it('красный lint печатает запас и имя шага', () => {
    makeProject({ budget: 3, lintFail: true });
    const r = run();
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/lint: warnings 3 из 3 \(запас 0\)/);
    expect(r.out).toMatch(/КРАСНЫЙ ШАГ - lint/);
  });

  it('--e2e добавляет e2e, без флага его нет', () => {
    makeProject({ budget: 3 });
    expect(run().code).toBe(0);
    expect(fs.existsSync(path.join(dir, 'e2e-ran.txt'))).toBe(false);
    expect(run(['--e2e']).code).toBe(0);
    expect(fs.existsSync(path.join(dir, 'e2e-ran.txt'))).toBe(true);
  });

  it('нет --max-warnings в package.json - exit 2 с причиной', () => {
    makeProject({ lintScript: 'eslint .' });
    const r = run();
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/max-warnings/);
  });
});
