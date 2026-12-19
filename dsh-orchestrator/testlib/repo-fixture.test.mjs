// Тесты хелпера фикстур repo-fixture: кэш базового репозитория не должен менять
// то, что видит тест - один коммит, чистое дерево, независимые копии.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, it } from 'node:test';

import { expect } from './expect.mjs';
import { commitRepo, copyBaseRepo } from './repo-fixture.mjs';

const dirs = [];
const mkdir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-fixture-test-'));
  dirs.push(dir);
  return dir;
};
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('repo-fixture: кэшированный базовый репозиторий', () => {
  it('даёт чистый репозиторий с одним базовым коммитом и файлами populate', () => {
    const dir = mkdir();
    let built = 0;
    copyBaseRepo(dir, 'self-test', (tpl) => {
      built += 1;
      fs.writeFileSync(path.join(tpl, 'a.txt'), 'a\n', 'utf8');
      fs.mkdirSync(path.join(tpl, 'sub'), { recursive: true });
      fs.writeFileSync(path.join(tpl, 'sub', 'b.txt'), 'b\n', 'utf8');
    });
    expect(git(dir, 'status', '--porcelain')).toBe('');
    expect(git(dir, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8')).toBe('a\n');
    expect(fs.readFileSync(path.join(dir, 'sub', 'b.txt'), 'utf8')).toBe('b\n');
    expect(built).toBe(1);
  });

  it('commitRepo дописывает файлы в тот же коммит, а не плодит второй', () => {
    const dir = mkdir();
    copyBaseRepo(dir, 'self-test-amend', (tpl) => fs.writeFileSync(path.join(tpl, 'base.txt'), 'base\n', 'utf8'));
    fs.writeFileSync(path.join(dir, 'added.txt'), 'added\n', 'utf8');
    commitRepo(dir, 'k1: base');
    expect(git(dir, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
    expect(git(dir, 'log', '-1', '--format=%s').trim()).toBe('k1: base');
    expect(git(dir, 'status', '--porcelain')).toBe('');
    expect(git(dir, 'ls-files').split('\n').filter(Boolean).sort()).toEqual(['added.txt', 'base.txt']);
  });

  it('копии независимы: правка одной не трогает другую и шаблон', () => {
    const key = 'self-test-isolation';
    const populate = (tpl) => fs.writeFileSync(path.join(tpl, 'shared.txt'), 'original\n', 'utf8');
    const one = mkdir();
    const two = mkdir();
    copyBaseRepo(one, key, populate);
    copyBaseRepo(two, key, populate);
    fs.writeFileSync(path.join(one, 'shared.txt'), 'changed\n', 'utf8');
    expect(fs.readFileSync(path.join(two, 'shared.txt'), 'utf8')).toBe('original\n');
    const three = mkdir();
    copyBaseRepo(three, key, populate);
    expect(fs.readFileSync(path.join(three, 'shared.txt'), 'utf8')).toBe('original\n');
  });
});
