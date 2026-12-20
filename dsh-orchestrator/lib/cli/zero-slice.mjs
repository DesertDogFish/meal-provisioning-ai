#!/usr/bin/env node
/**
 * k4582: нулевой срез одной командой - результаты, итерация с na-полями, Done, перенос файла.
 *
 *   node scripts/zero-slice.mjs --card k1 --results "что сделано" [--evidence "коммиты/числа"]
 *     [--retro "…"] [--board <файл>] [--dry-run] [--from N] [--verbose]
 *
 * Правила:
 *  - без доказательств отчёт НЕ пишется: --evidence или коммиты карточки в git (files/lines);
 *  - итерация закрывается теми же воротами, что у iteration-close: этапы замера должны быть
 *    в tasks/metrics-raw.jsonl (или разрешение владельца), gates - числом (na для gates запрещён);
 *  - при красном guard все записи откатываются: файл задачи, журналы, доска.
 *
 * Повтор идемпотентен: «Результаты» не дублируются, карточка уже в Done и файл в tasks/done/ -
 * команда ничего не делает.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

import { defaultDeps, executeSteps } from './card.mjs';
import { scanCommits } from '../guard/lib/git-scan.mjs';
import {
  JOURNAL_FILES, appendResults, boardOf, cardOnBoard, closeTaskText, doneColumnId, doneRelFor,
  forwardedArgs, guardExcerpt, mainCheckoutProblem, moveTaskBack, moveTaskToDone, noteWithDonePath,
  parseFlags, readText, restoreFiles, setCardState, snapshotFiles, str,
} from '../process/card-close.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

const argv = process.argv.slice(2);
const { flags } = parseFlags(argv);
const owned = new Set(['card', 'results', 'evidence', 'retro', 'board', 'dry-run', 'from', 'verbose', 'help']);
const forwarded = forwardedArgs(argv, owned);
const boardFile = str(flags.board) || process.env.KANBAN_BOARD_FILE || undefined;
if (boardFile) process.env.KANBAN_BOARD_FILE = path.resolve(boardFile);

const fail = (msg, code = 1) => {
  console.error('✗ ' + msg);
  process.exit(code);
};

if (flags.help) {
  console.log(readText(new URL(import.meta.url)).split('\n').slice(1, 17).join('\n'));
  process.exit(0);
}
const card = str(flags.card);
const results = str(flags.results);
if (!card) fail('нужен --card <id>', 2);
if (!results) fail('нужен --results "<что сделано>"', 2);
if (!/^k\d+$/.test(card)) fail('--card: ожидается k<номер>, получено «' + card + '»', 2);
const checkoutProblem = mainCheckoutProblem();
if (checkoutProblem) fail(checkoutProblem);

const board = boardOf(boardFile);
if (!board) fail('доска не читается: ' + (boardFile || 'по умолчанию'));
const cardData = cardOnBoard(board, card);
if (!cardData) fail('карточки ' + card + ' нет на доске');
const taskRel = String(cardData.note ?? '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/)?.[0] ?? '';
if (!taskRel) fail('в note карточки ' + card + ' нет пути tasks/<файл>.md');

/** Доказательства: явный текст сильнее автоскана; 0 коммитов - не доказательство. */
function evidenceOf() {
  const explicit = str(flags.evidence);
  if (explicit) return explicit;
  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- card проверен /^k\d+$/
    const scan = scanCommits((cmd) => execSync(cmd, { encoding: 'utf8' }), card);
    return scan.commits ? `коммитов ${scan.commits}, файлов ${scan.files}, строк ${scan.lines}` : '';
  } catch {
    return '';
  }
}

const evidence = evidenceOf();
if (!evidence) {
  fail('нет доказательств: отчёт не пишется. Дай --evidence "коммиты/числа" или закоммить срез карточки');
}

const doneRel = doneRelFor(taskRel);
// k4694: evidence считается по git и меняется от прогона к прогону (iteration-close коммитит
// журналы), поэтому идемпотентность повтора проверяем по самим результатам, без доказательств.
const already = cardData.columnId === doneColumnId(board)
  && taskRel.startsWith('tasks/done/')
  && appendResults(readText(taskRel), results).changed === false;
if (already) {
  console.log('= уже закрыто: карточка в Done, файл ' + taskRel + ', результаты на месте - повтор ничего не меняет');
  process.exit(0);
}

const retro = str(flags.retro) || `нулевой срез: ${results}`;
const taskBefore = readText(taskRel);
if (!taskBefore) fail('нет файла задачи: ' + taskRel);
const snap = snapshotFiles(JOURNAL_FILES);
let move = null;
let boardBefore = null;
let boardChanged = false;

/** Откат: файл назад, текст файла, журналы, доска компенсирующей мутацией. */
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

const steps = [
  {
    id: 1,
    title: 'Результаты в файл задачи',
    describe: () => `дописать «## Результаты» в ${taskRel} (evidence: ${evidence})`,
    action: () => {
      const written = appendResults(readText(taskRel), results, evidence);
      if (!written.changed) return { code: 0, output: 'Результаты уже в файле' };
      fs.writeFileSync(taskRel, written.text, 'utf8');
      return { code: 0, output: 'Результаты дописаны в ' + taskRel };
    },
  },
  {
    id: 2,
    title: 'закрытие итерации (na-поля)',
    args: () => [
      ...bundleArgs('cli/iteration-close', ['--card', card, '--retro', retro]),
      '--na', 't-code: нулевой срез - кода нет',
      '--na', 't-review: нулевой срез - ревью не было',
      '--na', 'files: нулевой срез - файлов кода нет',
      '--na', 'lines: нулевой срез - строк кода нет',
      '--na', 'rounds: нулевой срез - раундов ревью нет',
      '--gates', '0',
      '--na', 'model: нулевой срез - модель не участвовала',
      '--na', 'kind: нулевой срез - тип не применим',
      '--stages-na', 'нулевой срез: этапов замера нет',
      '--no-hypothesis', 'нулевой срез: кода нет, проверять нечего',
      ...forwarded,
    ],
  },
  {
    id: 3,
    title: 'карточка в Done и файл в tasks/done',
    describe: () => `git mv ${taskRel} ${doneRel} + Status: DONE + карточка в Done`,
    action: () => {
      const current = boardOf(boardFile);
      const data = cardOnBoard(current, card);
      if (!data) throw new Error('карточки ' + card + ' нет на доске');
      boardBefore = { columnId: data.columnId, completedAt: data.completedAt ?? null, note: data.note ?? '' };
      fs.writeFileSync(taskRel, closeTaskText(readText(taskRel)), 'utf8');
      move = moveTaskToDone({ taskRel, doneRel });
      const note = noteWithDonePath(boardBefore.note, taskRel, doneRel);
      setCardState({
        file: boardFile, card, columnId: doneColumnId(current),
        completedAt: boardBefore.completedAt || new Date().toISOString(), note,
      });
      boardChanged = true;
      return { code: 0, output: (move.moved ? `перенесён ${taskRel} → ${doneRel}` : 'файл уже в ' + doneRel) + '; карточка в Done' };
    },
  },
  {
    id: 4,
    title: 'guard --strict',
    args: () => bundleArgs('guard/cli', ['--strict']),
    check: (r) => (r.code === 0 ? r : { code: r.code || 1, output: guardExcerpt(r) }),
  },
];

const deps = defaultDeps({ cwd: process.cwd() });
let result;
try {
  result = executeSteps(steps, {
    from: Number(str(flags.from)) || 1,
    dryRun: flags['dry-run'] === true,
    verbose: flags.verbose === true,
    deps,
    log: console.log,
    retryHint: `node scripts/zero-slice.mjs --card ${card} --results "…"`,
  });
} catch (e) {
  rollback(e?.message ?? String(e));
  process.exit(1);
}
if (result.code) {
  rollback('шаг ' + result.failedStep);
  process.exit(result.code || 1);
}
console.log('✓ нулевой срез закрыт: ' + card + ' · файл ' + doneRel + ' · итерация записана');
console.log('  изменения не закоммичены: коммит - close-card или оркестратор');
