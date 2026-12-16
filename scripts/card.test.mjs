// Тесты scripts/card.mjs: составные шаги start/close, диагностика и идемпотентность.
// Реальные скрипты не запускаются: deps.runNode/runGit подменены записывающим фейком,
// файловые шаги работают на временном проекте (доска + tasks/).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { guardCardCheck, main, parseArgs } from './card.mjs';

const YM = new Date().toISOString().slice(0, 7);
let dir = null;
let lines = [];
const log = (s) => lines.push(String(s));
const text = () => lines.join('\n');

afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});
beforeEach(() => { lines = []; });

/** Временный проект: доска с одной карточкой, файл задачи, ретро-журнал. */
function project({ column = 'c2', note = 'Задача: tasks/t.md', retro = '## Итерация 5 · k9\nx\n' } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-'));
  fs.mkdirSync(path.join(dir, 'tasks', 'done', YM), { recursive: true });
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
    schemaVersion: 6, completedColumnId: 'c4',
    cards: [{ id: 'k2', columnId: column, title: 't', note, comments: [] }],
  }), 'utf8');
  if (!note.includes('done/')) fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: IN_PROGRESS\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '| дата | карточка |\n|---|---|\n| 2026-12-11 | k1 |\n', 'utf8');
  return dir;
}

const boardFlag = () => ['--board', path.join(dir, '.dsh-kanban.json')];

/** Фейковые исполнители: пишут вызовы, отвечают по префиксу команды. */
function fakeDeps(overrides = {}) {
  const calls = [];
  const table = [
    ...Object.entries(overrides),
    ['node scripts/iterations.mjs', { code: 0, output: '{"last":5}' }],
    ['node scripts/guard.mjs', { code: 0, output: '{"problems":[]}' }],
  ];
  const respond = (kind, args) => {
    const key = kind + ' ' + args.join(' ');
    calls.push(key);
    const hit = table.find(([prefix]) => key.startsWith(prefix));
    if (!hit) return { code: 0, output: '' };
    return typeof hit[1] === 'function' ? hit[1](args) : hit[1];
  };
  return { calls, runNode: (a) => respond('node', a), runGit: (a) => respond('git', a) };
}

describe('card.mjs: разбор аргументов', () => {
  it('команда и карточка позиционно, --na повторяется, флаги отдельно', () => {
    const p = parseArgs(['close', 'k4156', '--retro', 'р', '--na', 't-review: не было', '--na', 'rounds: 0', '--push']);
    expect(p.command).toBe('close');
    expect(p.card).toBe('k4156');
    expect(p.flags.retro).toBe('р');
    expect(p.flags.push).toBe(true);
    expect(p.na).toEqual(['t-review: не было', 'rounds: 0']);
  });
});

describe('card.mjs start', () => {
  it('в c2 двигать нечего, но таймер и бриф запускаются; dispatch без --task пропущен', () => {
    project({ column: 'c2' });
    const deps = fakeDeps();
    const code = main(['start', 'k2', '--agent', 'coder-20', '--model', 'm/x', '--complexity', '2', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(deps.calls.some((c) => c.startsWith('node scripts/kanban.mjs move'))).toBe(false);
    expect(deps.calls.some((c) => c.startsWith('node scripts/agent-timer.mjs start --agent coder-20 --card k2 --model m/x'))).toBe(true);
    expect(deps.calls.some((c) => c.startsWith('node scripts/brief.mjs --card k2 --agent coder-20'))).toBe(true);
    expect(deps.calls.some((c) => c.startsWith('node scripts/dispatch.mjs'))).toBe(false);
    expect(text()).toMatch(/dispatch пропущен/);
  });

  it('карточка из Todo переводится в In Progress; с --task идёт dispatch', () => {
    project({ column: 'c1' });
    fs.writeFileSync(path.join(dir, 'tmp-task.md'), 'задание для агента: собери срез', 'utf8');
    const deps = fakeDeps();
    const code = main(['start', 'k2', '--agent', 'coder-20', '--complexity', '2', '--task', path.join(dir, 'tmp-task.md'), ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(deps.calls).toContain('node scripts/kanban.mjs move k2 c2');
    expect(deps.calls.some((c) => c.startsWith('node scripts/dispatch.mjs --agent coder-20 --card k2'))).toBe(true);
  });

  it('dry-run печатает шаги и ничего не выполняет', () => {
    project({ column: 'c1' });
    const deps = fakeDeps();
    const code = main(['start', 'k2', '--agent', 'coder-20', '--dry-run', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(deps.calls).toEqual([]);
    expect(text()).toMatch(/\[dry-run\] \[1\/4\] карточка в In Progress: node scripts\/kanban.mjs move k2 c2/);
    expect(text()).toMatch(/\[4\/4\] dispatch задания/);
  });
});

describe('card.mjs close', () => {
  it('проходит 5 шагов: guard, iteration-close, перенос файла, Done, коммит', () => {
    project();
    const deps = fakeDeps({
      'git mv': (args) => { fs.renameSync(path.join(dir, args[1]), path.join(dir, args[2])); return { code: 0, output: '' }; },
      'git status': { code: 0, output: ' M tasks/metrics-log.md' },
    });
    const code = main(['close', 'k2', '--retro', 'ретро', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(deps.calls.some((c) => c.startsWith('node scripts/guard.mjs --strict --json --closing-card k2 --closing-iteration 6'))).toBe(true);
    expect(deps.calls).toContain('node scripts/iteration-close.mjs --card k2 --retro ретро');
    expect(deps.calls.some((c) => c.startsWith(`git mv tasks/t.md tasks/done/${YM}/t.md`))).toBe(true);
    expect(deps.calls.some((c) => c.startsWith('node scripts/kanban.mjs done k2 --text'))).toBe(true);
    expect(deps.calls.some((c) => c.startsWith('git commit -m chore(k2):'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'tasks', 't.md'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'tasks', 'done', YM, 't.md'), 'utf8')).toMatch(/^Status: DONE/m);
  });

  it('падение шага: имя, команда и --from; продолжение не повторяет пройденные шаги', () => {
    project();
    const deps = fakeDeps({ 'node scripts/iteration-close.mjs': { code: 3, output: 'boom: нет замера' } });
    const code = main(['close', 'k2', '--retro', 'ретро', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(3);
    expect(text()).toMatch(/шаг 1 не прошёл: закрытие итерации/);
    expect(text()).toMatch(/команда: node scripts\/iteration-close.mjs --card k2 --retro ретро/);
    expect(text()).toMatch(/boom: нет замера/);
    expect(text()).toMatch(/--from 1/);
    const code2 = main(['close', 'k2', '--retro', 'ретро', '--from', '2', ...boardFlag()], { root: dir, deps, log });
    expect(code2).toBe(0);
    expect(deps.calls.filter((c) => c.startsWith('node scripts/iteration-close.mjs')).length).toBe(1);
    expect(deps.calls.some((c) => c.startsWith('node scripts/guard.mjs'))).toBe(true);
    expect(deps.calls.some((c) => c.startsWith('node scripts/kanban.mjs done k2'))).toBe(true);
  });

  it('повтор на уже закрытой карточке ничего не дублирует', () => {
    project({ column: 'c4', note: `Задача: tasks/done/${YM}/t.md`, retro: '## Итерация 6 · k2\nx\n' });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', YM, 't.md'), 'Status: DONE\n', 'utf8');
    const deps = fakeDeps({ 'git status': { code: 0, output: '' } });
    const code = main(['close', 'k2', '--retro', 'ретро', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(deps.calls.some((c) => c.startsWith('node scripts/iteration-close.mjs'))).toBe(false);
    expect(deps.calls.some((c) => c.startsWith('git mv'))).toBe(false);
    expect(deps.calls.some((c) => c.startsWith('node scripts/kanban.mjs done'))).toBe(false);
    expect(deps.calls.some((c) => c.startsWith('git commit'))).toBe(false);
  });

  it('dry-run close печатает все 5 шагов и меняет только то, что читает', () => {
    project();
    const deps = fakeDeps({ 'git status': { code: 0, output: ' M tasks/metrics-log.md' } });
    const code = main(['close', 'k2', '--retro', 'ретро', '--dry-run', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(deps.calls.every((c) => c.startsWith('node scripts/iterations.mjs') || c.startsWith('git status'))).toBe(true);
    for (const n of [1, 2, 3, 4, 5]) expect(text()).toContain(`[dry-run] [${n}/5]`);
    expect(fs.existsSync(path.join(dir, 'tasks', 't.md'))).toBe(true);
  });

  it('без --retro отказывает до любых шагов', () => {
    project();
    const deps = fakeDeps();
    const code = main(['close', 'k2', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(2);
    expect(text()).toMatch(/--retro/);
    expect(deps.calls).toEqual([]);
  });
});

describe('card.mjs: guard-фильтр по карточке', () => {
  it('чужая проблема не роняет шаг, своя роняет с текстом и починкой', () => {
    const foreign = { code: 1, output: JSON.stringify({ problems: [{ rule: 'доска', text: 'k9: чужое', cards: ['k9'], fix: 'поправь k9' }] }) };
    expect(guardCardCheck(foreign, 'k2').code).toBe(0);
    const own = { code: 1, output: JSON.stringify({ problems: [{ rule: 'ревью', text: 'k2: нет approve', cards: ['k2'], fix: 'запиши ревью' }] }) };
    const res = guardCardCheck(own, 'k2');
    expect(res.code).toBe(1);
    expect(res.output).toMatch(/нет approve/);
    expect(res.output).toMatch(/запиши ревью/);
  });

  it('текст перед JSON не мешает разбору; нераспарсенный вывод - ошибка шага', () => {
    const withText = { code: 1, output: 'Проверок пройдено: 3\n' + JSON.stringify({ problems: [{ text: 'k2: долг', cards: ['k2'] }] }) };
    expect(guardCardCheck(withText, 'k2').code).toBe(1);
    expect(guardCardCheck({ code: 1, output: 'не json' }, 'k2').code).toBe(1);
  });
});
