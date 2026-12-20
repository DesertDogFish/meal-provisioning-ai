/**
 * k4612: ускорители D1 (#12, #14, #16, #17) - одна точка проверки.
 * #12 stage-записи: finish берёт разбивку из отчёта (или пишет other);
 * #14 pre-commit всегда с --pre-commit: старый хук ловится guard;
 * #16 dispatch сам переводит карточку в In Progress;
 * #17 iteration-close коммитит журналы (решение о коммите - чистым хелпером).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openScriptsFixture } from './lib/test-fixtures.mjs';
import { hookBody, hookBodyProblem, prePushHookBody } from '../dsh-orchestrator/lib/guard/lib/hooks.mjs';
import { JOURNAL_FILES, journalCommitMessage, journalCommitPlan, parseStageBreakdown, stageRecords } from '../dsh-orchestrator/lib/process/stages.mjs';

let dir = null;
afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('parseStageBreakdown (#12)', () => {
  it('понимает минуты, секунды, таблицу и командную форму', () => {
    const { stages, problems } = parseStageBreakdown([
      '## Этапы',
      'study 4 мин',
      '- implement: 120 сек',
      '| tests | 3 |',
      'node scripts/agent-timer.mjs stage --agent c1 --name gates --sec 90',
    ].join('\n'));
    expect(problems).toEqual([]);
    expect(stages).toEqual([
      { name: 'study', sec: 240 },
      { name: 'implement', sec: 120 },
      { name: 'tests', sec: 180 },
      { name: 'gates', sec: 90 },
    ]);
  });

  it('повтор этапа складывается, счёт тестов за минуты не берётся', () => {
    const { stages, problems } = parseStageBreakdown('study 2 мин\ntests 64 passed\nstudy 1 мин');
    expect(stages).toEqual([{ name: 'study', sec: 180 }]);
    expect(problems.join(' ')).toMatch(/study повторяется/);
    expect(stages.some((s) => s.name === 'tests')).toBe(false);
  });

  it('нулевые секунды - проблема, а не этап', () => {
    const { stages, problems } = parseStageBreakdown('implement 0 мин');
    expect(stages).toEqual([]);
    expect(problems.join(' ')).toMatch(/0 секунд/);
  });

  it('больше 24 ч - проблема, этап пропущен, остальные пишутся (#22)', () => {
    const { stages, problems } = parseStageBreakdown('study 2000 мин\nimplement 5 мин');
    expect(stages).toEqual([{ name: 'implement', sec: 300 }]);
    expect(problems.join(' ')).toMatch(/больше 24 ч/);
  });
});

describe('stageRecords (#12)', () => {
  it('одна метка времени на разбивку, mode из брифа переносится', () => {
    const records = stageRecords({ stages: [{ name: 'study', sec: 60 }], agent: 'c1', mode: ['code'], note: 'из отчёта' });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ kind: 'stage', name: 'study', sec: 60, agent: 'c1', mode: ['code'], note: 'из отчёта' });
  });

  it('невалидные секунды - исключение до записи, а не отрицательный этап (#22)', () => {
    expect(() => stageRecords({ stages: [{ name: 'study', sec: -10320 }] })).toThrow(/положительным/);
    expect(() => stageRecords({ stages: [{ name: 'study', sec: 0 }] })).toThrow(/положительным/);
    expect(() => stageRecords({ stages: [{ name: 'study', sec: 90000 }] })).toThrow(/24 ч/);
  });
});

describe('хук pre-commit (#14)', () => {
  it('генератор пишет --pre-commit, pre-push остаётся на --ci', () => {
    expect(hookBody()).toMatch(/guard\.mjs --strict --pre-commit/);
    expect(prePushHookBody()).toMatch(/guard\.mjs --strict --ci/);
    expect(hookBodyProblem('pre-commit', hookBody())).toBe(null);
  });

  it('старый pre-commit без --pre-commit - проблема с причиной', () => {
    const old = hookBody().replace(' --pre-commit', '');
    expect(hookBodyProblem('pre-commit', old)).toMatch(/--pre-commit/);
  });

  it('хук не от генератора - проблема', () => {
    expect(hookBodyProblem('commit-msg', '#!/bin/sh\nnode custom.mjs')).toMatch(/не от генератора/);
  });
});

describe('коммит журналов (#17)', () => {
  it('в ветке кодера коммитим только известные журналы', () => {
    const plan = journalCommitPlan({ changed: ['tasks/metrics-log.md', 'src/app.ts', 'tasks/metrics-log.md'], branch: 'coder-2', poolBranch: 'dev' });
    expect(plan.commit).toBe(true);
    expect(plan.files).toEqual(['tasks/metrics-log.md']);
  });

  it('в основной ветке коммитит оркестратор', () => {
    const plan = journalCommitPlan({ changed: JOURNAL_FILES, branch: 'dev', poolBranch: 'dev' });
    expect(plan.commit).toBe(false);
    expect(plan.reason).toMatch(/основная/);
  });

  it('нечего коммитить - отказ без commit', () => {
    expect(journalCommitPlan({ changed: [] })).toMatchObject({ commit: false, files: [] });
  });

  it('сообщение коммита - Conventional Commits со scope карточки', () => {
    expect(journalCommitMessage({ card: 'k4612', iteration: 7 })).toBe('chore(k4612): журналы итерации 7');
  });
});

describe('finish пишет stage-записи (#12)', () => {
  const fixture = openScriptsFixture({ id: import.meta.url, files: ['agent-timer.mjs', 'blocked-reasons.mjs', 'mode-guard.mjs', 'process-budget.mjs'] });
  const makeProject = () => {
    dir = fixture.reset('stages').dir;
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    return dir;
  };
  const run = (args) => execFileSync('node', ['scripts/agent-timer.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  const records = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

  it('разбивка из tmp/report-<card>.md становится stage-записями замера', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    fs.writeFileSync(path.join(dir, 'tmp', 'report-k1.md'), 'study 2 мин\nimplement 5 мин\ntests 1 мин', 'utf8');
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const list = records();
    const stages = list.filter((r) => r.kind === 'stage');
    expect(stages.map((s) => s.name)).toEqual(['study', 'implement', 'tests']);
    expect(stages.every((s) => s.agent === 'c1')).toBe(true);
    expect(list.at(-1)).toMatchObject({ kind: 'finish', stage_count: 3 });
  });

  it('без этапов и отчёта finish пишет один other - замер не остаётся без этапов', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    run(['finish', '--agent', 'c1', '--outcome', 'PASS']);
    const stages = records().filter((r) => r.kind === 'stage');
    expect(stages).toHaveLength(1);
    expect(stages[0]).toMatchObject({ name: 'other' });
    expect(stages[0].sec).toBeGreaterThan(0);
  });

  it('--stages-from несуществующего файла - отказ до finish', () => {
    makeProject();
    run(['start', '--card', 'k1', '--agent', 'c1', '--complexity', '2']);
    const r = spawnSync('node', ['scripts/agent-timer.mjs', 'finish', '--agent', 'c1', '--stages-from', 'tmp/nope.md'], { cwd: dir, encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/файла нет/);
    expect(records().some((x) => x.kind === 'finish')).toBe(false);
  });
});

describe('dispatch переводит карточку в In Progress (#16)', () => {
  const setup = () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dispatch-progress-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'scripts', 'spawn-guard.mjs'), 'process.exit(0);', 'utf8');
    fs.writeFileSync(path.join(dir, 'brief.md'), 'сгенерировано brief.mjs\nГипотеза цикла: H1\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'task.md'), 'сделай проверяемую работу по карточке', 'utf8');
    fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ rev: 1, cards: [{ id: 'k1', columnId: 'c1', title: 't' }] }), 'utf8');
    return dir;
  };
  const dispatch = () => execFileSync('node', [path.join(process.cwd(), 'scripts', 'dispatch.mjs'), '--agent', 'coder-x', '--card', 'k1', '--brief', 'brief.md', '--task', 'task.md', '--manual', 'тест: нет снимка очереди'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });

  it('карточка из Todo с --manual переводится в c2 до отправки', () => {
    setup();
    dispatch();
    const board = JSON.parse(fs.readFileSync(path.join(dir, '.dsh-kanban.json'), 'utf8'));
    expect(board.cards.find((c) => c.id === 'k1').columnId).toBe('c2');
  });

  it('карточка уже в c2 - доска не переписывается', () => {
    setup();
    fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ rev: 1, cards: [{ id: 'k1', columnId: 'c2', title: 't' }] }), 'utf8');
    const before = fs.readFileSync(path.join(dir, '.dsh-kanban.json'), 'utf8');
    dispatch();
    expect(fs.readFileSync(path.join(dir, '.dsh-kanban.json'), 'utf8')).toBe(before);
  });
});
