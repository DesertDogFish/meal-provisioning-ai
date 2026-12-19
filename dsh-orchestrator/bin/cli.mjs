#!/usr/bin/env node
/**
 * k5866: CLI пакета - точка входа git-хуков, которые ставит hook_install.
 *   dsh-orchestrator hook <pre-commit|commit-msg|pre-push> [аргументы git]
 *   dsh-orchestrator knowledge archive [--dry-run]
 * Проверки те же, что у guard и валидатора заголовка: без scripts/ проекта.
 * knowledge archive: перенос старых гипотез/теорий в экспорт-архив (k5896).
 */
import fs from 'node:fs';

import { runGuard } from '../lib/guard/run.mjs';
import { commitSubjectProblem } from '../lib/guard/lib/hooks.mjs';
import { main as knowledgeMain } from '../lib/process/knowledge-archive.mjs';

const USAGE = 'использование: dsh-orchestrator hook <pre-commit|commit-msg|pre-push> | dsh-orchestrator knowledge archive [--dry-run]';

/** guard для хука: код возврата - код процесса (открытые хендлы store не держат хук). */
function exitWithGuard(options) {
  try {
    process.exit(runGuard({ root: process.cwd(), ...options }).exitCode);
  } catch (error) {
    console.error('dsh-orchestrator: guard упал - действие запрещено: ' + (error?.message ?? error));
    process.exit(1);
  }
}

/** pre-commit: guard strict без пуш-правила (дедлок «ревью → Done», k4530). */
function preCommitHook() {
  exitWithGuard({ strict: true, preCommit: true });
}

/** pre-push: guard strict в режиме CI - то же, что проверит Process Guard после пуша. */
function prePushHook() {
  exitWithGuard({ strict: true, ci: true });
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
