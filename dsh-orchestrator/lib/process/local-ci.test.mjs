// k5984: локальный CI в бандле - бюджет lint берётся из package.json продукта (значение),
// проверка и порядок шагов живут здесь; красный шаг останавливает прогон с именем шага.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import {
  budgetLine, budgetReserve, lintBudget, main, parseEslintSummary, productSteps, runSteps,
} from './local-ci.mjs';

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-local-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('ci-local: бюджет lint из package.json', () => {
  it('читает --max-warnings из scripts.lint (оба написания)', () => {
    assert.equal(lintBudget({ scripts: { lint: 'eslint . --max-warnings 192' } }), 192);
    assert.equal(lintBudget({ scripts: { lint: 'eslint . --max-warnings=7' } }), 7);
  });

  it('нет бюджета - ошибка, а не «0 предупреждений»', () => {
    assert.throws(() => lintBudget({ scripts: { lint: 'eslint .' } }), /max-warnings/);
    assert.throws(() => lintBudget({}), /max-warnings/);
  });
});

describe('ci-local: разбор итога eslint', () => {
  it('строка проблем: warnings и errors', () => {
    assert.deepEqual(parseEslintSummary('\n✖ 5 problems (1 error, 4 warnings)\n'), { problems: 5, errors: 1, warnings: 4 });
    assert.deepEqual(parseEslintSummary('✖ 1 problem (1 error, 0 warnings)'), { problems: 1, errors: 1, warnings: 0 });
  });

  it('нет строки - null (0 проблем eslint ничего не печатает)', () => {
    assert.equal(parseEslintSummary(''), null);
    assert.equal(parseEslintSummary('что-то другое'), null);
  });

  it('запас бюджета: положительный, нулевой, превышение', () => {
    assert.equal(budgetReserve(177, 192), 15);
    assert.equal(budgetReserve(192, 192), 0);
    assert.equal(budgetReserve(193, 192), -1);
    assert.equal(budgetLine(177, 192), 'lint: warnings 177 из 192 (запас 15)');
    assert.equal(budgetLine(193, 192), 'lint: warnings 193 из 192 (превышение на 1)');
  });
});

describe('ci-local: план шагов из значений package.json', () => {
  it('lint всегда, test и e2e - только когда скрипты есть', () => {
    assert.deepEqual(productSteps({ pkg: {} }).map((step) => step.name), ['lint']);
    const full = productSteps({ pkg: { scripts: { lint: 'x', test: 'y', 'test:e2e': 'z' } } });
    assert.deepEqual(full.map((step) => step.name), ['lint', 'test']);
    assert.deepEqual(full[1].env, { VITEST_MAX_WORKERS: '8' });
    const withE2e = productSteps({ e2e: true, pkg: { scripts: { lint: 'x', test: 'y', 'test:e2e': 'z' } } });
    assert.deepEqual(withE2e.map((step) => step.name), ['lint', 'test', 'e2e']);
  });
});

describe('ci-local: прогон шагов', () => {
  const steps = productSteps({ pkg: { scripts: { lint: 'x', test: 'y' } } });
  const npmResults = (results) => {
    const calls = [];
    const runNpm = (args) => {
      calls.push(args.join(' '));
      return results[args[1]] ?? { status: 0, stdout: '', stderr: '' };
    };
    return { calls, runNpm };
  };

  it('зелёный прогон: все шаги по порядку', () => {
    const { calls, runNpm } = npmResults({ lint: { status: 0, stdout: '✖ 3 problems (0 errors, 3 warnings)', stderr: '' } });
    assert.equal(runSteps(steps, { budget: 3, runNpm }), 0);
    assert.deepEqual(calls, ['run lint', 'run test -- --maxWorkers=8']);
  });

  it('lint сверх бюджета - отказ, тест не запускается', () => {
    const { calls, runNpm } = npmResults({ lint: { status: 0, stdout: '✖ 4 problems (0 errors, 4 warnings)', stderr: '' } });
    assert.equal(runSteps(steps, { budget: 3, runNpm }), 1);
    assert.deepEqual(calls, ['run lint']);
  });

  it('красный lint - отказ с числами', () => {
    const { runNpm } = npmResults({ lint: { status: 2, stdout: '✖ 3 problems (1 error, 2 warnings)', stderr: '' } });
    assert.equal(runSteps(steps, { budget: 3, runNpm }), 1);
  });

  it('красный guard - отказ, зелёный - продолжение', () => {
    const { runNpm } = npmResults({});
    const plan = [...steps, { name: 'guard', kind: 'guard' }];
    assert.equal(runSteps(plan, { budget: 3, runNpm, runGuard: () => ({ status: 1 }) }), 1);
    assert.equal(runSteps(plan, { budget: 3, runNpm, runGuard: () => ({ status: 0 }) }), 0);
  });
});

describe('ci-local: CLI-окружение', () => {
  it('нет package.json - exit 2', () => {
    assert.equal(main({ argv: [], root: tempDir() }), 2);
  });

  it('нет node_modules - exit 2', () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { lint: 'eslint . --max-warnings 1' } }));
    assert.equal(main({ argv: [], root: dir }), 2);
  });

  it('нет бюджета lint - exit 2 с причиной', () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, 'node_modules'));
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { lint: 'eslint .' } }));
    assert.equal(main({ argv: [], root: dir }), 2);
  });

  it('неизвестный аргумент - exit 2', () => {
    assert.equal(main({ argv: ['--watch'], root: tempDir() }), 2);
  });
});
