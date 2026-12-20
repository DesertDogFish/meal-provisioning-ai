// Тесты scripts/review-drain.mjs: отчёт только читает доску, классифицирует карточки
// Review по коммиту в dev, approve/waiver и строке итерации, а --close без confirm
// не выдаёт команды. Фикстура - настоящий git-репозиторий во временном каталоге.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { bestCommit, classify, drainCards, proofComment } from '../dsh-orchestrator/lib/cli/review-drain.mjs';

const CLI = path.resolve('dsh-orchestrator/lib/cli/review-drain.mjs');
const roots = [];
let current = null;

const freshRoot = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-drain-'));
  roots.push(dir);
  return dir;
};
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function makeRepo() {
  const root = freshRoot();
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  git(repo, ['init', '-q', '-b', 'dev']);
  git(repo, ['config', 'user.email', 'test@example.com']);
  git(repo, ['config', 'user.name', 'test']);
  fs.writeFileSync(path.join(repo, 'base.txt'), 'base\n');
  git(repo, ['add', '.']);
  git(repo, ['commit', '-qm', 'init']);
  for (const card of ['k1', 'k3', 'k4', 'k5']) {
    fs.writeFileSync(path.join(repo, card + '.txt'), card + '\n');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-qm', 'feat(' + card + '): срез ' + card]);
  }
  return { root, repo };
}

const shaOf = (repo, card) => git(repo, ['log', '--format=%H', '-1', '--grep=' + card]);

const card = (id, extra = {}) => ({
  id, columnId: 'c3', title: 'карточка ' + id, note: 'Задача: tasks/' + id + '.md',
  label: '', priority: 'medium', dueDate: null, createdAt: '2026-12-18T00:00:00.000Z',
  createdBy: 'agent', comments: [], images: [], completedAt: null, ...extra,
});

const fixtureBoard = (cards) => ({
  schemaVersion: 6, completedColumnId: 'c4',
  columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
  labels: [], cards, activities: [],
});

function write(name, body) {
  const file = path.join(current.root, name);
  fs.writeFileSync(file, body, 'utf8');
  return file;
}

function makeFixture() {
  current = makeRepo();
  const { repo } = current;
  const metrics = [
    '| дата | карточка | минут кода |',
    '|---|---|---|',
    '| 2026-12-18 | k1 | 5 |',
    '| 2026-12-18 | k3 | 5 |',
    '| 2026-12-18 | k5 | 5 |',
  ].join('\n') + '\n';
  const files = {
    board: write('board.json', JSON.stringify(fixtureBoard([
      card('k1'), card('k2'), card('k3'), card('k4'),
      card('k5', { comments: [{ content: 'Ревью: approve (waiver)', createdAt: '2026-12-18T01:00:00.000Z' }] }),
      card('k9', { columnId: 'c1' }),
    ]))),
    reviews: write('reviews.jsonl', [
      JSON.stringify({ at: '2026-12-18T00:00:00.000Z', card: 'k1', reviewer: 'rev-1', verdict: 'approve', commit: shaOf(repo, 'k1') }),
      JSON.stringify({ at: '2026-12-18T00:00:00.000Z', card: 'k4', reviewer: 'rev-1', verdict: 'approve', commit: shaOf(repo, 'k4') }),
      JSON.stringify({ at: '2026-12-18T00:00:00.000Z', card: 'k3', reviewer: 'rev-1', verdict: 'block', commit: shaOf(repo, 'k3') }),
    ].join('\n') + '\n'),
    metrics: write('metrics-log.md', metrics),
    waivers: write('waivers.jsonl', JSON.stringify({ rule: 'ревью', id: 'k5', reason: 'zero-slice', owner: 'lead', until: '2027-01-31' }) + '\n'),
  };
  return { ...current, files };
}

const baseArgs = (f) => ['--board', f.files.board, '--reviews', f.files.reviews, '--metrics', f.files.metrics,
  '--waivers', f.files.waivers, '--repo', f.repo, '--ref', 'dev'];
const jsonArgs = (f) => [...baseArgs(f), '--json'];
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', cwd: current.root, timeout: 120000 });

afterEach(() => {
  current = null;
  for (const dir of roots.splice(0)) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* занято - уберёт система */ }
  }
});

describe('review-drain: классификация Review', () => {
  it('dev+approve+итерация → готово; без мержа → без кода; без ревью → ждёт ревью', () => {
    const f = makeFixture();
    const boardBefore = fs.readFileSync(f.files.board, 'utf8');
    const r = run(jsonArgs(f));
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const data = JSON.parse(r.stdout);
    const byId = Object.fromEntries(data.cards.map((c) => [c.id, c]));
    expect(byId.k1.class).toBe('ready');
    expect(byId.k2.class).toBe('noCode');
    expect(byId.k3.class).toBe('review');
    expect(byId.k4.class).toBe('iteration');
    expect(byId.k5.class).toBe('ready');
    expect(byId.k5.reviewSource).toBe('waiver');
    expect(byId.k9).toBeUndefined();
    expect(data.counts).toEqual({ total: 5, ready: 2, iteration: 1, review: 1, noCode: 1 });
    expect(data.blockers).toMatchObject({ code: ['k2'], review: ['k3'], iteration: ['k4'] });
    expect(data.closeCommand).toMatch(/--close .*k1.* --confirm/);
    // read-only: доска после прогона та же, байт в байт.
    expect(fs.readFileSync(f.files.board, 'utf8')).toBe(boardBefore);
  });

  it('текстовый отчёт печатает группы классов и итог', () => {
    const f = makeFixture();
    const r = run(baseArgs(f));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/ГОТОВО К ЗАКРЫТИЮ \(2\)/);
    expect(r.stdout).toMatch(/БЕЗ КОДА \(1\)/);
    expect(r.stdout).toMatch(/Итог: можно закрыть 2/);
    expect(r.stdout).toMatch(/команда закрытия: node dsh-orchestrator\/lib\/cli\/review-drain\.mjs --close/);
  });

  it('несуществующая ветка → код 2 с подсказкой про fetch', () => {
    const f = makeFixture();
    const r = run([...jsonArgs(f), '--ref', 'origin/nope']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/git fetch origin/);
  });
});

describe('review-drain: --close', () => {
  it('без --confirm: отказ, команды не выдаются', () => {
    const f = makeFixture();
    const r = run([...baseArgs(f), '--close', 'k1']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/--confirm/);
    expect(r.stdout).not.toMatch(/card\.mjs close/);
  });

  it('готовый список с --confirm: печатает команды card.mjs и не закрывает', () => {
    const f = makeFixture();
    const r = run([...baseArgs(f), '--close', 'k1,k5', '--confirm']);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/card\.mjs close k1 --retro/);
    expect(r.stdout).toMatch(/card\.mjs close k5 --retro/);
    expect(r.stdout).toMatch(/НЕ выполнено/);
  });

  it('карточка не готова: отказ с классом и блокером', () => {
    const f = makeFixture();
    const r = run([...baseArgs(f), '--close', 'k3', '--confirm']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/k3 \[ЖДЁТ РЕВЬЮ\]/);
  });

  it('смешанный список: не готов ни один, готовые команды не выдаются', () => {
    const f = makeFixture();
    const r = run([...baseArgs(f), '--close', 'k1,k3', '--confirm']);
    expect(r.status).toBe(1);
    expect(r.stdout).not.toMatch(/card\.mjs close k1/);
  });

  it('id не из Review: отказ', () => {
    const f = makeFixture();
    const r = run([...baseArgs(f), '--close', 'k9', '--confirm']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/не в Review: k9/);
  });
});

describe('review-drain: чистые правила', () => {
  it('classify: код важнее ревью, ревью важнее итерации', () => {
    expect(classify({})).toBe('noCode');
    expect(classify({ code: true })).toBe('review');
    expect(classify({ code: true, review: true })).toBe('iteration');
    expect(classify({ code: true, review: true, iteration: true })).toBe('ready');
  });

  it('proofComment: approve, block, отчёт и пусто', () => {
    expect(proofComment([]).kind).toBe('none');
    expect(proofComment([{ content: 'срез готов, тесты 12 passed' }]).kind).toBe('report');
    expect(proofComment([{ content: 'Ревью: BLOCK (abc1234)' }]).kind).toBe('block');
    expect(proofComment([{ content: 'Ревью: BLOCK. approve-коммит не ловится' }]).kind).toBe('block');
    expect(proofComment([{ content: 'Ревью: APPROVE по снимку' }]).kind).toBe('approve');
  });

  it('bestCommit предпочитает тему с id карточки случайному упоминанию', () => {
    const matches = ['1111111 chore(process): журналы k1', '2222222 feat(k1): сам срез'];
    expect(bestCommit(matches, 'k1')).toBe('2222222 feat(k1): сам срез');
  });

  it('approve по коммиту вне ветки не закрывает: ждёт ревью с причиной', () => {
    const rows = drainCards({
      cards: [card('k7')],
      reviews: [{ card: 'k7', verdict: 'approve', commit: 'abc1234', reviewer: 'rev' }],
      metricsText: '| 2026-12-18 | k7 | 5 |\n',
      containsCommit: () => false,
      commitOf: () => ({ matches: ['1111111 feat(k7): срез'], error: '' }),
    }).rows;
    expect(rows[0].class).toBe('review');
    expect(rows[0].approveInRef).toBe(false);
    expect(rows[0].blockers[0]).toMatch(/approve-коммит abc1234 не в origin\/dev/);
  });
});
