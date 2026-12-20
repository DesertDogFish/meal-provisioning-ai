import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { unsealTree, verifyReviewDir } from '../dsh-orchestrator/lib/process/review-readonly.mjs';

const CLI = path.resolve('dsh-orchestrator/lib/cli/review-checkout.mjs');
let roots = [];

const freshRoot = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'review-ro-'));
  roots.push(d);
  return d;
};
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function makeRepo() {
  const root = freshRoot();
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  git(repo, ['init', '-q']);
  git(repo, ['config', 'user.email', 'test@example.com']);
  git(repo, ['config', 'user.name', 'test']);
  fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
  fs.mkdirSync(path.join(repo, 'src'));
  fs.writeFileSync(path.join(repo, 'src', 'b.js'), 'export const b = 1;\n');
  git(repo, ['add', '.']);
  git(repo, ['commit', '-qm', 'init']);
  return { root, repo, commit: git(repo, ['rev-parse', 'HEAD']) };
}

const create = ({ repo, commit, dir, card = 'k1' }) => execFileSync(
  process.execPath,
  [CLI, 'create', '--card', card, '--commit', commit, '--reviewer', 'review-1', '--from', repo, '--dir', dir],
  { encoding: 'utf8' },
);

afterEach(() => {
  for (const d of roots) {
    try { unsealTree(d); } catch { /* уже снят или удалён */ }
    fs.rmSync(d, { recursive: true, force: true });
  }
  roots = [];
});

describe('reviewer-readonly: снимок ревью - read-only и без права коммита', () => {
  it('снимок запечатан: запись в файл среза отклоняется, .git нет, verify зелёный', () => {
    const { root, repo, commit } = makeRepo();
    const dir = path.join(root, 'snap');
    create({ repo, commit, dir });

    expect(fs.existsSync(path.join(dir, '.git'))).toBe(false);
    expect(verifyReviewDir(dir, { card: 'k1', commit })).toMatchObject({ ok: true });

    expect(() => fs.writeFileSync(path.join(dir, 'a.txt'), 'hack\n')).toThrow(/EPERM|EACCES/);
  });

  it('снял защиту и поправил файл - verify красный, approve из такого снимка не принимается', () => {
    const { root, repo, commit } = makeRepo();
    const dir = path.join(root, 'snap');
    create({ repo, commit, dir });

    const target = path.join(dir, 'a.txt');
    fs.chmodSync(target, 0o666);
    fs.writeFileSync(target, 'hack\n');
    fs.chmodSync(target, 0o444);

    const v = verifyReviewDir(dir, { card: 'k1', commit });
    expect(v.ok).toBe(false);
    expect(v.problems.join(' ')).toMatch(/дерево снимка изменилось/);
  });

  it('снимок другой карточки или коммита не подходит', () => {
    const { root, repo, commit } = makeRepo();
    const dir = path.join(root, 'snap');
    create({ repo, commit, dir });

    expect(verifyReviewDir(dir, { card: 'k2', commit }).ok).toBe(false);
    expect(verifyReviewDir(dir, { card: 'k1', commit: 'f'.repeat(40) }).ok).toBe(false);
  });

  it('k4614 #13: снимок по коммиту, который не HEAD, при грязном главном checkout', () => {
    const { root, repo, commit } = makeRepo();
    fs.writeFileSync(path.join(repo, 'next.txt'), 'second\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-qm', 'second']);
    fs.writeFileSync(path.join(repo, 'dirty.txt'), 'not committed\n');
    const dir = path.join(root, 'snap');
    create({ repo, commit, dir });
    expect(verifyReviewDir(dir, { card: 'k1', commit })).toMatchObject({ ok: true });
    expect(fs.existsSync(path.join(dir, 'next.txt'))).toBe(false);
  });

  it('create отказывается от грязного worktree кодера: ревьюировать нечего', () => {
    const { root, repo, commit } = makeRepo();
    const wt = path.join(root, 'wt-coder');
    git(repo, ['worktree', 'add', '--detach', wt, commit]);
    fs.writeFileSync(path.join(wt, 'dirty.txt'), 'not committed\n');
    expect(() => create({ repo: wt, commit, dir: path.join(root, 'snap') })).toThrow();
  });

  it('remove снимает защиту и удаляет снимок', () => {
    const { root, repo, commit } = makeRepo();
    const dir = path.join(root, 'snap');
    create({ repo, commit, dir });
    execFileSync(process.execPath, [CLI, 'remove', '--dir', dir], { encoding: 'utf8' });
    expect(fs.existsSync(dir)).toBe(false);
  });
});
