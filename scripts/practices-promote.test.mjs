// Подъём практик: promote-all, возраст кандидатов и автоподъём на интеграции.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { candidateAgeProblems, candidateIteration, iterationDatesFromMetrics, parsePractices, promoteAllCandidates } from '../dsh-orchestrator/lib/guard/lib/practices.mjs';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';

let dir = null;

function makeDir(files = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'practices-promote-'));
  for (const [name, body] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, body, 'utf8');
  }
  return dir;
}

const practicesFile = (active, candidates) => [
  '# Практики',
  '',
  '## Активные',
  '',
  active.join('\n'),
  '',
  '## Кандидаты',
  '',
  '<!-- комментарий -->',
  ...candidates,
  '',
].join('\n');

describe('практики: promote-all', () => {
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('поднимает всех кандидатов с сохранением порядка и вытесняет лишних снизу', () => {
    const active = Array.from({ length: 60 }, (_, i) => `- [process] п${i} — k1, 1 · 01.01`);
    const text = practicesFile(active, [
      '- [tests] первый — k9, 3/3 · 14.12.2026',
      '- [debug] второй — k9, 1/2 · 14.12.2026',
    ]);
    const r = promoteAllCandidates(text);
    expect(r.promoted).toHaveLength(2);
    expect(r.evicted).toHaveLength(2);
    const p = parsePractices(r.text);
    expect(p.candidates).toHaveLength(0);
    expect(p.active).toHaveLength(60);
    expect(p.active[0].text).toContain('первый');
    expect(p.active[1].text).toContain('второй');
    expect(r.evicted.join('\n')).toContain('п59');
    expect(r.evicted.join('\n')).toContain('п58');
    expect(r.text).toContain('<!-- комментарий -->');
  });

  it('без кандидатов текст не меняется', () => {
    const text = practicesFile(['- [process] база — k1, 1 · 14.12.2026'], []);
    const r = promoteAllCandidates(text);
    expect(r.promoted).toEqual([]);
    expect(r.evicted).toEqual([]);
    expect(r.text).toBe(text);
  });

  it('CLI promote-all поднимает, пишет архив и молчит при пустой секции', () => {
    makeDir();
    copyScriptsFixture(dir, ['practices.mjs']);
    const active = Array.from({ length: 60 }, (_, i) => `- [process] п${i} — k1, 1 · 01.01`);
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs', 'practices.md'), practicesFile(active, ['- [tests] новый приём — k9, 3/3 · 14.12.2026']), 'utf8');
    const run = () => execFileSync('node', ['scripts/practices.mjs', 'promote-all'], { cwd: dir, encoding: 'utf8' });
    expect(run()).toMatch(/поднято: 1/);
    expect(parsePractices(fs.readFileSync(path.join(dir, 'docs', 'practices.md'), 'utf8')).candidates).toHaveLength(0);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'archive', 'practices-evicted.md'), 'utf8')).toContain('п59');
    expect(run()).toMatch(/кандидатов нет/);
  });
});

describe('практики: возраст кандидатов', () => {
  it('считает итерацию по k-id, иначе по дате, и ловит кандидатов старше окна', () => {
    const cardMap = new Map([['k9', 10], ['k11', 12]]);
    const dates = iterationDatesFromMetrics('| 2026-12-14 | k9 | 1 |\n| 2026-12-15 | k11 | 1 |', cardMap);
    expect(candidateIteration('старая — k9 · 14.12.2026', { cardMap, iterationDates: dates })).toEqual({ iteration: 10, via: 'card' });
    expect(candidateIteration('без карточки — доказательство · 15.12.2026', { cardMap, iterationDates: dates })).toEqual({ iteration: 12, via: 'date' });
    const parsed = parsePractices(practicesFile(
      ['- [process] база — k1, 1 · 14.12.2026'],
      [
        '- [tests] старая — k9, 2/2 · 14.12.2026',
        '- [process] свежая — k11, 1/1 · 15.12.2026',
        '- [debug] по дате — доказательство · 14.12.2026',
        '- [process] без возраста — доказательство',
      ],
    ));
    const { aged, unknown } = candidateAgeProblems(parsed, { current: 13, window: 1, cardMap, iterationDates: dates });
    expect(aged.map((c) => c.tag)).toEqual(['tests', 'debug']);
    expect(aged[0]).toMatchObject({ age: 3, iteration: 10, via: 'card' });
    expect(aged[1]).toMatchObject({ age: 3, iteration: 10, via: 'date' });
    expect(unknown).toHaveLength(1);
  });
});

describe('интеграция: кандидаты не переживают мерж', () => {
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('integrate.mjs после мержа поднимает кандидатов отдельным коммитом', () => {
    makeDir();
    copyScriptsFixture(dir, ['integrate.mjs', 'practices.mjs']);
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    git('symbolic-ref', 'HEAD', 'refs/heads/main');
    git('config', 'user.email', 't@t');
    git('config', 'user.name', 't');
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    const base = practicesFile(['- [process] база — k1, 1 · 14.12.2026'], []);
    fs.writeFileSync(path.join(dir, 'docs', 'practices.md'), base, 'utf8');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore(k1): base');
    git('checkout', '-q', '-b', 'coder-test');
    fs.writeFileSync(path.join(dir, 'docs', 'practices.md'), practicesFile(
      ['- [process] база — k1, 1 · 14.12.2026'],
      ['- [tests] новый приём — k2, 3/3 · 15.12.2026'],
    ), 'utf8');
    git('add', '-A');
    git('commit', '-q', '-m', 'test(k2): candidate');
    git('checkout', '-q', 'main');

    const out = execFileSync('node', ['scripts/integrate.mjs', '--card', 'k1', '--from', 'coder-test'], { cwd: dir, encoding: 'utf8' });
    expect(out).toMatch(/практики: поднято: 1/);
    const p = parsePractices(fs.readFileSync(path.join(dir, 'docs', 'practices.md'), 'utf8'));
    expect(p.candidates).toHaveLength(0);
    expect(p.active.some((e) => e.text.includes('новый приём'))).toBe(true);
    expect(git('status', '--porcelain').trim()).toBe('');
    expect(git('log', '-1', '--pretty=%s')).toMatch(/chore\(k1\): promote practices/);
  });
});
