#!/usr/bin/env node
/**
 * k4156: составные операции карточки - start и close одной командой.
 *
 *   node scripts/card.mjs start <k-id> --agent coder-20 [--model M] [--complexity 1-5]
 *     [--kind <тип>] [--worktree <путь>] [--branch <ветка>] [--estimate <мин>]
 *     [--task <файл задания>] [--brief-out tmp/brief-<агент>.md]
 *   node scripts/card.mjs close <k-id> --retro "<мини-ретро>"
 *     [--observation "…" | --new-hypothesis "…" --prediction "…" | --no-hypothesis "…" --owner-ok "…"]
 *     [--na "<поле>: причина"] [--stages-na "<причина>"] [--push]
 *   общие: --dry-run --from <шаг> --verbose --board <файл> --tasks <каталог>
 *
 * Принцип: card.mjs не держит своих правил - каждый шаг это вызов существующего скрипта
 * (kanban, agent-timer, brief, dispatch, guard, iteration-close, git). Он только склеивает
 * шаги, печатает диагностику и умеет продолжить с --from после починки.
 * Повтор идемпотентен: уже сделанные шаги (move, Done, перенос файла, записанная итерация)
 * пропускаются по текущему состоянию, а не по памяти прошлого запуска.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { boardPath, readBoardSafe } from './lib/board.mjs';
import { taskFileFromNote } from './rules/task-status.mjs';

const DONE_COLUMN = 'c4';
const IN_PROGRESS = 'c2';
const FORWARDED = ['observation', 'new-hypothesis', 'prediction', 'hypothesis', 'no-hypothesis', 'owner-ok', 'big-retro', 'stages-na', 'review-na'];

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/* ---------- аргументы ---------- */

/** Аргументы CLI: команда и карточка позиционно, флаги - в объект, повторяемый --na - в массив. */
export function parseArgs(argv) {
  const positional = [];
  const flags = {};
  const na = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    const value = next === undefined || next.startsWith('--') ? true : next;
    if (value !== true) i++;
    if (key === 'na') { if (typeof value === 'string') na.push(value); continue; }
    flags[key] = flags[key] === undefined ? value : [].concat(flags[key], value);
  }
  return { command: positional[0] || '', card: positional[1] || '', flags, na };
}

/* ---------- исполнители ---------- */

const execCapture = (cmd, args, { cwd, exec = execFileSync } = {}) => {
  try {
    const output = exec(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, output: String(output ?? '') };
  } catch (e) {
    return { code: e.status ?? 1, output: `${e.stdout || ''}${e.stderr || ''}`.trim() };
  }
};

/** Дефолтные зависимости: node-скрипты и git в текущем каталоге (в тестах подменяются). */
export function defaultDeps({ cwd = process.cwd(), exec = execFileSync } = {}) {
  return {
    runNode: (args) => execCapture(process.execPath, args, { cwd, exec }),
    runGit: (args) => execCapture('git', args, { cwd, exec }),
  };
}

/* ---------- движок шагов ---------- */

/** Текст шага для печати/dry-run: команда, которую шаг выполнит. */
export function stepCommand(step) {
  if (step.args) return 'node ' + step.args().join(' ');
  if (step.gitArgs) return 'git ' + step.gitArgs().join(' ');
  return step.describe ? step.describe() : step.title;
}

/**
 * Выполнить шаги по порядку.
 * from - начать с шага N (--from), dryRun - только напечатать, verbose - показать вывод шага.
 * Остановка на первом падении: имя шага, команда, хвост stderr и подсказка --from.
 */
export function executeSteps(steps, { from = 1, dryRun = false, verbose = false, deps, log = console.log, retryHint = '' } = {}) {
  const results = [];
  for (const step of steps) {
    const label = `[${step.id}/${steps.length}] ${step.title}`;
    const skipped = step.skip ? step.skip() : null;
    if (skipped) { log(`= ${label}: уже сделано (${skipped})`); results.push({ id: step.id, status: 'skipped', reason: skipped }); continue; }
    if (step.id < from) { log(`· ${label}: пропущен (--from ${from})`); results.push({ id: step.id, status: 'skipped', reason: '--from' }); continue; }
    const text = stepCommand(step);
    if (dryRun) { log(`[dry-run] ${label}: ${text}`); results.push({ id: step.id, status: 'dry-run', command: text }); continue; }
    log(`▶ ${label}: ${text}`);
    const raw = step.action ? step.action() : step.args ? deps.runNode(step.args()) : deps.runGit(step.gitArgs());
    const checked = step.check ? step.check(raw) : raw;
    if (verbose && checked.output) log(String(checked.output).trimEnd());
    if (checked.code !== 0) {
      log(`✗ шаг ${step.id} не прошёл: ${step.title}`);
      log(`  команда: ${text}`);
      const tail = String(checked.output || '').trim().split('\n').slice(-15).join('\n');
      if (tail) log(tail.replace(/^/gm, '  '));
      if (retryHint) log(`  что чинить: устрани ошибку выше и повтори с шага ${step.id}: ${retryHint} --from ${step.id}`);
      results.push({ id: step.id, status: 'failed', command: text });
      return { code: checked.code || 1, failedStep: step.id, results };
    }
    results.push({ id: step.id, status: 'done', command: text });
  }
  return { code: 0, results };
}

/* ---------- чтение состояния ---------- */

function readBoardOrThrow(boardFile) {
  const parsed = readBoardSafe(boardFile);
  if (!parsed.board) throw new Error('доска не читается: ' + String(boardFile) + ' — ' + (parsed.problems || []).slice(0, 3).join('; '));
  return parsed.board;
}

function cardOnBoard(board, card) {
  const data = (board.cards || []).find((c) => c.id === card);
  if (!data) throw new Error(`карточки ${card} нет на доске`);
  return data;
}

const readText = (root, rel) => { try { return fs.readFileSync(path.resolve(root, rel), 'utf8'); } catch { return ''; } };

/** Последняя итерация по ретро-журналу: {n, card} или null (номер - из iterations.mjs). */
function lastRetro(root) {
  const text = readText(root, 'tasks/retro-log.md');
  const rows = [...text.matchAll(/^## Итерация (\S+) · (k\d+)/gm)];
  const last = rows[rows.length - 1];
  return last ? { n: last[1], card: last[2] } : null;
}

/** Номер следующей итерации тем же источником, что у iteration-close (iterations.mjs --json). */
function nextIteration(deps) {
  const r = deps.runNode(['scripts/iterations.mjs', '--json']);
  if (r.code !== 0) return null;
  try {
    const data = JSON.parse(String(r.output).trim().split('\n').pop());
    return Number.isFinite(Number(data.last)) ? Number(data.last) + 1 : null;
  } catch { return null; }
}

/* ---------- start ---------- */

/** Шаги start: доска → таймер → бриф → dispatch. Значения только из флагов и доски. */
export function startSteps({ card, flags = {}, boardFile }) {
  const agent = str(flags.agent);
  if (!agent) throw new Error('нужен --agent <имя кодера>');
  const data = cardOnBoard(readBoardOrThrow(boardFile), card);
  const briefOut = str(flags['brief-out']) || `tmp/brief-${agent}.md`;
  const task = str(flags.task);
  const pairs = (list) => list.flatMap(([k, v]) => (v ? [k, String(v)] : []));
  return [
    { id: 1, title: 'карточка в In Progress', args: () => ['scripts/kanban.mjs', 'move', card, IN_PROGRESS], skip: () => (data.columnId === IN_PROGRESS ? 'карточка уже в In Progress' : null) },
    {
      id: 2,
      title: 'старт замера агента',
      args: () => ['scripts/agent-timer.mjs', 'start', '--agent', agent, '--card', card, ...pairs([
        ['--model', str(flags.model)], ['--complexity', str(flags.complexity)], ['--kind', str(flags.kind)],
        ['--worktree', str(flags.worktree)], ['--branch', str(flags.branch)], ['--estimate', str(flags.estimate)],
      ])],
    },
    { id: 3, title: 'бриф агента', args: () => ['scripts/brief.mjs', '--card', card, '--agent', agent, '--out', briefOut] },
    {
      id: 4,
      title: 'dispatch задания',
      args: () => ['scripts/dispatch.mjs', '--agent', agent, '--card', card, '--brief', briefOut, '--task', task],
      skip: () => (task ? null : 'нужен --task <файл задания> — dispatch пропущен'),
    },
  ];
}

/* ---------- close ---------- */

/**
 * Шаги close: guard по карточке → iteration-close → перенос файла задачи → Done → коммит.
 * Каждый шаг идемпотентен по текущему состоянию: Done, перенос и записанная итерация
 * не дублируются при повторе/--from.
 */
export function closeSteps({ card, flags = {}, na = [], boardFile, deps, root = process.cwd() }) {
  const board = readBoardOrThrow(boardFile);
  const data = cardOnBoard(board, card);
  const doneColumn = board.completedColumnId || DONE_COLUMN;
  const taskRel = taskFileFromNote(data.note);
  const month = new Date().toISOString().slice(0, 7);
  const doneRel = taskRel && !taskRel.startsWith('tasks/done/') ? `tasks/done/${month}/${path.posix.basename(taskRel)}` : taskRel;
  const retro = str(flags.retro);
  if (!retro) throw new Error('нужен --retro "<что узнали>"');
  const push = flags.push === true || flags.push === 'true';
  const evidence = str(flags.evidence) || 'см. отчёт по тестам';

  const forwarded = [
    ...FORWARDED.flatMap((k) => (str(flags[k]) ? ['--' + k, str(flags[k])] : [])),
    ...na.flatMap((v) => ['--na', v]),
  ];
  const journalFiles = ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md', 'tasks/metrics-raw.jsonl'];
  const boardRel = path.relative(root, path.resolve(boardFile)).replace(/\\/g, '/');
  const commitFiles = [...journalFiles, ...(boardRel && !boardRel.startsWith('..') ? [boardRel] : []), ...(taskRel ? [taskRel] : []), ...(doneRel ? [doneRel] : [])];

  const moveTaskFile = () => {
    if (!taskRel) return { code: 1, output: 'в note карточки нет пути tasks/<файл>.md' };
    if (!fs.existsSync(path.resolve(root, taskRel))) return { code: 0, output: 'уже перенесён: ' + doneRel };
    let text = fs.readFileSync(path.resolve(root, taskRel), 'utf8');
    text = /^Status:/m.test(text) ? text.replace(/^Status:.*$/m, 'Status: DONE') : 'Status: DONE\n' + text;
    if (!/^Closed:/m.test(text)) text = text.replace(/^Status: DONE$/m, `Status: DONE\nClosed: ${new Date().toISOString().slice(0, 10)}`);
    fs.writeFileSync(path.resolve(root, taskRel), text, 'utf8');
    fs.mkdirSync(path.dirname(path.resolve(root, doneRel)), { recursive: true });
    const mv = deps.runGit(['mv', taskRel, doneRel]);
    if (mv.code) return mv;
    const note = deps.runNode(['scripts/kanban.mjs', 'note', card, '--note', String(data.note).replace(taskRel, doneRel)]);
    return note.code ? note : { code: 0, output: `перенесён ${taskRel} → ${doneRel}` };
  };

  const commit = () => {
    const add = deps.runGit(['add', '--', ...commitFiles.filter((f) => fs.existsSync(path.resolve(root, f)))]);
    if (add.code) return add;
    const done = deps.runGit(['commit', '-m', `chore(${card}): закрытие карточки`]);
    if (done.code || !push) return done.code ? done : { code: 0, output: done.output + '\nпуш не делал: добавь --push' };
    return deps.runGit(['push']);
  };

  return [
    {
      id: 1,
      title: 'guard: по карточке нет долгов (approve для high/UI)',
      args: () => {
        const n = nextIteration(deps);
        if (n == null) throw new Error('не прочитан номер следующей итерации: node scripts/iterations.mjs --json');
        return ['scripts/guard.mjs', '--strict', '--json', '--closing-card', card, '--closing-iteration', String(n)];
      },
      check: (r) => {
        const line = String(r.output || '').trim().split('\n').reverse().find((l) => l.trim().startsWith('{'));
        let problems;
        try { problems = JSON.parse(line).problems || []; } catch { return { code: 1, output: 'guard --json не разобран: ' + String(r.output || '').slice(-500) }; }
        const mine = problems.filter((p) => (p.cards || []).includes(card) || String(p.text || '').includes(card));
        if (mine.length) return { code: 1, output: mine.map((p) => `• ${p.text}\n  Как починить: ${p.fix || 'см. guard'}`).join('\n') };
        return { code: 0, output: problems.length ? `чужих проблем guard: ${problems.length} (не блокируют ${card})` : 'проблем по карточке нет' };
      },
    },
    {
      id: 2,
      title: 'закрытие итерации (метрика + ретро)',
      args: () => ['scripts/iteration-close.mjs', '--card', card, '--retro', retro, ...forwarded],
      skip: () => (lastRetro(root)?.card === card ? `итерация ${lastRetro(root).n} уже записана для ${card}` : null),
    },
    {
      id: 3,
      title: 'файл задачи в tasks/done/<месяц>/',
      describe: () => (taskRel ? `git mv ${taskRel} ${doneRel} + Status: DONE + note карточки` : 'нет пути файла задачи в note'),
      action: moveTaskFile,
      skip: () => {
        if (!taskRel) return null;
        if (taskRel.startsWith('tasks/done/')) return 'файл уже в tasks/done/';
        if (!fs.existsSync(path.resolve(root, taskRel)) && fs.existsSync(path.resolve(root, doneRel))) return 'перенос уже сделан';
        return null;
      },
    },
    {
      id: 4,
      title: 'карточка в Done + комментарий-доказательство',
      args: () => ['scripts/kanban.mjs', 'done', card, '--text', `Закрыто card.mjs: итерация записана, файл задачи ${doneRel || 'перенесён'}; проверки: ${evidence}`],
      skip: () => (data.columnId === doneColumn ? 'карточка уже в Done' : null),
    },
    {
      id: 5,
      title: 'коммит журналов и доски' + (push ? ' + push' : ''),
      describe: () => `git add -- ${commitFiles.join(' ')} && git commit -m "chore(${card}): закрытие карточки"` + (push ? ' && git push' : ''),
      action: commit,
      skip: () => {
        const status = deps.runGit(['status', '--porcelain', '--', ...commitFiles]);
        return status.code === 0 && !String(status.output).trim() ? 'нечего коммитить: дерево по этим файлам чистое' : null;
      },
    },
  ];
}

/* ---------- CLI ---------- */

export function main(argv = process.argv.slice(2), { root = process.cwd(), deps = defaultDeps({ cwd: root }), log = console.log } = {}) {
  const { command, card, flags, na } = parseArgs(argv);
  if (!command || !card) { log('использование: node scripts/card.mjs start|close <k-id> [флаги] (--help для подробностей)'); return 2; }
  if (flags.help) { log('см. шапку scripts/card.mjs: start/close, --dry-run, --from, --verbose'); return 0; }
  const boardFile = str(flags.board) || boardPath();
  let steps;
  try {
    steps = command === 'start'
      ? startSteps({ card, flags, boardFile, deps, root })
      : command === 'close'
        ? closeSteps({ card, flags, na, boardFile, deps, root })
        : null;
  } catch (e) {
    log('✗ ' + (e && e.message ? e.message : e));
    return 2;
  }
  if (!steps) { log('неизвестная команда: ' + command + ' (start|close)'); return 2; }
  const from = Number(str(flags.from)) || 1;
  const retryHint = 'node scripts/card.mjs ' + command + ' ' + card + (command === 'close' ? ' --retro "…"' : '');
  const result = executeSteps(steps, { from, dryRun: flags['dry-run'] === true, verbose: flags.verbose === true, deps, log, retryHint });
  if (result.code) return result.code;
  if (command === 'start') log('дальше: агент читает бриф и dispatch-файл; при падении повтори с --from <шаг>');
  else log(pushLine(flags));
  return 0;
}

const pushLine = (flags) => (flags.push === true || flags.push === 'true' ? 'дальше: пуш сделан, дождись зелёного CI' : 'дальше: проверь дифф и запушь (--push)');

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    process.exitCode = main();
  } catch (e) {
    console.error('card.mjs: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
}
