// k5866: guard принимает хуки, поставленные плагином (hook_install), и не красит их как чужие.
// k5889: продуктовые гейты в pre-commit — только для staged, затрагивающих продукт.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';

import { HOOK_NAMES, hookBody as pluginHookBody } from '../../tools/hooks.mjs';
import { commitMsgHookBody, hookBody, hookBodyProblem, prePushHookBody } from './hooks.mjs';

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
