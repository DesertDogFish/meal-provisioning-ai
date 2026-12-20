// k5866: guard принимает хуки, поставленные плагином (hook_install), и не красит их как чужие.
// k5889: продуктовые гейты в pre-commit — только для staged, затрагивающих продукт.
// k5905: продуктовые проверки и CI-гейт в pre-push — только для пуш-диапазона с продуктом.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';

import { HOOK_NAMES, hookBody as pluginHookBody } from '../../tools/hooks.mjs';
import { commitMsgHookBody, hookBody, hookBodyProblem, prePushHookBody } from './hooks.mjs';
import { needsProductChecks } from './push-scope.mjs';

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-hook-body-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});
function git(dir, args, options = {}) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', ...options }).trim();
}
const STUB_SCRIPTS = {
  'check-staged-scope.mjs': 'check-staged-scope',
  'guard.mjs': 'guard',
  'lint-budget.mjs': 'lint-budget',
  'coverage-gate.mjs': 'coverage-gate',
  'dep-budget.mjs': 'dep-budget',
  'dup-budget.mjs': 'dup-budget',
};
const PRODUCT_STUBS = new Set(['lint-budget', 'coverage-gate', 'dep-budget', 'dup-budget']);
function hookRepo({ productFails = false } = {}) {
  const dir = tempDir();
  execFileSync('git', ['init', '-q', '-b', 'main', dir], { encoding: 'utf8' });
  git(dir, ['config', 'user.email', 'hooks@example.test']);
  git(dir, ['config', 'user.name', 'Hooks Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  git(dir, ['config', 'core.autocrlf', 'false']);
  const hook = path.join(dir, '.git', 'hooks', 'pre-commit');
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, hookBody(), 'utf8');
  try { fs.chmodSync(hook, 0o755); } catch { /* Windows не всегда умеет */ }
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const [file, label] of Object.entries(STUB_SCRIPTS)) {
    const code = productFails && PRODUCT_STUBS.has(label) ? 1 : 0;
    const stub = [
      'import fs from "node:fs";',
      'fs.appendFileSync(".calls.log", ' + JSON.stringify(label + '\n') + ');',
      'process.exit(' + code + ');',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(dir, 'scripts', file), stub, 'utf8');
  }
  fs.mkdirSync(path.join(dir, 'coverage'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'coverage', 'coverage-summary.json'), '{}\n', 'utf8');
  return dir;
}
const calls = (dir) => {
  const file = path.join(dir, '.calls.log');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean) : [];
};
function stageAndCommit(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
    git(dir, ['add', rel]);
  }
  return git(dir, ['commit', '-q', '-m', 'fix(k5889): проба pre-commit'], { stdio: 'pipe' });
}

describe('hookBodyProblem: хук от генератора', () => {
  it('тело от hook_install плагина проходит для каждого хука', () => {
    for (const name of HOOK_NAMES) {
      assert.equal(hookBodyProblem(name, pluginHookBody(name)), null, name);
    }
  });

  it('старые хуки от install-hooks.mjs пока принимаются', () => {
    assert.equal(hookBodyProblem('pre-commit', hookBody()), null);
    assert.equal(hookBodyProblem('commit-msg', commitMsgHookBody()), null);
    assert.equal(hookBodyProblem('pre-push', prePushHookBody()), null);
  });

  it('чужое тело без маркеров - по-прежнему проблема', () => {
    for (const body of ['', '#!/bin/sh\necho hi\n', null]) {
      assert.match(hookBodyProblem('pre-commit', body), /не установлен или не от генератора/);
    }
  });

  it('старый pre-commit без --pre-commit - проблема (k4612)', () => {
    const body = hookBody().replace('--strict --pre-commit', '--strict');
    assert.match(hookBodyProblem('pre-commit', body), /--pre-commit/);
  });

  it('хук плагина, зовущий не тот хук, - проблема', () => {
    assert.match(hookBodyProblem('pre-commit', pluginHookBody('commit-msg')), /не зовёт CLI/);
  });
});

describe('k5889: продуктовые гейты pre-commit только для staged продукта', () => {
  it('staged только dsh-orchestrator/** - продуктовые проверки не зовутся, коммит проходит', () => {
    const dir = hookRepo({ productFails: true });
    stageAndCommit(dir, { 'dsh-orchestrator/lib/change.mjs': 'export const x = 1;\n' });
    assert.deepEqual(calls(dir), ['check-staged-scope', 'guard']);
  });

  for (const file of ['src/app.ts', 'backend/App.java']) {
    it('staged ' + file + ' - продуктовый гейт по-прежнему блокирует коммит', () => {
      const dir = hookRepo({ productFails: true });
      assert.throws(
        () => stageAndCommit(dir, { [file]: 'x\n' }),
        (error) => /линт-бюджет превышен/.test(String(error.stderr)),
      );
      assert.deepEqual(calls(dir), ['check-staged-scope', 'guard', 'lint-budget']);
      assert.throws(() => git(dir, ['rev-parse', '--verify', 'HEAD'], { stdio: 'pipe' }));
    });
  }

  it('staged src/backend - прогоняются все продуктовые проверки (lint, coverage, dep, dup)', () => {
    const dir = hookRepo();
    stageAndCommit(dir, { 'src/app.ts': 'export const x = 1;\n', 'backend/App.java': 'class App {}\n' });
    assert.deepEqual(calls(dir), [
      'check-staged-scope', 'guard', 'lint-budget', 'coverage-gate', 'dep-budget', 'dup-budget',
    ]);
  });
});

describe('k5905: процессные пути не требуют продуктовых проверок', () => {
  // k5980: продуктовые префиксы - настройка проекта; в тесте они заданы явно, без store.
  const SOURCE_PREFIXES = ['src/', 'backend/', 'e2e/'];

  it('бандл, доска, доки, скиллы и скрипты - процесс', () => {
    const paths = ['dsh-orchestrator/lib/x.mjs', 'tasks/a.md', 'docs/b.md', 'skills/c.md', 'scripts/d.mjs'];
    assert.equal(needsProductChecks(paths, { sourcePrefixes: SOURCE_PREFIXES }), false);
  });

  it('продуктовые пути - проверки нужны', () => {
    for (const file of ['src/app.ts', 'backend/App.java', 'e2e/spec.ts']) {
      assert.equal(needsProductChecks([file], { sourcePrefixes: SOURCE_PREFIXES }), true, file);
    }
  });

  it('пустой список префиксов - продуктовых путей нет: проверки не нужны', () => {
    assert.equal(needsProductChecks(['src/app.ts', 'backend/App.java'], { sourcePrefixes: [] }), false);
  });

  it('диапазон не определился - проверки как раньше', () => {
    assert.equal(needsProductChecks([], { known: false, sourcePrefixes: SOURCE_PREFIXES }), true);
  });
});

describe('k5905: pre-push - продуктовые проверки только для продуктового диапазона', () => {
  const PUSH_STUBS = {
    'check-coverage-include.mjs': 'check-coverage-include',
    'guard.mjs': 'guard',
    'ci-local.mjs': 'ci-local',
  };
  const PRODUCT_STUBS = new Set(['check-coverage-include', 'ci-local']);

  /** Репо с bare-remote и установленным pre-push; push-scope и его импорт - настоящие. */
  function pushRepo({ productFails = false } = {}) {
    const root = tempDir();
    const remote = path.join(root, 'remote.git');
    const work = path.join(root, 'work');
    execFileSync('git', ['init', '-q', '--bare', remote], { encoding: 'utf8' });
    execFileSync('git', ['init', '-q', '-b', 'main', work], { encoding: 'utf8' });
    git(work, ['config', 'user.email', 'hooks@example.test']);
    git(work, ['config', 'user.name', 'Hooks Test']);
    git(work, ['config', 'commit.gpgsign', 'false']);
    git(work, ['config', 'core.autocrlf', 'false']);
    git(work, ['remote', 'add', 'origin', remote.replace(/\\/g, '/')]);
    const hook = path.join(work, '.git', 'hooks', 'pre-push');
    fs.mkdirSync(path.dirname(hook), { recursive: true });
    fs.writeFileSync(hook, prePushHookBody(), 'utf8');
    try { fs.chmodSync(hook, 0o755); } catch { /* Windows не всегда умеет */ }
    const here = import.meta.dirname;
    const scopeDir = path.join(work, 'dsh-orchestrator', 'lib', 'guard', 'lib');
    fs.mkdirSync(scopeDir, { recursive: true });
    fs.copyFileSync(path.join(here, 'push-scope.mjs'), path.join(scopeDir, 'push-scope.mjs'));
    const processDir = path.join(work, 'dsh-orchestrator', 'lib', 'process');
    fs.mkdirSync(processDir, { recursive: true });
    fs.copyFileSync(path.join(here, '..', '..', 'process', 'staged-scope.mjs'), path.join(processDir, 'staged-scope.mjs'));
    // k5980: staged-scope читает префиксы продукта из store. В тестовом репозитории store нет,
    // поэтому подкладываем минимальную заглушку раскладки - тест проверяет связку хука, не чтение настроек.
    fs.writeFileSync(
      path.join(work, 'dsh-orchestrator', 'lib', 'runtime-paths.mjs'),
      'export const productSourcePrefixes = () => ' + JSON.stringify(['src/', 'backend/', 'e2e/']) + ';\n',
      'utf8',
    );
    fs.mkdirSync(path.join(work, 'scripts'), { recursive: true });
    for (const [file, label] of Object.entries(PUSH_STUBS)) {
      const code = productFails && PRODUCT_STUBS.has(label) ? 1 : 0;
      fs.writeFileSync(path.join(work, 'scripts', file), [
        'import fs from "node:fs";',
        'fs.appendFileSync(".calls.log", ' + JSON.stringify(label + '\n') + ');',
        // ci-local получает stdin хука: refs не теряются, CI-гейт судит тот же диапазон.
        ...(label === 'ci-local' ? ['fs.writeFileSync(".stdin.log", fs.readFileSync(0, "utf8"));'] : []),
        'process.exit(' + code + ');',
        '',
      ].join('\n'), 'utf8');
    }
    git(work, ['add', '.']);
    git(work, ['commit', '-q', '-m', 'chore: init process tree']);
    return { work, remote };
  }
  const push = ({ work }) => git(work, ['push', 'origin', 'main'], { stdio: 'pipe' });
  const commitFile = ({ work }, rel, content, message) => {
    const full = path.join(work, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
    git(work, ['add', rel]);
    git(work, ['commit', '-q', '-m', message]);
  };
  const resetCalls = ({ work }) => fs.rmSync(path.join(work, '.calls.log'), { force: true });

  it('процессный диапазон: только guard, продуктовые скрипты не зовутся, пуш проходит', () => {
    const repo = pushRepo({ productFails: true });
    push(repo);
    assert.deepEqual(calls(repo.work), ['guard']);
    assert.equal(git(repo.remote, ['rev-parse', 'main']), git(repo.work, ['rev-parse', 'HEAD']));
  });

  it('продуктовый диапазон: coverage-include, guard и ci-local зовутся, refs доходят до ci-local', () => {
    const repo = pushRepo();
    push(repo);
    resetCalls(repo);
    commitFile(repo, 'src/app.ts', 'export const x = 1;\n', 'feat: продуктовая правка');
    push(repo);
    assert.deepEqual(calls(repo.work), ['check-coverage-include', 'guard', 'ci-local']);
    const head = git(repo.work, ['rev-parse', 'HEAD']);
    assert.match(fs.readFileSync(path.join(repo.work, '.stdin.log'), 'utf8'), new RegExp('refs/heads/main ' + head));
  });

  it('продуктовый диапазон с красной проверкой: пуш отклонён', () => {
    const repo = pushRepo({ productFails: true });
    push(repo);
    resetCalls(repo);
    const before = git(repo.remote, ['rev-parse', 'main']);
    commitFile(repo, 'backend/App.java', 'class App {}\n', 'feat: бэкенд');
    assert.throws(() => push(repo));
    assert.deepEqual(calls(repo.work), ['check-coverage-include']);
    assert.equal(git(repo.remote, ['rev-parse', 'main']), before);
  });
});
