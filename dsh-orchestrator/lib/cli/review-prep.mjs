#!/usr/bin/env node
/**
 * k4586: подготовка ревью одной командой - снимок, evidence и готовая команда вердикта.
 *
 *   node scripts/review-prep.mjs --card k4586 --commit <sha> --from <worktree кодера>
 *     [--reviewer review-1] [--dir <снимок>] [--out <evidence.json>]
 *     [--only <сторона из product.testCommands>] [--timeout-min 20]
 *
 * Почему: review-checkout create и review-tests.mjs - отдельные шаги, и evidence
 * забывается. Здесь они идут подряд, а вывод содержит три артефакта: каталог снимка,
 * evidence-файл и команду review-record. Сбой evidence - отказ с причиной, а не
 * «снимок есть, а вердикт писать не с чем».
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { defaultReviewDir, verifyReviewDir } from '../process/review-readonly.mjs';
import { bundleArgs, productTestCommands } from '../runtime-paths.mjs';
import { testCommandSides } from '../process/review-tests.mjs';

export const DEFAULT_REVIEWER = 'review-1';

export function parseArgs(argv = []) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { out[arg.slice(2)] = next; i++; } else out[arg.slice(2)] = true;
  }
  return out;
}

/** Полный sha из дерева кодера: короткий sha в git-командах допустим, но evidence привязан к полному. */
export function resolveCommit(from, commitArg) {
  try {
    return execFileSync('git', ['rev-parse', '--verify', String(commitArg) + '^{commit}'], {
      cwd: from, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

/**
 * План подготовки: что запустить и какую команду вердикта напечатать.
 * Пути абсолютные - шаги выполняются из любого каталога и не зависят от cwd.
 */
export function prepPlan({ card, commit, from, reviewer = DEFAULT_REVIEWER, dir = '', out = '', only = '', timeoutMin = 20 } = {}) {
  const source = path.resolve(from || process.cwd());
  const snapshotDir = dir ? path.resolve(dir) : defaultReviewDir({ source, card });
  const evidence = out ? path.resolve(out) : path.resolve('tmp', 'review-tests-' + card + '-' + String(commit).slice(0, 7) + '.json');
  const checkoutArgs = bundleArgs('cli/review-checkout', ['create', '--card', card, '--commit', commit, '--reviewer', reviewer, '--from', source, '--dir', snapshotDir]);
  const testsArgs = bundleArgs('cli/review-tests', ['--card', card, '--commit', commit, '--from', source, '--out', evidence, '--timeout-min', String(timeoutMin)]);
  if (only) testsArgs.push('--only', only);
  const recordCommand = 'node scripts/review-record.mjs --card ' + card + ' --reviewer ' + reviewer
    + ' --verdict approve --commit ' + commit + ' --review-dir "' + snapshotDir + '" --tests "' + evidence + '" --from "' + source + '"';
  return { source, snapshotDir, evidence, checkoutArgs, testsArgs, recordCommand };
}

/** Запуск node-скрипта с захватом вывода: код и текст, без исключения на красном. */
export function runNode(args = []) {
  try {
    const out = execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    return { code: 0, out: String(out ?? '') };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout ?? '') + String(e.stderr ?? '') };
  }
}

function readEvidence(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

/** Причина отказа evidence: одна строка с числами, если они есть. */
export function evidenceFailure(evidence, code) {
  if (!evidence) return 'evidence-файл не прочитан (раннер не дошёл до записи или записал битый JSON)';
  const runs = Array.isArray(evidence.runs) ? evidence.runs : [];
  const numbers = runs.map((r) => r.side + ': exit ' + r.exitCode + (r.timedOut ? ' (таймаут)' : '') + ', tests ' + r.tests + ', passed ' + r.passed + ', failed ' + r.failed);
  return 'evidence не подтверждает зелёный прогон (ok=' + String(evidence.ok) + ', код ' + code + ')' + (numbers.length ? ': ' + numbers.join('; ') : '');
}

export function main(argv = process.argv.slice(2), { run = runNode, log = console.log, error = console.error } = {}) {
  const args = parseArgs(argv);
  const card = String(args.card ?? '').trim();
  const commitArg = String(args.commit ?? '').trim();
  const from = String(args.from ?? '').trim();
  if (!card || !commitArg || !from) {
    error('нужно --card <id> --commit <sha> --from <worktree кодера>');
    return 2;
  }
  const commit = resolveCommit(from, commitArg);
  if (!commit) {
    error('коммит ' + commitArg + ' не найден в ' + path.resolve(from));
    return 2;
  }
  const timeoutMin = Number(args['timeout-min'] ?? 20);
  if (!Number.isFinite(timeoutMin) || timeoutMin <= 0) {
    error('--timeout-min: положительное число');
    return 2;
  }
  const only = String(args.only ?? '');
  const knownSides = testCommandSides(productTestCommands());
  if (only && !knownSides.includes(only)) {
    error('--only: одна из настроенных сторон (' + (knownSides.join(', ') || 'product.testCommands пуст') + ')');
    return 2;
  }
  const plan = prepPlan({
    card, commit, from,
    reviewer: String(args.reviewer ?? DEFAULT_REVIEWER),
    dir: String(args.dir ?? ''),
    out: String(args.out ?? ''),
    only,
    timeoutMin,
  });

  // 1) read-only снимок ровно ревьюируемого коммита: повторный вызов переиспользует целый снимок.
  if (fs.existsSync(plan.snapshotDir)) {
    const existing = verifyReviewDir(plan.snapshotDir, { card, commit });
    if (!existing.ok) {
      error('снимок уже есть, но verify красный: ' + existing.problems.join('; '));
      error('  удали его: node scripts/review-checkout.mjs remove --dir "' + plan.snapshotDir + '"');
      return 1;
    }
    log('= снимок уже готов: ' + plan.snapshotDir + ' (' + existing.digest.files + ' файлов, хэш ' + existing.digest.hash.slice(0, 16) + ')');
  } else {
    const checkout = run(plan.checkoutArgs);
    log(checkout.out.trim());
    if (checkout.code) {
      error('✗ снимок ревью не создан (код ' + checkout.code + '): причина выше');
      return checkout.code || 1;
    }
    const check = verifyReviewDir(plan.snapshotDir, { card, commit });
    if (!check.ok) {
      error('✗ снимок создан, но verify красный: ' + check.problems.join('; '));
      return 1;
    }
  }

  // 2) evidence полного прогона затронутой стороны - только в writable worktree.
  const tests = run(plan.testsArgs);
  log(tests.out.trim());
  const evidence = readEvidence(plan.evidence);
  if (tests.code || !evidence || evidence.ok !== true) {
    error('✗ ' + evidenceFailure(evidence, tests.code));
    error('  снимок: ' + plan.snapshotDir);
    if (fs.existsSync(plan.evidence)) error('  evidence: ' + plan.evidence);
    error('  вердикт approve писать нельзя: сначала почини прогон (review-tests выше)');
    return 1;
  }

  // 3) все три артефакта одним блоком: снимок, evidence, команда вердикта.
  log('');
  log('✓ ревью-подготовка готова:');
  log('  снимок:   ' + plan.snapshotDir);
  log('  evidence: ' + plan.evidence + ' (ok=true, сторон: ' + ((evidence.sides ?? []).join(', ') || 'нет') + ')');
  log('  вердикт:  ' + plan.recordCommand);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
