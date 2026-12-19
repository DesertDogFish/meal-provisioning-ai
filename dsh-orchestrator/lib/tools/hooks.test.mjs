// Git-хуки от бандла: маркер, идемпотентность, снятие с бэкапом и отказ коммита.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';

import {
  HOOK_NAMES, HookToolError, OWNER_MARKER, createHookTools, gitCommonDir, hookBody,
} from './hooks.mjs';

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
      assert.match(body, new RegExp('dsh-orchestrator hook ' + name + ' "\\$@"'));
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
    assert.match(installed, /dsh-orchestrator hook pre-commit/);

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

describe('коммит через установленный хук', () => {
  it('красный guard отклоняет коммит, зелёный пропускает', () => {
    const dir = repo();
    const bin = tempDir();
    const log = path.join(bin, 'calls.log');
    const red = path.join(bin, 'red');
    const cli = path.join(bin, 'dsh-orchestrator');
    fs.writeFileSync(cli, [
      '#!/bin/sh',
      'echo "$2" >> "$DSH_HOOK_LOG"',
      'if [ -f "$DSH_HOOK_RED" ]; then echo "guard red" >&2; exit 1; fi',
      'exit 0',
      '',
    ].join('\n'));
    fs.chmodSync(cli, 0o755);
    createHookTools({ root: dir }).hookInstall();
    fs.writeFileSync(path.join(dir, 'file.txt'), 'one\n');
    git(dir, ['add', 'file.txt']);
    const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
    const env = {
      ...process.env,
      [pathKey]: bin + path.delimiter + process.env[pathKey],
      DSH_HOOK_LOG: log,
      DSH_HOOK_RED: red,
    };

    fs.writeFileSync(red, '1');
    assert.throws(() => git(dir, ['commit', '-m', 'feat: red'], { env, stdio: 'pipe' }),
      (error) => /guard red/.test(String(error.stderr)));
    assert.match(read(log), /pre-commit/);
    assert.throws(() => git(dir, ['rev-parse', '--verify', 'HEAD']));

    fs.rmSync(red);
    git(dir, ['commit', '-m', 'feat: green'], { env });
    assert.equal(git(dir, ['log', '-1', '--pretty=%s']), 'feat: green');
    assert.match(read(log), /commit-msg/);
  });
});
