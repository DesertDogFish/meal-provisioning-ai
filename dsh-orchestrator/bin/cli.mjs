#!/usr/bin/env node
/**
 * k5866: CLI пакета - точка входа git-хуков, которые ставит hook_install.
 *   dsh-orchestrator hook <pre-commit|commit-msg|pre-push> [аргументы git]
 *   dsh-orchestrator knowledge archive [--dry-run]
 * Проверки те же, что у guard и валидатора заголовка: без scripts/ проекта.
 * knowledge archive: перенос старых гипотез/теорий в экспорт-архив (k5896).
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

import { runGuard } from '../lib/guard/run.mjs';
import { commitSubjectProblem } from '../lib/guard/lib/hooks.mjs';
import { pushScope } from '../lib/guard/lib/push-scope.mjs';
import { main as knowledgeMain } from '../lib/process/knowledge-archive.mjs';

const USAGE = 'использование: dsh-orchestrator hook <pre-commit|commit-msg|pre-push> | dsh-orchestrator knowledge archive [--dry-run]';

/** guard для хука: код возврата без выхода (pre-push гоняет шаги после guard). */
function guardExitCode(options) {
  try {
    return runGuard({ root: process.cwd(), ...options }).exitCode;
  } catch (error) {
    console.error('dsh-orchestrator: guard упал - действие запрещено: ' + (error?.message ?? error));
    return 1;
  }
}

/** guard для хука: код возврата - код процесса (открытые хендлы store не держат хук). */
function exitWithGuard(options) {
  process.exit(guardExitCode(options));
}

/** pre-commit: guard strict без пуш-правила (дедлок «ревью → Done», k4530). */
function preCommitHook() {
  exitWithGuard({ strict: true, preCommit: true });
}

/** stdin git-хука pre-push: строки refs; TTY или закрытый stdin - пусто. */
function readStdinRefs() {
  if (process.stdin.isTTY) return '';
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

/** Шаг проекта (продуктовые проверки): нет файла - шаг пропущен, stdin хука передаётся дальше. */
function runProjectStep(file, refsInput) {
  if (!fs.existsSync(file)) return true;
  return spawnSync(process.execPath, [file], { input: refsInput, stdio: ['pipe', 'inherit', 'inherit'] }).status === 0;
}

/**
 * pre-push (k5905): то же поведение, что у legacy-хука scripts/install-hooks.mjs.
 * Процессный/бандловый диапазон - только guard strict --ci; продуктовый - ещё
 * coverage-include и ci-local (CI-гейт, lint, фронтенд-тесты), как раньше.
 */
function prePushHook() {
  const refsInput = readStdinRefs();
  const scope = pushScope({ refsInput, cwd: process.cwd() });
  if (!scope.product) {
    console.log('pre-push: диапазон только процессный/бандловый - продуктовые проверки и CI-гейт продукта пропущены (guard --strict --ci остаётся).');
  }
  if (scope.product && !runProjectStep('scripts/check-coverage-include.mjs', refsInput)) {
    console.error('pre-push: check-coverage-include красный - push запрещён.');
    process.exitCode = 1;
    return;
  }
  const code = guardExitCode({ strict: true, ci: true });
  if (code !== 0) {
    process.exitCode = code;
    return;
  }
  if (scope.product && !runProjectStep('scripts/ci-local.mjs', refsInput)) {
    console.error('pre-push: ci-local красный - push запрещён: те же шаги упадут в CI.');
    process.exitCode = 1;
  }
}

/** commit-msg: git передаёт файл с сообщением первым аргументом. */
function commitMsgHook([file] = []) {
  if (!file) {
    console.error('dsh-orchestrator: commit-msg без файла сообщения\n' + USAGE);
    process.exitCode = 2;
    return;
  }
  let message;
  try {
    message = fs.readFileSync(file, 'utf8');
  } catch (error) {
    console.error('dsh-orchestrator: не читается сообщение ' + file + ': ' + (error?.message ?? error));
    process.exitCode = 1;
    return;
  }
  const problem = commitSubjectProblem(message);
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  }
}

const HOOKS = new Map([
  ['pre-commit', preCommitHook],
  ['commit-msg', commitMsgHook],
  ['pre-push', prePushHook],
]);

function main(argv = process.argv.slice(2)) {
  const [command, name, ...rest] = argv;
  if (command === 'knowledge') {
    knowledgeMain([name, ...rest].filter(Boolean));
    return;
  }
  if (command !== 'hook') {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const run = HOOKS.get(name);
  if (!run) {
    console.error('dsh-orchestrator: неизвестный хук ' + (name ?? '') + '\n' + USAGE);
    process.exitCode = 2;
    return;
  }
  run(rest);
}

main();
