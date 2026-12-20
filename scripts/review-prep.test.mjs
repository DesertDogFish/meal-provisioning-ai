// Тесты scripts/review-prep.mjs: один вызов даёт снимок, evidence и команду вердикта,
// а сбой evidence - отказ с причиной, а не тихий «снимок готов».
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { unsealTree } from '../dsh-orchestrator/lib/process/review-readonly.mjs';

const CLI = path.resolve('dsh-orchestrator/lib/cli/review-prep.mjs');
let roots = [];
let snaps = [];

const freshRoot = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-prep-'));
  roots.push(dir);
  return dir;
};
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function makeRepo(files = { 'docs/readme.md': 'one\n' }) {
  const root = freshRoot();
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  git(repo, ['init', '-q']);
  git(repo, ['config', 'user.email', 'test@example.com']);
  git(repo, ['config', 'user.name', 'test']);
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), body, 'utf8');
  }
  git(repo, ['add', '.']);
  git(repo, ['commit', '-qm', 'init']);
  return { root, repo, commit: git(repo, ['rev-parse', 'HEAD']) };
}

const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 180000 });

afterEach(() => {
  for (const dir of snaps.splice(0)) {
    try { if (fs.existsSync(dir)) unsealTree(dir); } catch { /* уже снят */ }
  }
  for (const dir of roots.splice(0)) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* занято - уберёт система */ }
  }
});

describe('review-prep: снимок + evidence + команда одним вызовом', () => {
  it('печатает каталог снимка, evidence-файл и готовую команду review-record', () => {
    const { root, repo, commit } = makeRepo();
    const dir = path.join(root, 'snap');
    snaps.push(dir);
    const out = path.join(root, 'evidence.json');
    const r = run(['--card', 'k1', '--commit', commit, '--from', repo, '--dir', dir, '--out', out]);

    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(fs.existsSync(path.join(dir, 'docs', 'readme.md'))).toBe(true);
    expect(fs.existsSync(path.join(dir, '.git'))).toBe(false);
    const evidence = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(evidence).toMatchObject({ card: 'k1', commit, ok: true, sides: [] });
    expect(r.stdout).toMatch(/review-record\.mjs --card k1 --reviewer review-1 --verdict approve/);
    expect(r.stdout).toContain('--review-dir "' + dir + '"');
    expect(r.stdout).toContain('--tests "' + out + '"');
  });

  it('сбой evidence - отказ с причиной, снимок и evidence остаются для разбора', () => {
    const { root, repo, commit } = makeRepo({ 'src/a.ts': 'export const a = 1;\n' });
    const dir = path.join(root, 'snap');
    snaps.push(dir);
    const out = path.join(root, 'evidence.json');
    const r = run(['--card', 'k1', '--commit', commit, '--from', repo, '--dir', dir, '--out', out, '--timeout-min', '1']);

    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/evidence не подтверждает/);
    expect(r.stderr).not.toMatch(/ревью-подготовка готова/);
    expect(fs.existsSync(dir)).toBe(true);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).ok).toBe(false);
  });

  it('без обязательных флагов - код 2 и подсказка', () => {
    const r = run(['--card', 'k1']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/--commit/);
  });

  it('несуществующий коммит - код 2 до создания снимка', () => {
    const { root, repo } = makeRepo();
    const dir = path.join(root, 'snap');
    const r = run(['--card', 'k1', '--commit', 'f'.repeat(40), '--from', repo, '--dir', dir]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/не найден/);
    expect(fs.existsSync(dir)).toBe(false);
  });
});
