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
 *   общие: --dry-run --from <шаг> --verbose --board <файл>
 *
 * Принцип: card.mjs не держит своих правил - каждый шаг это вызов существующего скрипта
 * (kanban, agent-timer, brief, dispatch, guard, iteration-close, git). Он только склеивает
 * шаги, печатает диагностику и умеет продолжить с --from после починки.
 * close начинается с ротации Done: старейшие сверх doneLimit удаляются вместе с dispatch-хвостами,
 * иначе переполненный Done красит guard внутри iteration-close и каскад повторяется (k4334).
 * Повтор идемпотентен: уже сделанные шаги (move, Done, перенос файла, итерация закрытой
 * карточки) пропускаются по текущему состоянию, а не по памяти прошлого запуска.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { splitDone } from './archive-done.mjs';
import { boardPath, readBoardSafe, warnPanelWriter } from '../guard/lib/board.mjs';
import { oldestDoneOverLimit } from '../guard/lib/board-done.mjs';
import { loadProcessBudget, processSettings } from '../guard/lib/process-budget.mjs';
import { analyzeIterations } from '../guard/rules/iteration-log.mjs';
import { taskFileFromNote } from '../guard/rules/task-status.mjs';
import { bundleArgs, productFile } from '../runtime-paths.mjs';

const DONE_COLUMN = 'c4';
const IN_PROGRESS = 'c2';
const FORWARDED = ['observation', 'new-hypothesis', 'prediction', 'hypothesis', 'no-hypothesis', 'owner-ok', 'big-retro', 'stages-na', 'review-na', 'report'];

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
export function executeSteps(steps, { from = 1, dryRun = false, verbose = false, deps, log = console.log, warn = () => {}, retryHint = '' } = {}) {
  const results = [];
  // k4586: предупреждение о панели - один раз за прогон и только если доска реально изменилась.
  let warnedBoard = false;
  for (const step of steps) {
    const label = `[${step.id}/${steps.length}] ${step.title}`;
    const skipped = step.skip ? step.skip() : null;
    if (skipped) { log(`= ${label}: уже сделано (${skipped})`); results.push({ id: step.id, status: 'skipped', reason: skipped }); continue; }
    if (step.id < from) { log(`· ${label}: пропущен (--from ${from})`); results.push({ id: step.id, status: 'skipped', reason: '--from' }); continue; }
    const command = stepCommand(step);
    if (dryRun) { log(`[dry-run] ${label}: ${command}`); results.push({ id: step.id, status: 'dry-run', command }); continue; }
    log(`▶ ${label}: ${command}`);
    const raw = step.action ? step.action() : step.args ? deps.runNode(step.args()) : deps.runGit(step.gitArgs());
    const checked = step.check ? step.check(raw) : raw;
    if (verbose && checked.output) log(String(checked.output).trimEnd());
    if (checked.code !== 0) {
      log(`✗ шаг ${step.id} не прошёл: ${step.title}`);
      log(`  команда: ${command}`);
      const tail = String(checked.output || '').trim().split('\n').slice(-15).join('\n');
      if (tail) log(tail.replace(/^/gm, '  '));
      if (retryHint) log(`  что чинить: устрани ошибку выше и повтори с шага ${step.id}: ${retryHint} --from ${step.id}`);
      results.push({ id: step.id, status: 'failed', command });
      return { code: checked.code || 1, failedStep: step.id, results };
    }
    results.push({ id: step.id, status: 'done', command });
    if (step.board && !warnedBoard) { warn(); warnedBoard = true; }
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

/** Номер следующей итерации тем же источником, что у iteration-close (iterations.mjs --json). */
function nextIteration(deps) {
  const r = deps.runNode(bundleArgs('services/iterations', ['--json']));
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
    { id: 1, title: 'карточка в In Progress', board: true, args: () => bundleArgs('cli/kanban', ['move', card, IN_PROGRESS]), skip: () => (data.columnId === IN_PROGRESS ? 'карточка уже в In Progress' : null) },
    {
      id: 2,
      title: 'старт замера агента',
      args: () => bundleArgs('services/agent-timer', ['start', '--agent', agent, '--card', card, ...pairs([
        ['--model', str(flags.model)], ['--complexity', str(flags.complexity)], ['--kind', str(flags.kind)],
        ['--worktree', str(flags.worktree)], ['--branch', str(flags.branch)], ['--estimate', str(flags.estimate)],
      ])]),
    },
    { id: 3, title: 'бриф агента', args: () => bundleArgs('services/brief', ['--card', card, '--agent', agent, '--out', briefOut]) },
    {
      id: 4,
      title: 'dispatch задания',
      args: () => bundleArgs('services/dispatch', ['--agent', agent, '--card', card, '--brief', briefOut, '--task', task]),
      skip: () => (task ? null : 'нужен --task <файл задания> — dispatch пропущен'),
    },
  ];
}

/* ---------- close ---------- */

/** Контекст close: доска, файл задачи, журналы, номер итерации - один раз на прогон. */
function closeContext({ card, flags = {}, na = [], boardFile, deps, root = process.cwd() }) {
  const board = readBoardOrThrow(boardFile);
  const data = cardOnBoard(board, card);
  const retro = str(flags.retro);
  if (!retro) throw new Error('нужен --retro "<что узнали>"');
  const doneColumn = board.completedColumnId || DONE_COLUMN;
  const taskRel = taskFileFromNote(data.note);
  const month = new Date().toISOString().slice(0, 7);
  const doneRel = taskRel ? (taskRel.startsWith('tasks/done/') ? taskRel : `tasks/done/${month}/${path.posix.basename(taskRel)}`) : null;
  const boardRel = path.relative(root, path.resolve(boardFile)).replace(/\\/g, '/');
  const journalFiles = ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md', 'tasks/metrics-raw.jsonl'];
  return {
    card, flags, data, doneColumn, taskRel, doneRel, retro, root, deps, boardFile,
    doneLimit: processSettings(loadProcessBudget(productFile('process-budget.json', { root }))).doneLimit,
    push: flags.push === true || flags.push === 'true',
    forwarded: [
      ...FORWARDED.flatMap((k) => (str(flags[k]) ? ['--' + k, str(flags[k])] : [])),
      ...na.flatMap((v) => ['--na', v]),
    ],
    commitFiles: [...journalFiles, ...(boardRel && !boardRel.startsWith('..') ? [boardRel] : []), ...(taskRel ? [taskRel] : []), ...(doneRel ? [doneRel] : [])],
    closingIteration: nextIteration(deps),
  };
}

/** Итерация уже записана: карточка в Done и в ретро есть её запись (общий парсер iteration-log). */
function alreadyIterationRecorded({ card, data, doneColumn, root }) {
  if (data.columnId !== doneColumn) return false;
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- card - id карточки kNNNN
  const word = new RegExp('\\b' + card + '\\b');
  try {
    return analyzeIterations(readText(root, 'tasks/retro-log.md')).entries.some((e) => word.test(String(e.tail ?? '')));
  } catch {
    return false;
  }
}

function iterationStep(ctx) {
  return {
    id: 2,
    title: 'закрытие итерации (метрика + ретро)',
    args: () => bundleArgs('cli/iteration-close', ['--card', ctx.card, '--retro', ctx.retro, ...ctx.forwarded]),
    skip: () => (alreadyIterationRecorded(ctx) ? 'карточка уже в Done, итерация записана' : null),
  };
}

function moveStep(ctx) {
  const abs = (rel) => path.resolve(ctx.root, rel);
  const noteWith = () => String(ctx.data.note).replace(ctx.taskRel, ctx.doneRel);
  const move = () => {
    if (!ctx.taskRel) return { code: 1, output: 'в note карточки нет пути tasks/<файл>.md' };
    if (!fs.existsSync(abs(ctx.taskRel))) {
      if (!fs.existsSync(abs(ctx.doneRel))) return { code: 1, output: 'нет файла задачи: ' + ctx.taskRel };
      const note = ctx.deps.runNode(bundleArgs('cli/kanban', ['note', ctx.card, '--note', noteWith()]));
      return note.code ? note : { code: 0, output: 'файл уже перенесён, note обновлён: ' + ctx.doneRel };
    }
    let text = fs.readFileSync(abs(ctx.taskRel), 'utf8');
    text = /^Status:/m.test(text) ? text.replace(/^Status:.*$/m, 'Status: DONE') : 'Status: DONE\n' + text;
    if (!/^Closed:/m.test(text)) text = text.replace(/^Status: DONE$/m, `Status: DONE\nClosed: ${new Date().toISOString().slice(0, 10)}`);
    fs.writeFileSync(abs(ctx.taskRel), text, 'utf8');
    fs.mkdirSync(path.dirname(abs(ctx.doneRel)), { recursive: true });
    const mv = ctx.deps.runGit(['mv', ctx.taskRel, ctx.doneRel]);
    if (mv.code) return mv;
    const note = ctx.deps.runNode(bundleArgs('cli/kanban', ['note', ctx.card, '--note', noteWith()]));
    return note.code ? note : { code: 0, output: `перенесён ${ctx.taskRel} → ${ctx.doneRel}` };
  };
  return {
    id: 3,
    title: 'файл задачи в tasks/done/<месяц>/',
    board: true,
    describe: () => (ctx.taskRel ? `git mv ${ctx.taskRel} ${ctx.doneRel} + Status: DONE + note карточки` : 'нет пути файла задачи в note'),
    action: move,
    skip: () => (ctx.taskRel && ctx.taskRel.startsWith('tasks/done/') ? 'файл уже в tasks/done/' : null),
  };
}

/* ---------- ротация Done ---------- */

/**
 * План ротации Done (k4334): сколько старейших карточек убрать, чтобы после переноса
 * закрываемой карточки в Done уложиться в лимит. removableIds - карточки, чьё удаление
 * не осиротит активный файл задачи (splitDone); без него считаются все.
 */
export function planDoneRotation(board, { limit, closingCard = '', removableIds = null } = {}) {
  const doneCol = board.completedColumnId || DONE_COLUMN;
  const closingInDone = (board.cards || []).some((c) => c.id === closingCard && c.columnId === doneCol);
  const room = Math.max(0, limit - (closingInDone ? 0 : 1));
  const { count, over } = oldestDoneOverLimit(board.cards || [], room, doneCol);
  const removable = removableIds ? over.filter((c) => removableIds.has(c.id)) : over;
  const blocked = removableIds ? over.filter((c) => !removableIds.has(c.id)).map((c) => c.id) : [];
  return { count, limit, ids: removable.map((c) => c.id), blocked };
}

/** dispatch/spawned-записи tmp/, ссылающиеся на карточку: имя и полный путь. */
function tailEntries(root, cardIds) {
  const dir = path.resolve(root, 'tmp');
  let files;
  try { files = fs.readdirSync(dir); } catch { return []; }
  const found = [];
  for (const name of files) {
    if (!/^(dispatch|spawned)-.*\.json$/.test(name)) continue;
    const file = path.join(dir, name);
    try {
      const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (rec && cardIds.has(rec.card)) found.push({ name, file });
    } catch { /* битая запись не доказывает принадлежность карточке */ }
  }
  return found;
}

/** Хвосты карточки в tmp/ (только чтение) - для плана dry-run. */
export const findDispatchTails = (root, cardIds) => tailEntries(root, cardIds).map((e) => e.name);

/** Удалить хвосты карточки в tmp/ после удаления карточки с доски. */
export function removeDispatchTails(root, cardIds) {
  const entries = tailEntries(root, cardIds);
  for (const e of entries) fs.rmSync(e.file, { force: true });
  return entries.map((e) => e.name);
}

/**
 * Шаг 1 close: освободить Done. Переполненный Done красит guard внутри iteration-close,
 * поэтому ротация идёт ДО него, а не отдельной командой оркестратора (k4334).
 */
function rotationStep(ctx) {
  const plan = () => {
    const board = readBoardOrThrow(ctx.boardFile);
    const { remove } = splitDone(board, { tasksDir: path.resolve(ctx.root, 'tasks') });
    return planDoneRotation(board, { limit: ctx.doneLimit, closingCard: ctx.card, removableIds: new Set(remove.map((c) => c.id)) });
  };
  const describe = () => {
    const p = plan();
    if (p.blocked.length) return `Done ${p.count} > лимита ${p.limit}, удалить нельзя: ${p.blocked.join(', ')} (активный файл задачи)`;
    if (!p.ids.length) return `Done ${p.count} ≤ лимита ${p.limit}: ротация не нужна`;
    const tails = findDispatchTails(ctx.root, new Set(p.ids));
    return `удалить ${p.ids.join(', ')}${tails.length ? ' + ' + tails.map((t) => 'tmp/' + t).join(', ') : ''}`;
  };
  const rotate = () => {
    const p = plan();
    if (p.blocked.length) {
      return { code: 1, output: `Done переполнен, но удалить нельзя: ${p.blocked.join(', ')} - активный файл задачи покрыт только этой Done-карточкой; перенеси файл в tasks/done или удали карточку вручную` };
    }
    const removed = [];
    for (const id of p.ids) {
      const del = ctx.deps.runNode(bundleArgs('cli/kanban', ['delete', id]));
      if (del.code) return del;
      removed.push(id);
    }
    const tails = removeDispatchTails(ctx.root, new Set(removed));
    const tailNote = tails.length ? '; хвостов: ' + tails.length + ' (' + tails.join(', ') + ')' : '';
    return { code: 0, output: `удалено Done-карточек: ${removed.length} (${removed.join(', ') || '-'})${tailNote}` };
  };
  return {
    id: 1,
    title: 'ротация Done (старейшие + dispatch-хвосты)',
    board: true,
    describe,
    action: rotate,
    skip: () => {
      const p = plan();
      return p.ids.length || p.blocked.length ? null : `Done ${p.count} ≤ лимита ${p.limit}`;
    },
  };
}

function doneStep(ctx) {
  const evidence = str(ctx.flags.evidence) || 'см. отчёт по тестам';
  return {
    id: 4,
    title: 'карточка в Done + комментарий-доказательство',
    board: true,
    args: () => bundleArgs('cli/kanban', ['done', ctx.card, '--text', `Закрыто card.mjs: итерация ${ctx.closingIteration ?? '?'} записана, файл задачи ${ctx.doneRel || 'перенесён'}; проверки: ${evidence}`]),
    skip: () => (ctx.data.columnId === ctx.doneColumn ? 'карточка уже в Done' : null),
  };
}

/**
 * Разбор guard --json для одной карточки: чужая проблема не роняет шаг, своя - роняет.
 * Guard остаётся единственным источником правил ревью/доставки; card.mjs только фильтрует.
 */
export function guardCardCheck(result, card) {
  const line = String(result.output || '').trim().split('\n').reverse().find((l) => l.trim().startsWith('{'));
  let problems;
  try { problems = JSON.parse(line).problems || []; } catch { return { code: 1, output: 'guard --json не разобран: ' + String(result.output || '').slice(-500) }; }
  const mine = problems.filter((p) => (p.cards || []).includes(card) || String(p.text || '').includes(card));
  if (mine.length) return { code: 1, output: mine.map((p) => `• ${p.text}\n  Как починить: ${p.fix || 'см. guard'}`).join('\n') };
  return { code: 0, output: problems.length ? `чужих проблем guard: ${problems.length} (не блокируют ${card})` : 'проблем по карточке нет' };
}

function reviewGuardStep(ctx) {
  return {
    id: 5,
    title: 'guard: approve и доставка по карточке',
    args: () => {
      if (ctx.closingIteration == null) throw new Error('не прочитан номер итерации: node scripts/iterations.mjs --json');
      return bundleArgs('guard/cli', ['--strict', '--json', '--closing-card', ctx.card, '--closing-iteration', String(ctx.closingIteration)]);
    },
    check: (result) => guardCardCheck(result, ctx.card),
  };
}

function commitStep(ctx) {
  const commit = () => {
    const add = ctx.deps.runGit(['add', '--', ...ctx.commitFiles.filter((f) => fs.existsSync(path.resolve(ctx.root, f)))]);
    if (add.code) return add;
    const done = ctx.deps.runGit(['commit', '-m', `chore(${ctx.card}): закрытие карточки`]);
    if (done.code || !ctx.push) return done.code ? done : { code: 0, output: done.output + '\nпуш не делал: добавь --push' };
    return ctx.deps.runGit(['push']);
  };
  return {
    id: 6,
    title: 'коммит журналов и доски' + (ctx.push ? ' + push' : ''),
    describe: () => `git add -- ${ctx.commitFiles.join(' ')} && git commit -m "chore(${ctx.card}): закрытие карточки"` + (ctx.push ? ' && git push' : ''),
    action: commit,
    skip: () => {
      const status = ctx.deps.runGit(['status', '--porcelain', '--', ...ctx.commitFiles]);
      return status.code === 0 && !String(status.output).trim() ? 'нечего коммитить: дерево по этим файлам чистое' : null;
    },
  };
}

/**
 * Шаги close: ротация Done → iteration-close → перенос файла → Done → guard (approve на
 * Done-карточке) → коммит. Ротация идёт ПЕРВОЙ: переполненный Done красит guard внутри
 * iteration-close (он откатывает записи), и каскад повторяется. Guard идёт ПОСЛЕ Done:
 * до этого он красный на свежей карточке (нет строки метрики) и не применяет правило approve
 * к карточке не в Done (review-28).
 */
export function closeSteps(opts) {
  const ctx = closeContext(opts);
  return [rotationStep(ctx), iterationStep(ctx), moveStep(ctx), doneStep(ctx), reviewGuardStep(ctx), commitStep(ctx)];
}

/* ---------- CLI ---------- */

export function main(argv = process.argv.slice(2), { root = process.cwd(), deps = defaultDeps({ cwd: root }), log = console.log, warn = warnPanelWriter } = {}) {
  const { command, card, flags, na } = parseArgs(argv);
  if (!command || !card) { log('использование: node scripts/card.mjs start|close <k-id> [флаги] (--help для подробностей)'); return 2; }
  if (flags.help) { log('см. шапку scripts/card.mjs: start/close, --dry-run, --from, --verbose'); return 0; }
  const boardFile = str(flags.board) || boardPath();
  let steps;
  try {
    steps = command === 'start' ? startSteps({ card, flags, boardFile }) : command === 'close' ? closeSteps({ card, flags, na, boardFile, deps, root }) : null;
  } catch (e) {
    log('✗ ' + (e && e.message ? e.message : e));
    return 2;
  }
  if (!steps) { log('неизвестная команда: ' + command + ' (start|close)'); return 2; }
  const from = Number(str(flags.from)) || 1;
  const retryHint = 'node scripts/card.mjs ' + command + ' ' + card + (command === 'close' ? ' --retro "…"' : '');
  const result = executeSteps(steps, { from, dryRun: flags['dry-run'] === true, verbose: flags.verbose === true, deps, log, warn, retryHint });
  if (result.code) return result.code;
  if (command === 'start') log('дальше: агент читает бриф и dispatch-файл; при падении повтори с --from <шаг>');
  else log(flags.push === true || flags.push === 'true' ? 'дальше: пуш сделан, дождись зелёного CI' : 'дальше: проверь дифф и запушь (--push)');
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    process.exitCode = main();
  } catch (e) {
    console.error('card.mjs: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
}
