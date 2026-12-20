// k4328: машинный гейт approve - строгая проверка evidence полного прогона.
// Чистые правила - из scripts/lib/review-tests.mjs, exit-коды раннера -
// реальным запуском scripts/review-tests.mjs в temp git-репозитории со stub-suite.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  changedFilesOf, evidenceProblems, parseMavenSummary, parseVitestSummary, sameCommit, sidesForPaths,
} from '../dsh-orchestrator/lib/process/review-tests.mjs';

const SHA = 'a'.repeat(40);
const RED = {
  version: 1, card: 'kT', commit: SHA, at: new Date().toISOString(), source: 'D:/repo',
  sides: ['frontend'],
  runs: [{ side: 'frontend', command: 'npm run test', exitCode: 0, timedOut: false, durationSec: 6, testFiles: 315, tests: 2485, passed: 2485, failed: 0, skipped: 0 }],
  ok: true,
};
const runOf = (over = {}) => ({ ...RED.runs[0], ...over });

describe('review-tests: стороны из путей коммита', () => {
  it('src → frontend, backend → backend, оба', () => {
    expect(sidesForPaths(['src/components/A.tsx'])).toEqual(['frontend']);
    expect(sidesForPaths(['backend/src/main/java/A.java'])).toEqual(['backend']);
    expect(sidesForPaths(['src/a.ts', 'backend/pom.xml'])).toEqual(['frontend', 'backend']);
  });

  it('docs/scripts не дают продуктовой стороны; слэши нормализуются', () => {
    expect(sidesForPaths(['docs/a.md', 'scripts/guard.mjs'])).toEqual([]);
    expect(sidesForPaths(['src\\a.ts', './backend/x.java'])).toEqual(['frontend', 'backend']);
    expect(sidesForPaths([])).toEqual([]);
  });
});

describe('review-tests: парсеры прогонов', () => {
  it('vitest: только passed и смешанная строка', () => {
    expect(parseVitestSummary(' Test Files  315 passed (315)\n      Tests  2485 passed (2485)'))
      .toEqual({ testFiles: 315, tests: 2485, passed: 2485, failed: 0, skipped: 0 });
    const mixed = parseVitestSummary(' Test Files  8 failed | 91 passed (99)\n      Tests  137 failed | 1011 passed | 2 skipped (1150)');
    expect(mixed).toMatchObject({ testFiles: 99, tests: 1150, passed: 1011, failed: 137, skipped: 2 });
  });

  it('vitest: нет итоговой строки - null', () => {
    expect(parseVitestSummary('что-то другое')).toBeNull();
  });

  it('maven: берётся последняя сводка surefire', () => {
    const out = 'Tests run: 2, Failures: 0, Errors: 0, Skipped: 0\n[INFO] Results:\nTests run: 819, Failures: 1, Errors: 2, Skipped: 3';
    expect(parseMavenSummary(out)).toEqual({ testFiles: null, tests: 819, passed: 813, failed: 3, skipped: 3 });
    expect(parseMavenSummary('BUILD SUCCESS')).toBeNull();
  });
});

describe('review-tests: сравнение коммитов', () => {
  it('полный и короткий sha одного коммита равны', () => {
    expect(sameCommit(SHA, SHA)).toBe(true);
    expect(sameCommit(SHA, SHA.slice(0, 10))).toBe(true);
    expect(sameCommit(SHA.slice(0, 7), SHA)).toBe(true);
  });

  it('разные/пустые - нет', () => {
    expect(sameCommit(SHA, 'b'.repeat(40))).toBe(false);
    expect(sameCommit('', SHA)).toBe(false);
  });
});

describe('review-tests: проверка evidence', () => {
  const problems = (over = {}) => evidenceProblems({ card: 'kT', commit: SHA, requiredSides: ['frontend'], ...over });

  it('валидный evidence - пусто', () => {
    expect(problems({ evidence: RED })).toEqual([]);
  });

  it('нет evidence / не объект - отказ', () => {
    expect(problems({ evidence: null }).join(' ')).toMatch(/не прочитан/);
    expect(problems({ evidence: 'строка' }).join(' ')).toMatch(/не прочитан/);
  });

  it('лишние поля и чужой version - отказ (строгая схема)', () => {
    expect(problems({ evidence: { ...RED, extra: 1 } }).join(' ')).toMatch(/лишние поля extra/);
    expect(problems({ evidence: { ...RED, version: 2 } }).join(' ')).toMatch(/version 2/);
  });

  it('чужая карточка и чужой commit - отказ', () => {
    expect(problems({ evidence: { ...RED, card: 'kOther' } }).join(' ')).toMatch(/карточки kOther/);
    expect(problems({ evidence: { ...RED, commit: 'b'.repeat(40) } }).join(' ')).toMatch(/evidence по коммиту/);
  });

  it('нет стороны, которую затрагивает коммит - отказ', () => {
    expect(problems({ evidence: { ...RED, sides: ['backend'], runs: [runOf({ side: 'backend', testFiles: null })] }, requiredSides: ['frontend', 'backend'] }).join(' '))
      .toMatch(/нет стороны frontend/);
  });

  it('красный прогон, нет чисел, таймаут - отказ', () => {
    expect(problems({ evidence: { ...RED, ok: false, runs: [runOf({ exitCode: 1, failed: 1, passed: 2484 })] } }).join(' ')).toMatch(/красный/);
    expect(problems({ evidence: { ...RED, runs: [runOf({ tests: 0, passed: 0 })] } }).join(' ')).toMatch(/без чисел|failed|≠/);
    expect(problems({ evidence: { ...RED, ok: false, runs: [runOf({ timedOut: true })] } }).join(' ')).toMatch(/таймаут/);
  });

  it('ok=true при красном прогоне - evidence врёт о себе', () => {
    const lie = { ...RED, runs: [runOf({ exitCode: 1, failed: 1, passed: 2484 })] };
    expect(problems({ evidence: lie }).join(' ')).toMatch(/ok=true при красных/);
  });

  it('passed+failed+skipped ≠ tests - отказ', () => {
    expect(problems({ evidence: { ...RED, runs: [runOf({ passed: 2480 })] } }).join(' ')).toMatch(/≠ tests/);
  });

  it('пустой sides и пустые runs при ok=true - валидно (нечего гонять)', () => {
    expect(evidenceProblems({ evidence: { ...RED, sides: [], runs: [] }, card: 'kT', commit: SHA, requiredSides: [] })).toEqual([]);
  });
});

describe('review-tests: файлы коммита из git', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-files-'));
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    git('init', '-q');
    git('config', 'user.email', 't@t');
    git('config', 'user.name', 't');
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'backend'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'x\n');
    fs.writeFileSync(path.join(dir, 'backend', 'b.java'), 'y\n');
    git('add', '.');
    git('commit', '-q', '-m', 'test: files');
  });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  it('читает файлы коммита; неизвестный коммит - null', () => {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    expect(changedFilesOf(commit, { from: dir }).sort()).toEqual(['backend/b.java', 'src/a.ts']);
    expect(changedFilesOf('deadbeef', { from: dir })).toBeNull();
  });
});

describe('review-tests CLI: writable worktree и exit-коды', () => {
  const SCRIPT = path.resolve('dsh-orchestrator/lib/cli/review-tests.mjs');
  let dir;
  let out;

  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  const commit = (message) => {
    git('add', '.');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const run = (commitSha) => {
    try {
      const stdout = execFileSync(process.execPath, [SCRIPT, '--card', 'kT', '--commit', commitSha, '--from', dir, '--out', out, '--timeout-min', '2'], { cwd: dir, encoding: 'utf8' });
      return { code: 0, out: stdout };
    } catch (e) {
      return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
    }
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-runner-'));
    out = path.join(dir, 'evidence.json');
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 't'], { cwd: dir });
  });
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  it('src-коммит: гоняет npm test, пишет evidence с числами, убирает worktree', () => {
    write('package.json', JSON.stringify({ name: 'f', version: '1.0.0', scripts: { test: 'node stub.mjs' } }));
    write('stub.mjs', "console.log(' Test Files  1 passed (1)'); console.log('      Tests  3 passed (3)');\n");
    write('src/a.ts', 'x\n');
    const sha = commit('test: src');
    const r = run(sha);
    expect(r.code).toBe(0);
    const ev = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(ev.sides).toEqual(['frontend']);
    expect(ev.commit).toBe(sha);
    expect(ev.ok).toBe(true);
    expect(ev.runs[0]).toMatchObject({ side: 'frontend', exitCode: 0, tests: 3, passed: 3, failed: 0 });
    const wt = path.join(path.dirname(dir), 'wt-review-tests-kT-' + sha.slice(0, 7));
    expect(fs.existsSync(wt)).toBe(false);
  });

  it('красный stub: evidence ok=false и exit 1 (явный отказ, а не молча зелено)', () => {
    write('package.json', JSON.stringify({ name: 'f', version: '1.0.0', scripts: { test: 'node stub.mjs' } }));
    write('stub.mjs', "console.log(' Test Files  1 failed (1)'); console.log('      Tests  1 failed | 2 passed (3)'); process.exit(1);\n");
    write('src/a.ts', 'x\n');
    const sha = commit('test: red');
    const r = run(sha);
    expect(r.code).toBe(1);
    const ev = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(ev.ok).toBe(false);
    expect(ev.runs[0]).toMatchObject({ exitCode: 1, failed: 1, passed: 2 });
  });

  it('docs-only коммит: sides [], runs [], ok, worktree не нужен', () => {
    write('docs/a.md', 'x\n');
    const sha = commit('docs: only');
    const r = run(sha);
    expect(r.code).toBe(0);
    const ev = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(ev.sides).toEqual([]);
    expect(ev.runs).toEqual([]);
    expect(ev.ok).toBe(true);
  });
});
