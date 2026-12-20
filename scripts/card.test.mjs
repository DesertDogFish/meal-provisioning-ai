// Тесты scripts/card.mjs: составные шаги start/close, диагностика и идемпотентность.
// Реальные скрипты не запускаются: deps.runNode/runGit подменены записывающим фейком,
// файловые шаги работают на временном проекте (доска + tasks/).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { guardCardCheck, main, parseArgs, planDoneRotation } from '../dsh-orchestrator/lib/cli/card.mjs';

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
  it('проходит шаги: ротация, iteration-close, перенос файла, Done, guard, коммит', () => {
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
    expect(text()).toMatch(/шаг 2 не прошёл: закрытие итерации/);
    expect(text()).toMatch(/команда: node scripts\/iteration-close.mjs --card k2 --retro ретро/);
    expect(text()).toMatch(/boom: нет замера/);
    expect(text()).toMatch(/--from 2/);
    const code2 = main(['close', 'k2', '--retro', 'ретро', '--from', '3', ...boardFlag()], { root: dir, deps, log });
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

  it('dry-run close печатает все 6 шагов и меняет только то, что читает', () => {
    project();
    const deps = fakeDeps({ 'git status': { code: 0, output: ' M tasks/metrics-log.md' } });
    const code = main(['close', 'k2', '--retro', 'ретро', '--dry-run', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(deps.calls.every((c) => c.startsWith('node scripts/iterations.mjs') || c.startsWith('git status'))).toBe(true);
    for (const n of [2, 3, 4, 5, 6]) expect(text()).toContain(`[dry-run] [${n}/6]`);
    expect(text()).toContain('= [1/6] ротация Done');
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

describe('card.mjs: ротация Done (k4334)', () => {
  const doneCard = (id, i) => ({ id, columnId: 'c4', title: id, note: `Задача: tasks/done/${YM}/${id}.md`, completedAt: `2026-12-01T00:${String(i).padStart(2, '0')}:00.000Z`, comments: [] });
  const boardWithDone = (n) => ({
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }],
    cards: [
      { id: 'k2', columnId: 'c2', title: 't', note: 'Задача: tasks/t.md', comments: [] },
      ...Array.from({ length: n }, (_, i) => doneCard('kD' + String(i).padStart(2, '0'), i)),
    ],
  });

  /** Проект с полным Done: k2 в c2, Done-карточки kD00.. (kD00 - старейшая). */
  function doneProject({ done = 15, limit = null, oldestNote = null } = {}) {
    project();
    const board = boardWithDone(done);
    if (oldestNote) board.cards[1].note = oldestNote;
    fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify(board), 'utf8');
    if (limit != null) {
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'scripts', 'process-budget.json'), JSON.stringify({ doneLimit: limit }), 'utf8');
    }
    return dir;
  }
  const boardCards = () => JSON.parse(fs.readFileSync(path.join(dir, '.dsh-kanban.json'), 'utf8')).cards;
  const doneIds = () => boardCards().filter((c) => c.columnId === 'c4').map((c) => c.id);

  it('план: Done 15 при лимите 15 - одна старейшая; Done 14 - пусто; закрываемая уже в Done - тоже пусто', () => {
    const p = planDoneRotation(boardWithDone(15), { limit: 15, closingCard: 'k2' });
    expect(p.count).toBe(15);
    expect(p.ids).toEqual(['kD00']);
    expect(planDoneRotation(boardWithDone(14), { limit: 15, closingCard: 'k2' }).ids).toEqual([]);
    const closingDone = boardWithDone(14);
    closingDone.cards[0].columnId = 'c4';
    expect(planDoneRotation(closingDone, { limit: 15, closingCard: 'k2' }).ids).toEqual([]);
  });

  it('dry-run печатает план, лимит берётся из scripts/process-budget.json', () => {
    doneProject({ done: 2, limit: 2 });
    const deps = fakeDeps();
    const code = main(['close', 'k2', '--retro', 'р', '--dry-run', ...boardFlag()], { root: dir, deps, log });
    expect(code).toBe(0);
    expect(text()).toMatch(/\[dry-run\] \[1\/6\] ротация Done .*удалить kD00/);
    expect(deps.calls.some((c) => c.startsWith('node scripts/kanban.mjs'))).toBe(false);
  });

  it('close на полном Done: Done остаётся 15, старейшая и её dispatch/spawned удалены; повтор идемпотентен', () => {
    doneProject({ done: 15 });
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'dispatch-coder-x.json'), JSON.stringify({ agent: 'coder-x', card: 'kD00', at: new Date().toISOString() }), 'utf8');
    fs.writeFileSync(path.join(dir, 'tmp', 'spawned-coder-x.json'), JSON.stringify({ agent: 'coder-x', card: 'kD00', session: 'ses_x' }), 'utf8');
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 5 · k9\n## Итерация 6 · k2\nx\n', 'utf8');
    const deps = fakeDeps({
      'node scripts/kanban.mjs delete': (args) => {
        const board = JSON.parse(fs.readFileSync(path.join(dir, '.dsh-kanban.json'), 'utf8'));
        board.cards = board.cards.filter((c) => c.id !== args[2]);
        fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify(board), 'utf8');
        return { code: 0, output: '' };
      },
      'node scripts/kanban.mjs done': () => {
        const board = JSON.parse(fs.readFileSync(path.join(dir, '.dsh-kanban.json'), 'utf8'));
        board.cards = board.cards.map((c) => (c.id === 'k2' ? { ...c, columnId: 'c4', completedAt: new Date().toISOString() } : c));
        fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify(board), 'utf8');
        return { code: 0, output: '' };
      },
      'git mv': (args) => { fs.renameSync(path.join(dir, args[1]), path.join(dir, args[2])); return { code: 0, output: '' }; },
      'git status': { code: 0, output: '' },
    });
    const deleteCalls = () => deps.calls.filter((c) => c.startsWith('node scripts/kanban.mjs delete'));
    expect(main(['close', 'k2', '--retro', 'р', ...boardFlag()], { root: dir, deps, log })).toBe(0);
    expect(doneIds().length).toBe(15);
    expect(doneIds()).not.toContain('kD00');
    expect(doneIds()).toContain('k2');
    expect(fs.existsSync(path.join(dir, 'tmp', 'dispatch-coder-x.json'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'tmp', 'spawned-coder-x.json'))).toBe(false);
    expect(deleteCalls()).toEqual(['node scripts/kanban.mjs delete kD00']);
    expect(main(['close', 'k2', '--retro', 'р', ...boardFlag()], { root: dir, deps, log })).toBe(0);
    expect(deleteCalls().length).toBe(1);
    expect(doneIds().length).toBe(15);
  });

  it('blocked: активный файл задачи покрыт только Done-карточкой - шаг падает и ничего не удаляет', () => {
    doneProject({ done: 15, oldestNote: 'Задача: tasks/x.md' });
    fs.writeFileSync(path.join(dir, 'tasks', 'x.md'), '# активная задача\n', 'utf8');
    const deps = fakeDeps();
    expect(main(['close', 'k2', '--retro', 'р', ...boardFlag()], { root: dir, deps, log })).toBe(1);
    expect(text()).toMatch(/удалить нельзя: kD00/);
    expect(deps.calls.some((c) => c.startsWith('node scripts/kanban.mjs delete'))).toBe(false);
    expect(doneIds().length).toBe(15);
  });
});

describe('card.mjs: предупреждение о панели доски (k4586)', () => {
  it('board-шаг предупреждает один раз, stdout-вывод не меняется', () => {
    project({ column: 'c1' });
    const deps = fakeDeps();
    const warns = [];
    const code = main(['start', 'k2', '--agent', 'coder-20', ...boardFlag()], { root: dir, deps, log, warn: () => warns.push('panel') });
    expect(code).toBe(0);
    expect(warns).toEqual(['panel']);
    expect(text()).not.toMatch(/панель доски/);
  });

  it('dry-run и прогон без board-шагов не предупреждают', () => {
    project({ column: 'c2' });
    const deps = fakeDeps();
    const warns = [];
    const warn = () => warns.push('panel');
    expect(main(['start', 'k2', '--agent', 'coder-20', ...boardFlag()], { root: dir, deps, log, warn })).toBe(0);
    expect(warns).toEqual([]);
    expect(main(['start', 'k2', '--agent', 'coder-20', '--dry-run', ...boardFlag()], { root: dir, deps, log, warn })).toBe(0);
    expect(warns).toEqual([]);
  });
});

