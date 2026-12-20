/**
 * k5984: локальный повтор CI-шагов продукта до пуша - код в бандле, значения в продукте.
 *
 * Шаги и их команды - npm-скрипты продукта (package.json: lint, test, test:e2e),
 * бюджет предупреждений lint - --max-warnings из scripts.lint: продукт хранит значения,
 * бандл - проверку. Продуктовых скриптов в дереве продукта нет: только его package.json.
 *
 *   dsh-orchestrator local-ci [--e2e]
 *
 * Красный шаг = exit 1 с именем шага; нет package.json/node_modules или бюджета = exit 2.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { bundleArgs } from '../runtime-paths.mjs';
import { gate as ciGate } from './ci-gate.mjs';

export const PACKAGE_JSON = 'package.json';
export const VITEST_WORKERS = '8';

/** Бюджет предупреждений lint из package.json (--max-warnings N). Нет бюджета - ошибка, а не «0». */
export function lintBudget(pkg) {
  const script = String(pkg?.scripts?.lint ?? '');
  const match = script.match(/--max-warnings[= ](\d+)/);
  if (!match) throw new Error('в package.json scripts.lint нет --max-warnings - бюджет lint не определён');
  return Number(match[1]);
}

/** Итоговая строка eslint: «✖ 12 problems (1 error, 11 warnings)». null - строки нет (0 проблем). */
export function parseEslintSummary(output) {
  const match = String(output ?? '').match(/✖\s+(\d+)\s+problems?\s+\((\d+)\s+errors?,\s+(\d+)\s+warnings?\)/);
  if (!match) return null;
  return { problems: Number(match[1]), errors: Number(match[2]), warnings: Number(match[3]) };
}

/** Запас бюджета: 0 - ровно по бюджету, отрицательный - превышение. */
export function budgetReserve(warnings, budget) {
  return budget - warnings;
}

/** Строка отчёта: «warnings N из B (запас R)» или «(превышение на R)». */
export function budgetLine(warnings, budget) {
  const reserve = budgetReserve(warnings, budget);
  const tail = reserve >= 0 ? `запас ${reserve}` : `превышение на ${-reserve}`;
  return `lint: warnings ${warnings} из ${budget} (${tail})`;
}

const isWindows = () => process.platform === 'win32';

/**
 * npm на Windows - npm.cmd: без shell он не запускается, поэтому там строка команды (DEP0190).
 * На POSIX shell не нужен, а строка без shell не разбивается на слова: ENOENT «npm run lint».
 */
function npmRun(args, options = {}) {
  if (isWindows()) {
    // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true, javascript.lang.security.detect-child-process.detect-child-process -- npm.cmd на Windows требует shell; команда - литерал + argv, не ввод пользователя (DEP0190)
    return spawnSync('npm ' + args.join(' '), { shell: true, ...options });
  }
  return spawnSync('npm', args, options);
}

/** guard из бандла в корне проекта: тот же код, что у хука и CI, без product-обвязки. */
function guardRun(root) {
  return spawnSync(process.execPath, bundleArgs('guard/cli', ['--strict', '--ci']), { cwd: root, stdio: 'inherit' });
}

/**
 * Продуктовые шаги локального CI из значений package.json: lint, test, e2e.
 * Нет скрипта - шага нет: продукт сам решает, что у него есть.
 */
export function productSteps({ e2e = false, pkg = {} } = {}) {
  const scripts = pkg.scripts ?? {};
  const steps = [{ name: 'lint', kind: 'npm', args: ['run', 'lint'] }];
  if (scripts.test) {
    steps.push({
      name: 'test',
      kind: 'npm',
      args: ['run', 'test', '--', '--maxWorkers=' + VITEST_WORKERS],
      env: { VITEST_MAX_WORKERS: VITEST_WORKERS },
    });
  }
  if (e2e && scripts['test:e2e']) steps.push({ name: 'e2e', kind: 'npm', args: ['run', 'test:e2e'] });
  return steps;
}

/** Полный план локального CI: ворота CI, продуктовые шаги, guard. */
export function ciPlan({ e2e = false, pkg = {} } = {}) {
  return [{ name: 'ci-gate', kind: 'ci-gate' }, ...productSteps({ e2e, pkg }), { name: 'guard', kind: 'guard' }];
}

/**
 * Прогон шагов плана; возвращает код возврата (0 - все зелёные).
 * runNpm/runGuard - точки подмены для тестов: шаги проверяются без реального npm и guard.
 */
export function runSteps(steps, { root = process.cwd(), budget, refsInput = '', runNpm = npmRun, runGuard = guardRun, log = console.log, warn = console.error } = {}) {
  for (const step of steps) {
    if (step.kind === 'ci-gate') {
      const result = ciGate({ refsInput, cwd: root });
      for (const line of result.lines) log(line);
      if (result.code !== 0) return fail(step.name, 'красный CI по ветке цикла и в диапазоне нет CI-фикса', warn);
      continue;
    }
    if (step.kind === 'guard') {
      const result = runGuard(root);
      if (result.status !== 0) return fail(step.name, '', warn);
      continue;
    }
    log('local-ci: ' + step.name + ' (' + ['npm', ...step.args].join(' ') + ')');
    const result = runNpm(step.args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...(step.env ?? {}) } });
    if (step.name === 'lint') {
      const summary = parseEslintSummary(`${result.stdout ?? ''}${result.stderr ?? ''}`);
      if (summary) log(budgetLine(summary.warnings, budget));
      if (result.status !== 0) {
        warn(String(result.stdout ?? '').trim());
        return fail(step.name, summary ? `errors ${summary.errors}, warnings ${summary.warnings} (бюджет ${budget})` : 'eslint упал без итоговой строки', warn);
      }
      if (budgetReserve(summary?.warnings ?? 0, budget) < 0) return fail(step.name, 'бюджет предупреждений превышен', warn);
      continue;
    }
    if (result.status !== 0) return fail(step.name, '', warn);
  }
  return 0;
}

/** Общий отказ шага: печать и код 1 - один формат для всех шагов. */
function fail(step, detail, warn) {
  warn(`\nlocal-ci: КРАСНЫЙ ШАГ - ${step}`);
  if (detail) warn(detail);
  return 1;
}

/** CLI: аргументы, окружение, бюджет и прогон плана; код возврата без process.exit. */
export function main({ argv = process.argv.slice(2), root = process.cwd() } = {}) {
  const e2e = argv.includes('--e2e');
  const unknown = argv.filter((arg) => arg.startsWith('--') && arg !== '--e2e');
  if (unknown.length) {
    console.error('local-ci: неизвестные аргументы: ' + unknown.join(', ') + ' (есть только --e2e)');
    return 2;
  }
  const file = path.join(root, PACKAGE_JSON);
  if (!fs.existsSync(file)) {
    console.error('local-ci: нет package.json - запускай из корня проекта');
    return 2;
  }
  if (!fs.existsSync(path.join(root, 'node_modules'))) {
    console.error('local-ci: нет node_modules - сначала npm ci');
    return 2;
  }
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error('local-ci: package.json не читается: ' + (error?.message ?? error));
    return 2;
  }
  let budget;
  try {
    budget = lintBudget(pkg);
  } catch (error) {
    console.error('local-ci: ' + error.message);
    return 2;
  }
  const code = runSteps(ciPlan({ e2e, pkg }), { root, budget });
  if (code === 0) console.log('\nlocal-ci: зелёное - lint в бюджете ' + budget + ', тесты, guard' + (e2e ? ', e2e' : ''));
  return code;
}
