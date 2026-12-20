#!/usr/bin/env node
/**
 * verify-all: один честный прогон всех ворот перед миграцией/релизом.
 *
 *   node scripts/verify-all.mjs                 scripts-сюита → фронт-тесты → typecheck:all → guard --strict
 *   node scripts/verify-all.mjs --keep-going    прогнать всё, даже после FAIL
 *   node scripts/verify-all.mjs --skip front    быстрый прогон: пропущенное явно видно в отчёте
 *   node scripts/verify-all.mjs --json          машинный отчёт вместо таблицы
 *
 * Exit: 0 - все проверки PASS (или пропущены), 1 - хоть один FAIL, 2 - аргументы/окружение.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

import { applyGitBashPath } from './git-bash-path.mjs';

/** Проверки в порядке прогона: id - для --skip, kind - как разбирать вывод. */
export const CHECKS = [
  { id: 'scripts', title: 'scripts-сюита', command: 'npm run test:scripts', npmArgs: ['run', 'test:scripts'], kind: 'vitest' },
  { id: 'front', title: 'фронт-тесты', command: 'npm run test', npmArgs: ['run', 'test'], kind: 'vitest' },
  { id: 'typecheck', title: 'typecheck:all', command: 'npm run typecheck:all', npmArgs: ['run', 'typecheck:all'], kind: 'tsc' },
  { id: 'guard', title: 'guard --strict', command: 'node dsh-orchestrator/lib/guard/cli.mjs --strict', kind: 'guard' },
];
export const CHECK_IDS = CHECKS.map((c) => c.id);

const HELP = `verify-all: один прогон всех ворот
  node scripts/verify-all.mjs [--keep-going] [--skip <id>[,<id>]] [--json]
  проверки: ${CHECK_IDS.join(', ')}`;
const MAX_TAIL_LINES = 40;

const stripAnsi = (text) => stripVTControlCharacters(String(text ?? ''));

export function parseArgs(argv) {
  const opts = { keepGoing: false, json: false, skip: [], help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--keep-going') opts.keepGoing = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--skip' || arg.startsWith('--skip=')) {
      const value = arg === '--skip' ? argv[++i] : arg.slice('--skip='.length);
      if (!value) throw new Error('--skip: нужно имя проверки (' + CHECK_IDS.join(', ') + ')');
      for (const id of value.split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!CHECK_IDS.includes(id)) throw new Error(`--skip: неизвестная проверка «${id}» (есть: ${CHECK_IDS.join(', ')})`);
        if (!opts.skip.includes(id)) opts.skip.push(id);
      }
    } else throw new Error(`неизвестный аргумент «${arg}» (--keep-going, --skip <id>, --json, --help)`);
  }
  return opts;
}

function countTokens(line) {
  const counts = { passed: 0, failed: 0, skipped: 0 };
  for (const m of line.matchAll(/(\d+)\s+(passed|failed|skipped|todo)/g)) {
    counts[m[2] === 'todo' ? 'skipped' : m[2]] += Number(m[1]);
  }
  return counts;
}

/** Итог vitest: строки «Test Files …» и «Tests …» с числами passed/failed/skipped. null - итога нет. */
export function parseVitestSummary(output) {
  const text = stripAnsi(output);
  const grab = (label) => {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- label - литерал 'Test Files'/'Tests' из вызова ниже, не пользовательский ввод
    const m = text.match(new RegExp('^[ \\t]*' + label + '[ \\t]+(.+)$', 'm'));
    return m ? countTokens(m[1]) : null;
  };
  const files = grab('Test Files');
  const tests = grab('Tests');
  return files || tests ? { files, tests } : null;
}

/** Число ошибок TypeScript в выводе tsc (строки «error TSxxxx»). */
export function parseTypecheckErrors(output) {
  return (stripAnsi(output).match(/error TS\d+/g) ?? []).length;
}

/** Итог guard: нарушения и отдельно чужой долг. problems=null - итоговой строки нет. */
export function parseGuardSummary(output) {
  const text = stripAnsi(output);
  if (/Всё в порядке/.test(text)) return { problems: 0, foreign: 0 };
  const problems = text.match(/Проблемы:[ \t]*(\d+)/);
  const foreign = text.match(/Чужой долг[^:]*:[ \t]*(\d+)/);
  return { problems: problems ? Number(problems[1]) : null, foreign: foreign ? Number(foreign[1]) : 0 };
}

function vitestSummary(summary) {
  const parts = [];
  const number = (label, c) => {
    if (!c) return;
    const total = c.passed + c.failed;
    parts.push(`${label} ${total} (ok ${c.passed}${c.failed ? `, fail ${c.failed}` : ''})`);
  };
  number('файлов', summary.files);
  number('тестов', summary.tests);
  return parts.join(', ') || 'нет чисел';
}

/** Числа и краткая строка проверки из её вывода - для таблицы и JSON. */
export function analyze(check, result) {
  const output = result.output ?? '';
  if (check.kind === 'vitest') {
    const summary = parseVitestSummary(output);
    // Воркер может умереть после зелёных тестов: числа «всё прошло» тогда врут без пометки.
    const workerError = /Worker (?:forks )?emitted error|Unhandled Error/.test(stripAnsi(output));
    const base = summary ? vitestSummary(summary) : 'нет итоговой строки vitest';
    return { numbers: { vitest: summary, workerError }, summary: workerError ? base + ', unhandled error воркера' : base };
  }
  if (check.kind === 'tsc') {
    const errors = parseTypecheckErrors(output);
    return { numbers: { tsErrors: errors }, summary: `ошибок TS ${errors}` };
  }
  const guard = parseGuardSummary(output);
  return {
    numbers: { guard },
    summary: guard.problems === null
      ? 'нет итога guard'
      : `нарушений ${guard.problems}${guard.foreign ? `, чужой долг ${guard.foreign}` : ''}`,
  };
}

export function formatTable(rows) {
  const header = ['Проверка', 'Статус', 'Числа', 'Время'];
  const cells = rows.map((r) => [r.title, r.status, r.detail, r.seconds == null ? '—' : `${r.seconds.toFixed(1)} с`]);
  const width = (i) => Math.max(header[i].length, ...cells.map((c) => c[i].length));
  const line = (c) => '  ' + c.map((v, i) => (i === c.length - 1 ? v : v.padEnd(width(i)))).join('  ');
  return [
    line(header),
    line(header.map((_, i) => '-'.repeat(width(i)))),
    ...cells.map(line),
  ].join('\n');
}

function tailLines(output, limit) {
  const lines = String(output ?? '').replace(/\r\n/g, '\n').split('\n');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.slice(-limit).join('\n');
}

function skippedRow(check, reason) {
  return {
    id: check.id, title: check.title, command: check.command,
    status: 'SKIP', detail: reason, summary: reason, numbers: null, seconds: null, exitCode: null,
  };
}

function prepareNotes(platform, prepareGitBash) {
  const notes = [];
  const gitBash = prepareGitBash();
  if (gitBash) notes.push('Git-bash в PATH: ' + gitBash);
  else if (platform === 'win32') notes.push('Git-bash не найден: scripts-сюита может упасть по окружению (bash из WSL вместо Git-bash)');
  return notes;
}

function runChecks({ opts, run, now, out, err }) {
  const rows = [];
  for (let i = 0; i < CHECKS.length; i++) {
    const check = CHECKS[i];
    if (opts.skip.includes(check.id)) {
      rows.push(skippedRow(check, 'пропущено флагом --skip'));
      continue;
    }
    if (!opts.json) out(`→ ${check.title}: ${check.command}`);
    const started = now();
    const result = run(check);
    const seconds = Math.round(Math.max(0, now() - started) / 100) / 10;
    const { numbers, summary } = analyze(check, result);
    const pass = result.status === 0;
    rows.push({
      id: check.id, title: check.title, command: check.command,
      status: pass ? 'PASS' : 'FAIL',
      detail: pass ? summary : `exit ${result.status ?? '?'} · ${summary}`,
      summary, numbers, seconds, exitCode: result.status ?? null,
    });
    if (!opts.json) out(`  ${pass ? 'PASS' : 'FAIL'} (${seconds.toFixed(1)} с · ${summary})`);
    if (pass) continue;
    const tail = tailLines(result.output, MAX_TAIL_LINES);
    if (tail) err(tail);
    if (!opts.keepGoing) {
      for (const rest of CHECKS.slice(i + 1)) {
        rows.push(skippedRow(rest, 'не запускалось: остановка после FAIL (--keep-going прогонит всё)'));
      }
      break;
    }
  }
  return rows;
}

function totalsOf(rows) {
  const count = (status) => rows.filter((r) => r.status === status).length;
  const seconds = Math.round(rows.reduce((sum, r) => sum + (r.seconds ?? 0), 0) * 10) / 10;
  return { pass: count('PASS'), fail: count('FAIL'), skip: count('SKIP'), seconds };
}

function jsonReport(rows, totals, exitCode, notes) {
  const checks = rows.map((r) => ({
    id: r.id, title: r.title, command: r.command, status: r.status,
    summary: r.summary, numbers: r.numbers, seconds: r.seconds, exitCode: r.exitCode,
  }));
  return { ok: exitCode === 0, exitCode, checks, totals, notes };
}

function printReport({ rows, totals, notes, out }) {
  out('');
  for (const note of notes) out(note);
  if (notes.length) out('');
  out('=== verify-all: отчёт ===');
  out(formatTable(rows));
  out('');
  out(`итого: ${rows.length} проверок · PASS ${totals.pass} · FAIL ${totals.fail} · SKIP ${totals.skip} · ${totals.seconds.toFixed(1)} с`);
}

/** Оркестратор прогона. Зависимости инжектируются: тест гоняет фейковые команды без npm. */
export function verifyAll(deps = {}) {
  const {
    argv = [], run = runCheck, now = Date.now,
    out = (line = '') => process.stdout.write(line + '\n'),
    err = (line = '') => process.stderr.write(line + '\n'),
    prepareGitBash = applyGitBashPath, platform = process.platform,
  } = deps;
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    err('verify-all: ' + e.message);
    return 2;
  }
  if (opts.help) {
    out(HELP);
    return 0;
  }
  if (!fs.existsSync('package.json')) {
    err('verify-all: нет package.json - запускай из корня проекта');
    return 2;
  }
  const notes = prepareNotes(platform, prepareGitBash);
  const rows = runChecks({ opts, run, now, out, err });
  const totals = totalsOf(rows);
  const exitCode = totals.fail ? 1 : 0;
  if (opts.json) out(JSON.stringify(jsonReport(rows, totals, exitCode, notes)));
  else printReport({ rows, totals, notes, out });
  return exitCode;
}

/**
 * npm на Windows - npm.cmd: без shell он не запускается, поэтому там строка команды.
 * Аргументы - литералы из CHECKS, не ввод пользователя.
 */
function npmRun(args, options) {
  if (process.platform === 'win32') {
    // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true, javascript.lang.security.detect-child-process.detect-child-process -- npm.cmd на Windows требует shell; команда - литерал + argv
    return spawnSync('npm ' + args.join(' '), { shell: true, ...options });
  }
  return spawnSync('npm', args, options);
}

/** Реальный запуск проверки: npm-скрипт или guard отдельным node-процессом. */
export function runCheck(check) {
  const options = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: process.env };
  const res = check.id === 'guard'
    ? spawnSync(process.execPath, ['dsh-orchestrator/lib/guard/cli.mjs', '--strict'], options)
    : npmRun(check.npmArgs, options);
  const output = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  if (res.error) return { status: 1, output: output + '\n' + res.error.message };
  return { status: res.status ?? 1, output };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = verifyAll({ argv: process.argv.slice(2) });
}
