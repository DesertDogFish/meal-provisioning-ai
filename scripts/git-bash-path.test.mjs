// k4579: Git-bash в PATH - чтобы scripts-тесты на Windows не уходили в WSL-заглушку bash.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { findGitBash, pathKey, withGitBashPath } from './git-bash-path.mjs';

const ROOT = process.cwd();

/** exists по множеству путей: реальная ФС в тестах не нужна. */
const existsIn = (...files) => {
  const set = new Set(files.map((f) => path.win32.resolve(f).toLowerCase()));
  return (file) => set.has(path.win32.resolve(file).toLowerCase());
};

describe('findGitBash', () => {
  it('не Windows → null (поведение прежнее)', () => {
    expect(findGitBash({ platform: 'linux', env: { PATH: '/usr/bin' } })).toBeNull();
  });

  it('git.exe из PATH → соседний bin с bash.exe', () => {
    const env = { PATH: 'C:\\Windows\\system32;D:\\Program Files\\Git\\cmd' };
    const exists = existsIn('D:/Program Files/Git/cmd/git.exe', 'D:/Program Files/Git/bin/bash.exe');
    expect(findGitBash({ platform: 'win32', env, exists })).toBe(path.win32.resolve('D:/Program Files/Git/bin'));
  });

  it('GIT_BASH важнее PATH', () => {
    const env = { GIT_BASH: 'E:/PortableGit/bin', PATH: 'D:\\Git\\cmd' };
    const exists = existsIn('E:/PortableGit/bin/bash.exe', 'D:/Git/cmd/git.exe', 'D:/Git/bin/bash.exe');
    expect(findGitBash({ platform: 'win32', env, exists })).toBe(path.win32.resolve('E:/PortableGit/bin'));
  });

  it('Git нет → null, а не выдуманный путь', () => {
    expect(findGitBash({ platform: 'win32', env: { PATH: 'C:\\Windows' }, exists: () => false })).toBeNull();
  });
});

describe('withGitBashPath', () => {
  const dir = path.join('opt', 'git', 'bin');

  it('добавляет каталог первым и убирает дубль из хвоста', () => {
    const env = { PATH: [path.join('usr', 'bin'), dir].join(path.delimiter) };
    const r = withGitBashPath(env, dir);
    expect(r.added).toBe(dir);
    expect(r.env.PATH.split(path.delimiter)).toEqual([dir, path.join('usr', 'bin')]);
  });

  it('уже первый → ничего не меняет', () => {
    const env = { PATH: [dir, path.join('usr', 'bin')].join(path.delimiter) };
    const r = withGitBashPath(env, dir);
    expect(r.added).toBeNull();
    expect(r.env).toBe(env);
  });

  it('ключ Path (регистр Windows) сохраняется', () => {
    const r = withGitBashPath({ Path: 'C:\\Windows' }, 'D:\\Git\\bin');
    expect(pathKey({ ...r.env })).toBe('Path');
    expect(r.env.Path.startsWith('D:\\Git\\bin')).toBe(true);
    expect(r.env.PATH).toBeUndefined();
  });

  it('нет каталога → env без изменений', () => {
    const env = { PATH: 'x' };
    expect(withGitBashPath(env, null)).toEqual({ env, added: null });
  });
});

describe('CLI-обёртка', () => {
  it('запускает команду и (на Windows с Git) ставит Git-bash первым в PATH', () => {
    const out = execFileSync(process.execPath, [
      path.join('scripts', 'git-bash-path.mjs'),
      'node', '-e', "console.log(process.env.PATH.split(require('node:path').delimiter)[0])",
    ], { cwd: ROOT, encoding: 'utf8' });
    const first = out.trim().split(/\r?\n/).pop();
    if (process.platform === 'win32' && findGitBash()) {
      expect(first.toLowerCase()).toBe(findGitBash().toLowerCase());
    } else {
      expect(typeof first).toBe('string');
    }
  });
});
