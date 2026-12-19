// Git-хуки от бандла: маркер, идемпотентность, снятие с бэкапом и отказ коммита.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CLI_PATH, HOOK_NAMES, HookToolError, OWNER_MARKER, createHookTools, gitCommonDir, hookBody,
} from './hooks.mjs';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const dirs = [];

const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-hooks-'));
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

function git(repo, args, options = {}) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', ...options }).trim();
}

function repo() {
  const dir = tempDir();
  execFileSync('git', ['init', '-q', '-b', 'main', dir], { encoding: 'utf8' });
  git(dir, ['config', 'user.email', 'hooks@example.test']);
  git(dir, ['config', 'user.name', 'Hooks Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  return dir;
}

const hooksOf = (repoDir) => path.join(repoDir, '.git', 'hooks');
const read = (file) => fs.readFileSync(file, 'utf8');

describe('hookBody', () => {
  it('маркер владельца один раз и вызов CLI пакета вместо scripts/', () => {
    for (const name of HOOK_NAMES) {
      const body = hookBody(name);
      assert.match(body, /^#!\/bin\/sh\n/);
      assert.equal(body.split(OWNER_MARKER).length - 1, 1);
      assert.ok(body.includes('hook ' + name + ' "$@"'), body);
      assert.ok(body.includes(CLI_PATH.replace(/\\/g, '/')), body);
      assert.doesNotMatch(body, /scripts\//);
    }
    assert.throws(() => hookBody('post-commit'),
      (error) => error instanceof HookToolError && error.code === 'INVALID_ARGUMENT');
  });
});

describe('gitCommonDir', () => {
  it('из worktree возвращает общий каталог главного checkout', () => {
    const main = repo();
    fs.writeFileSync(path.join(main, 'init.txt'), 'init\n');
    git(main, ['add', 'init.txt']);
    git(main, ['commit', '-q', '-m', 'chore: init']);
    const wt = path.join(tempDir(), 'wt');
    git(main, ['worktree', 'add', '-q', '-b', 'slice', wt]);

    assert.equal(fs.realpathSync(gitCommonDir(wt)), fs.realpathSync(path.join(main, '.git')));
  });

  it('не git-каталог - CONFIG, пустой путь - INVALID_ARGUMENT', () => {
    assert.throws(() => gitCommonDir(tempDir()),
      (error) => error instanceof HookToolError && error.code === 'CONFIG');
    assert.throws(() => gitCommonDir(''),
      (error) => error instanceof HookToolError && error.code === 'INVALID_ARGUMENT');
  });
});

describe('hookInstall и hookUninstall', () => {
  it('чужой хук бэкапится байт-в-байт, повтор идемпотентен, снятие возвращает исходник', () => {
    const dir = repo();
    const hooksDir = hooksOf(dir);
    fs.mkdirSync(hooksDir, { recursive: true });
    const original = Buffer.from('#!/bin/sh\r\n# чужой хук\necho old', 'utf8');
    fs.writeFileSync(path.join(hooksDir, 'pre-commit'), original);

    const tools = createHookTools({ root: dir });
    assert.equal(tools.hookInstall().ok, true);
    const backup = path.join(hooksDir, 'pre-commit.dsh-backup');
    assert.deepEqual(fs.readFileSync(backup), original);
    const installed = read(path.join(hooksDir, 'pre-commit'));
    assert.match(installed, new RegExp(OWNER_MARKER));
    assert.match(installed, /hook pre-commit "\$@"/);

    assert.equal(tools.hookInstall().ok, true);
    assert.equal(read(path.join(hooksDir, 'pre-commit')), installed);
    assert.deepEqual(fs.readFileSync(backup), original);

    assert.equal(tools.hookUninstall().ok, true);
    assert.deepEqual(fs.readFileSync(path.join(hooksDir, 'pre-commit')), original);
    assert.equal(fs.existsSync(backup), false);
  });

  it('свой хук без бэкапа удаляется, чужой без бэкапа не трогается', () => {
    const dir = repo();
    const tools = createHookTools({ root: dir });
    tools.hookInstall();
    const foreign = Buffer.from('#!/bin/sh\necho foreign\n');
    fs.writeFileSync(path.join(hooksOf(dir), 'pre-push'), foreign);

    const result = tools.hookUninstall();

    assert.deepEqual(result.hooks.map((hook) => [hook.name, hook.action]), [
      ['pre-commit', 'removed'], ['commit-msg', 'removed'], ['pre-push', 'untouched'],
    ]);
    assert.equal(fs.existsSync(path.join(hooksOf(dir), 'pre-commit')), false);
    assert.deepEqual(fs.readFileSync(path.join(hooksOf(dir), 'pre-push')), foreign);
  });

  it('подменённый после установки чужой хук не перезаписывается', () => {
    const dir = repo();
    const hooksDir = hooksOf(dir);
    fs.mkdirSync(hooksDir, { recursive: true });
    fs.writeFileSync(path.join(hooksDir, 'pre-commit'), '#!/bin/sh\necho original\n');
    const tools = createHookTools({ root: dir });
    tools.hookInstall();
    const replaced = Buffer.from('#!/bin/sh\necho replaced\n');
    fs.writeFileSync(path.join(hooksDir, 'pre-commit'), replaced);

    assert.throws(() => tools.hookInstall(),
      (error) => error instanceof HookToolError && error.code === 'HOOK_CONFLICT');
    assert.deepEqual(fs.readFileSync(path.join(hooksDir, 'pre-commit')), replaced);
    assert.equal(read(path.join(hooksDir, 'pre-commit.dsh-backup')), '#!/bin/sh\necho original\n');
  });
});

describe('bin пакета', () => {
  it('package.json объявляет dsh-orchestrator на существующем bin/cli.mjs', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
    assert.equal(pkg.bin['dsh-orchestrator'], 'bin/cli.mjs');
    assert.equal(fs.existsSync(path.join(packageRoot, pkg.bin['dsh-orchestrator'])), true);
  });
});

describe('коммит через установленный хук', () => {
  it('реальный CLI отклоняет плохой заголовок и пропускает хороший', () => {
    const dir = repo();
    createHookTools({ root: dir }).hookInstall();
    // Проверяется commit-msg: guard-хукам в temp-репо нечего судить - там нет доски и журналов.
    fs.rmSync(path.join(hooksOf(dir), 'pre-commit'));
    fs.rmSync(path.join(hooksOf(dir), 'pre-push'));
    fs.writeFileSync(path.join(dir, 'file.txt'), 'one\n');
    git(dir, ['add', 'file.txt']);

    assert.throws(() => git(dir, ['commit', '-m', 'плохой заголовок'], { stdio: 'pipe' }),
      (error) => /Conventional Commits/.test(String(error.stderr)));
    assert.throws(() => git(dir, ['rev-parse', '--verify', 'HEAD']));

    git(dir, ['commit', '-m', 'feat(k5866): реальный CLI в хуке']);
    assert.equal(git(dir, ['log', '-1', '--pretty=%s']), 'feat(k5866): реальный CLI в хуке');
  });
});
