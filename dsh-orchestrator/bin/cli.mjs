#!/usr/bin/env node
/**
 * k5866: CLI пакета - точка входа git-хуков, которые ставит hook_install.
 *   dsh-orchestrator hook <pre-commit|commit-msg|pre-push> [аргументы git]
 *   dsh-orchestrator knowledge archive [--dry-run]
 *   dsh-orchestrator reviews import|render|list|fix [--file/--out/--card/--event/--commit/--remove …]
 *   dsh-orchestrator journals import|render|check|list|fix [--store …]
 *   dsh-orchestrator theories import|render|check|list [--store …]
 *   dsh-orchestrator ci-status import|show|export [--store …]
 * Проверки те же, что у guard и валидатора заголовка: без scripts/ проекта.
 * knowledge archive: перенос старых гипотез/теорий в экспорт-архив (k5896).
 * reviews: вердикты ревью в store; tasks/reviews.jsonl - только импорт хвоста и экспорт (k5887).
 * journals: метрики и ретро итераций в store; tasks/metrics-log.md и tasks/retro-log.md - рендер (k5887).
 * theories: реестр теорий в store; tasks/theories.jsonl - только импорт хвоста и экспорт (k5887).
 * ci-status: статус CI в store; tmp/ci-status.json - только импорт/экспорт (k5887).
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

import { runGuard } from '../lib/guard/run.mjs';
import { recordGuardHitsForRoot } from '../lib/guard/hits.mjs';
import { commitSubjectProblem } from '../lib/guard/lib/hooks.mjs';
import { parseRefs, pushScope } from '../lib/guard/lib/push-scope.mjs';
import { mainCheckoutRoot } from '../lib/session-files.mjs';
import { productPrePush, productScript } from '../lib/runtime-paths.mjs';
import { readSettingsSnapshot, resolveDbPath } from '../lib/store/db.mjs';
import { openStore } from '../lib/store/index.mjs';
import { main as knowledgeMain } from '../lib/process/knowledge-archive.mjs';
import { main as reviewsMain } from '../lib/services/reviews.mjs';
import { main as journalsMain } from '../lib/services/iteration-journal.mjs';
import { main as theoriesMain } from '../lib/services/theories.mjs';
import { main as ciStatusMain } from '../lib/services/ci-status.mjs';
import { runBypassCommand } from '../lib/cli/bypass-count.mjs';
import { main as autoIterationMain } from '../lib/cli/auto-iteration-worker.mjs';
import { main as stagesMain } from '../lib/cli/stages.mjs';
import { main as ciGateMain } from '../lib/process/ci-gate.mjs';
import { main as stagedScopeMain } from '../lib/process/staged-scope-gate.mjs';
import {
  lintBudget, main as ciLocalMain, productSteps, runSteps,
} from '../lib/process/local-ci.mjs';
import {
  BYPASS_ERROR_CODE, assertBypassAllowed, forbidBypassOf, importBypassRoute,
} from '../lib/process/bypass.mjs';

const USAGE = 'использование: dsh-orchestrator hook <pre-commit|commit-msg|pre-push> | dsh-orchestrator ci-gate | dsh-orchestrator local-ci [--e2e] | dsh-orchestrator staged-scope | dsh-orchestrator bypass [--window N] [--since N] [--json] | dsh-orchestrator knowledge archive [--dry-run] | dsh-orchestrator reviews import|render|list|fix [--file/--out/--card/--event/--commit/--remove …] | dsh-orchestrator journals import|render|check|list | dsh-orchestrator theories import|render|check|list | dsh-orchestrator ci-status import|show|export | dsh-orchestrator auto-iteration [--store <db>] [--status | --requeue <id|card> | --next] | dsh-orchestrator stages backfill --card <id> [--dry-run] [--sessions-root <dir>]… [--session <id>]… [--store <db>] [--json]';

/** guard для хука: код возврата без выхода (pre-push гоняет шаги после guard). */
function guardExitCode(options) {
  try {
    const result = runGuard({ root: process.cwd(), ...options });
    if (result.problems?.length) {
      recordGuardHitsForRoot({ root: process.cwd(), problems: result.problems, actor: 'system' });
    }
    return result.exitCode;
  } catch (error) {
    console.error('dsh-orchestrator: guard упал - действие запрещено: ' + (error?.message ?? error));
    return 1;
  }
}

/** guard для хука: код возврата - код процесса (открытые хендлы store не держат хук). */
function exitWithGuard(options) {
  process.exit(guardExitCode(options));
}

/**
 * pre-commit: staged ⊆ файлы активных карточек, затем guard strict без пуш-правила
 * (дедлок «ревью → Done», k4530). Scope-проверка - первая: она дешевле guard.
 */
function preCommitHook() {
  const scope = stagedScopeMain();
  if (scope !== 0) {
    process.exitCode = scope;
    return;
  }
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

/**
 * Продуктовые проверки pre-push по явной настройке product.prePush (имена) и product.scriptsDir:
 * ненастроенное имя или отсутствующий файл пропускаются, stdin хука передаётся дальше.
 * @returns {{ok: boolean, name?: string}} первый красный шаг останавливает остальные.
 */
function runProductChecks(refsInput) {
  for (const name of productPrePush()) {
    const file = productScript(name);
    if (!file) continue;
    const result = spawnSync(process.execPath, [file], { input: refsInput, stdio: ['pipe', 'inherit', 'inherit'] });
    if (result.status !== 0) return { ok: false, name };
  }
  return { ok: true };
}

/**
 * pre-push (k5905): поведение прежнего продуктового хука, тело ставит hook_install плагина.
 * Процессный/бандловый диапазон - только guard strict --ci; продуктовый - ещё
 * проверки из product.prePush (настройка store: coverage-include, CI-гейт, lint, тесты).
 */
function recordPushFromHook(refsInput) {
  // git_push-инструмент пишет push сам; маркер в env не даёт хуку задвоить событие.
  if (process.env.DSH_ORCHESTRATOR_PUSH_EVENT === '1') return;
  try {
    const mainRoot = mainCheckoutRoot(process.cwd());
    const file = resolveDbPath({ root: mainRoot });
    if (!fs.existsSync(file)) return;
    const refs = parseRefs(refsInput)
      .filter((ref) => !/^0+$/.test(String(ref.localSha ?? '')));
    if (!refs.length) return;
    const store = openStore({ file });
    try {
      for (const ref of refs) {
        const branch = String(ref.remoteRef || ref.localRef || '').replace(/^refs\/heads\//, '').trim();
        if (!branch) continue;
        store.events.append({
          kind: 'push', agent: null, actor: 'system', rulesVersion: '1',
          payload: { branch, sha: String(ref.localSha) },
        });
      }
    } finally {
      store.close();
    }
  } catch {
    /* журнал push - аудит: сбой записи не ломает пуш */
  }
}

/**
 * Продуктовые шаги локального CI в хуке: package.json продукта даёт значения (скрипты,
 * бюджет lint), код шагов - бандла. guard уже прогнан в prePushHook, поэтому в плане его нет.
 * @returns {number} код возврата первого красного шага или 0.
 */
function runProductCi(refsInput) {
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  } catch (error) {
    console.log('pre-push: package.json продукта не читается - продуктовые шаги пропущены: ' + (error?.message ?? error));
    return 0;
  }
  let budget;
  try {
    budget = lintBudget(pkg);
  } catch (error) {
    console.error('pre-push: ' + error.message);
    return 2;
  }
  const plan = [{ name: 'ci-gate', kind: 'ci-gate' }, ...productSteps({ pkg })];
  return runSteps(plan, { root: process.cwd(), budget, refsInput });
}

function prePushHook() {
  const refsInput = readStdinRefs();
  const scope = pushScope({ refsInput, cwd: process.cwd() });
  if (!scope.product) {
    console.log('pre-push: диапазон только процессный/бандловый - продуктовые проверки и CI-гейт продукта пропущены (guard --strict --ci остаётся).');
  }
  const code = guardExitCode({ strict: true, ci: true });
  if (code !== 0) {
    process.exitCode = code;
    return;
  }
  if (scope.product) {
    const product = runProductChecks(refsInput);
    if (!product.ok) {
      console.error(`pre-push: продуктовая проверка ${product.name} красная - push запрещён.`);
      process.exitCode = 1;
      return;
    }
    const productCi = runProductCi(refsInput);
    if (productCi !== 0) {
      console.error('pre-push: локальный CI продукта красный - push запрещён.');
      process.exitCode = productCi;
      return;
    }
  }
  recordPushFromHook(refsInput);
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
  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(USAGE);
    return;
  }
  if (command === 'bypass') {
    // Аргументы отчёта - всё после имени команды (name здесь ещё не подкоманда).
    process.exitCode = runBypassCommand(argv.slice(1));
    return;
  }
  // k5949: импорт хвоста журналов из файла - обходный маршрут: при включённой ручке отказ
  // с штатным путём. reviews дополнительно проверяет сам сервис (importReviews).
  const bypassRoute = importBypassRoute(command, name);
  if (bypassRoute) {
    const snapshot = readSettingsSnapshot({ root: process.cwd() }) ?? {};
    if (forbidBypassOf(snapshot)) {
      try {
        assertBypassAllowed({ source: snapshot, route: bypassRoute, detail: 'команда: ' + command + ' import' });
      } catch (error) {
        if (error?.code !== BYPASS_ERROR_CODE) throw error;
        console.error('✗ ' + error.message);
        process.exitCode = 1;
        return;
      }
    }
  }
  if (command === 'knowledge') {
    knowledgeMain([name, ...rest].filter(Boolean));
    return;
  }
  if (command === 'reviews') {
    process.exitCode = reviewsMain([name, ...rest].filter(Boolean));
    return;
  }
  if (command === 'journals') {
    process.exitCode = journalsMain([name, ...rest].filter(Boolean));
    return;
  }
  if (command === 'theories') {
    process.exitCode = theoriesMain([name, ...rest].filter(Boolean));
    return;
  }
  if (command === 'ci-status') {
    process.exitCode = ciStatusMain([name, ...rest].filter(Boolean));
    return;
  }
  if (command === 'stages') {
    // k6010: backfill этапов - асинхронная команда (потоковое чтение сессий DSH); хуки остаются синхронными.
    stagesMain([name, ...rest].filter((item) => item !== undefined))
      .then((code) => { process.exitCode = code; })
      .catch((error) => { console.error('stages: ' + (error?.message ?? error)); process.exitCode = 1; });
    return;
  }
  if (command === 'auto-iteration') {
    // k6002: ручные операции очереди автозакрытия (--status/--requeue/--next).
    // Без --store CLI берёт .dsh/orchestrator.db главного checkout от текущего каталога.
    const args = [name, ...rest].filter((item) => item !== undefined);
    if (!args.includes('--store')) args.push('--store', resolveDbPath({}));
    process.exitCode = autoIterationMain(args);
    return;
  }
  if (command === 'ci-gate') {
    process.exitCode = ciGateMain();
    return;
  }
  if (command === 'staged-scope') {
    process.exitCode = stagedScopeMain();
    return;
  }
  if (command === 'local-ci') {
    process.exitCode = ciLocalMain({ argv: [name, ...rest].filter((item) => item !== undefined) });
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
