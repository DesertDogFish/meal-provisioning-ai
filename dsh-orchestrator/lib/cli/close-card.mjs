#!/usr/bin/env node
/**
 * k4582: один шаг закрытия карточки - проверки, итерация, Done, перенос файла, коммит.
 *
 *   node scripts/close-card.mjs --card k1 [--iter N] [--board <файл>] [--dry-run] [--no-commit]
 *     [флаги iteration-close: --retro "…" --observation "…" --na "<поле>: причина" …]
 *
 * Что проверяет ДО изменений:
 *  - approve-ревью карточки (tasks/reviews.jsonl) по существующему коммиту;
 *  - зелёный CI по этому коммиту (статус из store, правило slice-cycle.ciProblems);
 *  - в файле задачи есть «## Результаты» (закрытие - не место для пустого отчёта).
 * Что делает: закрывает итерацию (если --iter не задан), переносит файл задачи в
 * tasks/done/<месяц>/, переводит карточку в Done и коммитит доску/файл/журналы.
 * При красном guard всё откатывается. Повтор идемпотентен: уже закрыто - ничего не меняет.
 */
import fs from 'node:fs';
import path from 'node:path';

import { defaultDeps, executeSteps } from './card.mjs';
import { boardPath } from '../guard/lib/board.mjs';
import { readCiStatus } from '../process/ci-status.mjs';
import {
  JOURNAL_FILES, boardOf, cardOnBoard, ciGate, closeTaskText, commitExists, commitFiles,
  doneColumnId, doneRelFor, forwardedArgs, guardExcerpt, isAncestor, iterationForCard,
  iterationRecorded, latestApprove, mainCheckoutProblem, metricRowForCard, moveTaskBack,
  moveTaskToDone, noteWithDonePath, parseFlags, readReviews, readText, restoreFiles,
  setCardState, snapshotFiles, str,
} from '../process/card-close.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

const argv = process.argv.slice(2);
const { flags } = parseFlags(argv);
const owned = new Set(['card', 'iter', 'board', 'dry-run', 'no-commit', 'from', 'verbose', 'help']);
const forwarded = forwardedArgs(argv, owned);
const boardFile = str(flags.board) || process.env.KANBAN_BOARD_FILE || undefined;
if (boardFile) process.env.KANBAN_BOARD_FILE = path.resolve(boardFile);

const fail = (msg, code = 1) => {
  console.error('✗ ' + msg);
  process.exit(code);
};

if (flags.help) {
  console.log(readText(new URL(import.meta.url)).split('\n').slice(1, 20).join('\n'));
  process.exit(0);
}
const card = str(flags.card);
if (!card) fail('нужен --card <id>', 2);
const checkoutProblem = mainCheckoutProblem();
if (checkoutProblem) fail(checkoutProblem);

const board = boardOf(boardFile);
if (!board) fail('доска не читается');
const cardData = cardOnBoard(board, card);
if (!cardData) fail('карточки ' + card + ' нет на доске');
const taskRel = String(cardData.note ?? '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/)?.[0] ?? '';
if (!taskRel) fail('в note карточки ' + card + ' нет пути tasks/<файл>.md');
const doneRel = doneRelFor(taskRel);
const doneColumn = doneColumnId(board);

let iter = Number(str(flags.iter)) || null;
const recordedIter = iterationForCard(readText('tasks/retro-log.md'), card);
const inDone = cardData.columnId === doneColumn;
const taskDone = taskRel.startsWith('tasks/done/');
if (inDone && taskDone && recordedIter && (!iter || iter === recordedIter) && metricRowForCard(readText('tasks/metrics-log.md'), card)) {
  console.log('= уже закрыто: карточка в Done, файл ' + taskRel + ', итерация ' + recordedIter + ' - повтор ничего не меняет');
  process.exit(0);
}

/* ---------- предпосылки ---------- */
const approve = latestApprove(readReviews(), card);
if (!approve) {
  fail('нет approve-ревью карточки ' + card + ': сначала ревьюер пишет вердикт (node scripts/review-record.mjs --card ' + card + ' --reviewer <кто> --verdict approve --commit <sha> …)');
}
if (!commitExists(approve.commit)) {
  fail('approve-коммит ' + String(approve.commit).slice(0, 10) + ' не существует в этом дереве: ревью не по этому срезу');
}
const ciProblems = ciGate({
  commit: approve.commit,
  ciStatus: readCiStatus(),
  isAncestor: (a, b) => isAncestor(a, b),
});
if (ciProblems.length) fail('CI не пропускает закрытие: ' + ciProblems.join('; '));

const taskText = readText(taskRel);
if (!/^## Результаты\s*$/m.test(taskText)) {
  fail('в ' + taskRel + ' нет «## Результаты»: заполни отчёт или закрой нулевой срез: node scripts/zero-slice.mjs --card ' + card + ' --results "…"');
}
if (iter) {
  if (!iterationRecorded(readText('tasks/retro-log.md'), iter, card) || !metricRowForCard(readText('tasks/metrics-log.md'), card)) {
    fail('итерация ' + iter + ' не записана для ' + card + ': нет строки метрики или ретро');
  }
} else if (recordedIter && metricRowForCard(readText('tasks/metrics-log.md'), card)) {
  iter = recordedIter;
} else if (!str(flags.retro)) {
  fail('нужен --retro "<что узнали>" для закрытия итерации (или --iter N, если она уже закрыта)');
}

/* ---------- шаги ---------- */
const deps = defaultDeps({ cwd: process.cwd() });
const taskBefore = taskText;
const snap = snapshotFiles(JOURNAL_FILES);
let move = null;
let boardBefore = null;
let boardChanged = false;

function rollback(reason) {
  const out = [];
  if (move && moveTaskBack(move)) out.push('файл возвращён: ' + move.from);
  if (fs.existsSync(taskRel)) {
    fs.writeFileSync(taskRel, taskBefore, 'utf8');
    out.push('текст файла восстановлен');
  }
  const restored = restoreFiles(snap);
  if (restored.length) out.push('журналы восстановлены: ' + restored.join(', '));
  if (boardChanged && boardBefore) {
    try {
      setCardState({ file: boardFile, card, ...boardBefore });
      out.push('доска возвращена: ' + boardBefore.columnId);
    } catch (e) {
      out.push('доска НЕ возвращена: ' + (e?.message ?? e));
    }
  }
  console.error('ОТКАТ (' + reason + '): ' + (out.join('; ') || 'нечего откатывать'));
}

const boardRel = (() => {
  const rel = path.relative(process.cwd(), path.resolve(boardFile || boardPath())).replace(/\\/g, '/');
  return rel && !rel.startsWith('..') ? rel : '';
})();

const steps = [
  {
    id: 1,
    title: 'закрытие итерации (метрика + ретро)',
    describe: () => 'node scripts/iteration-close.mjs --card ' + card + ' ' + forwarded.join(' '),
    skip: () => (iter ? 'итерация уже записана: ' + iter : null),
    action: () => {
      const r = deps.runNode(bundleArgs('cli/iteration-close', ['--card', card, ...forwarded]));
      if (r.output) console.log(r.output.trimEnd());
      if (r.code) return r;
      iter = iterationForCard(readText('tasks/retro-log.md'), card) ?? iter;
      return r;
    },
  },
  {
    id: 2,
    title: 'файл задачи в tasks/done/<месяц>/',
    describe: () => `git mv ${taskRel} ${doneRel} + Status: DONE`,
    skip: () => (taskRel.startsWith('tasks/done/') ? 'файл уже в tasks/done/' : null),
    action: () => {
      fs.writeFileSync(taskRel, closeTaskText(readText(taskRel)), 'utf8');
      move = moveTaskToDone({ taskRel, doneRel });
      return { code: 0, output: 'перенесён ' + taskRel + ' → ' + doneRel };
    },
  },
  {
    id: 3,
    title: 'карточка в Done + note на путь в done',
    describe: () => 'карточка ' + card + ': ' + doneColumn + ', note → ' + doneRel,
    skip: () => {
      const data = cardOnBoard(boardOf(boardFile), card);
      return data && data.columnId === doneColumn && String(data.note ?? '').includes(doneRel) ? 'карточка уже в Done с note' : null;
    },
    action: () => {
      const current = boardOf(boardFile);
      const data = cardOnBoard(current, card);
      if (!data) return { code: 1, output: 'карточки ' + card + ' нет на доске' };
      boardBefore = { columnId: data.columnId, completedAt: data.completedAt ?? null, note: data.note ?? '' };
      setCardState({
        file: boardFile, card, columnId: doneColumn,
        completedAt: boardBefore.completedAt || new Date().toISOString(),
        note: noteWithDonePath(boardBefore.note, taskRel, doneRel),
      });
      boardChanged = true;
      return { code: 0, output: 'карточка в Done, note: ' + doneRel };
    },
  },
  {
    id: 4,
    title: 'guard --strict --closing-card',
    args: () => {
      if (!iter) throw new Error('номер итерации не определён - guard нечего закрывать');
      return bundleArgs('guard/cli', ['--strict', '--closing-card', card, '--closing-iteration', String(iter)]);
    },
    check: (r) => (r.code === 0 ? r : { code: r.code || 1, output: guardExcerpt(r) }),
  },
  {
    id: 5,
    title: 'коммит доски, файла и журналов',
    describe: () => `git add -- ${[boardRel, doneRel, ...JOURNAL_FILES].filter(Boolean).join(' ')} && git commit -m "chore(${card}): закрытие карточки"`,
    skip: () => (flags['no-commit'] === true ? '--no-commit: коммит не делаю' : null),
    action: () => {
      const res = commitFiles({
        files: [boardRel, doneRel, ...JOURNAL_FILES].filter(Boolean),
        message: `chore(${card}): закрытие карточки и итерации ${iter ?? '?'}`,
      });
      if (res.error) return { code: 1, output: res.error };
      return { code: 0, output: res.committed ? 'коммит ' + String(res.sha).slice(0, 10) : 'коммит не нужен: ' + res.reason };
    },
  },
];

let result;
try {
  result = executeSteps(steps, {
    from: Number(str(flags.from)) || 1,
    dryRun: flags['dry-run'] === true,
    verbose: flags.verbose === true,
    deps,
    log: console.log,
    retryHint: 'node scripts/close-card.mjs --card ' + card,
  });
} catch (e) {
  rollback(e?.message ?? String(e));
  process.exit(1);
}
if (result.code) {
  rollback('шаг ' + result.failedStep);
  process.exit(result.code || 1);
}
console.log('✓ карточка ' + card + ' закрыта' + (iter ? ' · итерация ' + iter : '') + ' · файл ' + doneRel);
