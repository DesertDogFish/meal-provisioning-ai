#!/usr/bin/env node
/**
 * k4582: приём среза одной транзакцией - approve ревью и закрытие итерации вместе.
 *
 *   node scripts/accept-slice.mjs --card k1 --reviewer <кто> --commit <sha> \
 *     --review-dir <снимок> --tests <evidence> [--minutes N] [--notes "…"] \
 *     [флаги iteration-close: --retro "…" --na "<поле>: причина" …]
 *
 * Зачем: approve и iteration-close пишут два журнала (tasks/reviews.jsonl и
 * tasks/metrics-log.md + retro-log). Порознь сбой посередине оставляет половину:
 * вердикт есть, итерации нет. Здесь оба шага идут под одним снимком, и при красном
 * guard или ошибке любого шага восстанавливаются оба журнала - частичной записи нет.
 *
 * Повтор идемпотентен: approve по этому коммиту уже записан, итерация карточки закрыта -
 * команда ничего не делает.
 */
import { defaultDeps, executeSteps } from './card.mjs';
import { sameCommit } from '../process/slice-cycle.mjs';
import {
  JOURNAL_FILES, forwardedArgs, iterationForCard, latestApprove, mainCheckoutProblem,
  metricRowForCard, parseFlags, readReviews, readText, restoreFiles, snapshotFiles, str,
} from '../process/card-close.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

const argv = process.argv.slice(2);
const { flags } = parseFlags(argv);
const owned = new Set(['card', 'reviewer', 'commit', 'review-dir', 'tests', 'notes', 'minutes', 'dry-run', 'from', 'verbose', 'help']);
const forwarded = forwardedArgs(argv, owned);

const fail = (msg, code = 2) => {
  console.error('✗ ' + msg);
  process.exit(code);
};
if (flags.help) {
  console.log(readText(new URL(import.meta.url)).split('\n').slice(1, 20).join('\n'));
  process.exit(0);
}
const card = str(flags.card);
const reviewer = str(flags.reviewer);
const commit = str(flags.commit);
const reviewDir = str(flags['review-dir']);
const tests = str(flags.tests);
if (!card) fail('нужен --card <id>');
if (!reviewer) fail('нужен --reviewer <кто>');
if (!commit) fail('нужен --commit <sha принятого среза>');
if (!reviewDir) fail('нужен --review-dir <снимок ревью>');
if (!tests) fail('нужен --tests <evidence прогона>');
const checkoutProblem = mainCheckoutProblem();
if (checkoutProblem) fail(checkoutProblem, 1);

const approve = latestApprove(readReviews(), card);
const already = approve && sameCommit(approve.commit, commit) && metricRowForCard(readText('tasks/metrics-log.md'), card);
if (already) {
  console.log('= уже принято: approve по ' + String(commit).slice(0, 10) + ' записан, итерация ' + (iterationForCard(readText('tasks/retro-log.md'), card) ?? '?') + ' закрыта - повтор ничего не меняет');
  process.exit(0);
}

const snap = snapshotFiles(['tasks/reviews.jsonl', ...JOURNAL_FILES]);
function rollback(reason) {
  const restored = restoreFiles(snap);
  console.error('ОТКАТ (' + reason + '): ' + (restored.length ? 'восстановлены ' + restored.join(', ') : 'нечего восстанавливать'));
}

/** После iteration-close оба журнала обязаны согласоваться, иначе транзакция не принята. */
function journalProblems() {
  const problems = [];
  const reviews = readReviews();
  if (!reviews.some((r) => r && r.card === card && r.verdict === 'approve' && sameCommit(r.commit, commit))) {
    problems.push('в tasks/reviews.jsonl нет approve по ' + String(commit).slice(0, 10));
  }
  if (!metricRowForCard(readText('tasks/metrics-log.md'), card)) problems.push('в tasks/metrics-log.md нет строки ' + card);
  if (!iterationForCard(readText('tasks/retro-log.md'), card)) problems.push('в tasks/retro-log.md нет записи итерации ' + card);
  return problems;
}

const reviewArgs = [
  ...bundleArgs('cli/review-record', ['--card', card, '--reviewer', reviewer, '--verdict', 'approve']),
  '--commit', commit, '--review-dir', reviewDir, '--tests', tests,
];
if (str(flags.notes)) reviewArgs.push('--notes', str(flags.notes));
if (str(flags.minutes)) reviewArgs.push('--minutes', str(flags.minutes));

const deps = defaultDeps({ cwd: process.cwd() });
const steps = [
  {
    id: 1,
    title: 'запись approve ревью',
    describe: () => 'node ' + reviewArgs.join(' '),
    action: () => {
      const r = deps.runNode(reviewArgs);
      if (r.output) console.log(r.output.trimEnd());
      return r;
    },
  },
  {
    id: 2,
    title: 'закрытие итерации (метрика + ретро)',
    describe: () => 'node scripts/iteration-close.mjs --card ' + card + ' ' + forwarded.join(' '),
    action: () => {
      const r = deps.runNode(bundleArgs('cli/iteration-close', ['--card', card, ...forwarded]));
      if (r.output) console.log(r.output.trimEnd());
      if (r.code) return r;
      const problems = journalProblems();
      return problems.length ? { code: 1, output: problems.join('\n') } : r;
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
    retryHint: 'node scripts/accept-slice.mjs --card ' + card,
  });
} catch (e) {
  rollback(e?.message ?? String(e));
  process.exit(1);
}
if (result.code) {
  rollback('шаг ' + result.failedStep);
  process.exit(result.code || 1);
}
console.log('✓ срез принят: approve ' + String(commit).slice(0, 10) + ' и итерация ' + (iterationForCard(readText('tasks/retro-log.md'), card) ?? '?') + ' записаны вместе');
